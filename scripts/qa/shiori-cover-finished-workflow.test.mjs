import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {createStartup,readLedger,initRegistry,readRegistry,importPreflight,applyTransition,activeView} from '../../src/features/shiori/covers/workflow.ts';
import {validateStartup,validateResult} from '../../src/features/shiori/covers/package.ts';
import {createUpload,putChunk,completeUpload,MAX_CHUNK} from '../../src/features/shiori/covers/upload.ts';
import {resolvePublicCover} from '../../src/features/shiori/covers/public.ts';
import {directUploadFile,singleFinishedManifest,singleIllustrationManifest} from '../../src/features/shiori/covers/direct-transport.ts';
import {FINISHED_STYLE,ILLUSTRATION_STYLE} from '../../src/features/shiori/covers/styles.ts';
import {sha256} from '../../src/features/shiori/covers/core.ts';
class MemoryStore {
 data=new Map();n=0;
 async read(path){return this.data.get(path)??null;}
 async create(path,bytes){if(this.data.has(path))throw new Error('conflict');const value={bytes:Buffer.from(bytes),etag:`"v${++this.n}"`};this.data.set(path,value);return value;}
 async cas(path,etag,bytes){if(this.data.get(path)?.etag!==etag)throw new Error('CAS conflict');const value={bytes:Buffer.from(bytes),etag:`"v${++this.n}"`};this.data.set(path,value);return value;}
}
const library=JSON.parse(await readFile(new URL('../../data/spirit/library.json',import.meta.url),'utf8'));
const live={library,sha256:sha256(JSON.stringify(library)),schemaCompatible:true};
const bookId=library.books[0].id,choice={bookId,preferredLayout:'F',preferredPalette:'cinnabar',preferredVisualFamily:'taoist_classics',visualBrief:'Synthetic fixture only'};
const front=await sharp({create:{width:640,height:960,channels:3,background:'#e4dbca'}}).png().toBuffer();
async function upload(store,doc,master){const payload=Buffer.from(await (await directUploadFile(new File([JSON.stringify(doc)],'result.json'),[new File([master],'s001.png')])).arrayBuffer());const session=await createUpload(store,payload.length,sha256(payload));for(let offset=0,i=0;offset<payload.length;offset+=MAX_CHUNK,i++){const part=payload.subarray(offset,offset+MAX_CHUNK);await putChunk(store,session.id,i,offset,sha256(part),part);}return completeUpload(store,live,session.id);}
async function activate(store,pre,expected){const receipt=await importPreflight(store,live,pre.id,pre.registryEtag);const ids=receipt.receipt.revisionIds;let reg=await readRegistry(store);assert.equal(await resolvePublicCover(store,live,reg.registry,bookId,ids[0],'cover'),null);await applyTransition(store,live,reg.etag,'approve',ids);reg=await readRegistry(store);assert.equal(await resolvePublicCover(store,live,reg.registry,bookId,ids[0],'cover'),null);await applyTransition(store,live,reg.etag,'activate',ids,{[bookId]:expected});return ids[0];}
test('CL02: finished PNG passes authenticated ledger, chunked preflight, explicit lifecycle, public asset and rollback',async()=>{
 const store=new MemoryStore();await initRegistry(store);
 const out=await createStartup(store,live,[choice],FINISHED_STYLE,true);assert.equal(out.startupSha,sha256(out.startupBytes));assert.equal(out.startup.format,'shiori.cover-startup.v4');assert.equal((await readLedger(store,out.startup.exportId)).startupSha,out.startupSha);
 assert.throws(()=>validateStartup({...out.startup,styleVersion:ILLUSTRATION_STYLE}));await assert.rejects(()=>createStartup(store,live,[choice],FINISHED_STYLE,false));
 const doc=singleFinishedManifest(out.startup,out.startupSha,choice,{hanko:'embedded',reviewed:true});validateResult(doc);
 for(const patch of [{layout:'D'},{finishedDesign:{hanko:'add',reviewed:false}},{illustrationDesign:{scalePct:72,verticalAlign:'center',ink:'auto'}},{approved:true}])assert.throws(()=>validateResult({...doc,covers:[{...doc.covers[0],...patch}]}));
 const pre=await upload(store,doc,front);const p=pre.prepared[0];assert.equal(p.revision.assets.master,sha256(front));assert.equal(p.revision.assets.composed,sha256(front));assert.equal(p.contrastReport,undefined);assert.deepEqual(activeView((await readRegistry(store)).registry,live),{});
 const first=await activate(store,pre,null);let reg=await readRegistry(store);assert.equal(activeView(reg.registry,live)[bookId].styleVersion,FINISHED_STYLE);assert.equal(activeView(reg.registry,live)[bookId].cloth,'#AD5244');assert.deepEqual((await resolvePublicCover(store,live,reg.registry,bookId,first,'cover')).bytes,front);
 const thumb=await resolvePublicCover(store,live,reg.registry,bookId,first,'thumbnail');assert.equal(thumb.contentType,'image/webp');
 const stale=structuredClone(library);stale.books[0].title+=' changed';assert.equal(await resolvePublicCover(store,{...live,library:stale},reg.registry,bookId,first,'cover'),null);
 const compositor={...choice,preferredLayout:'D',preferredPalette:'jade'};const next=await createStartup(store,live,[compositor],ILLUSTRATION_STYLE,true);assert.equal(next.startup.books[0].existingArtwork,null);assert.equal(next.startup.books[0].expectedActiveRevision,first);
 const comp=singleIllustrationManifest(next.startup,next.startupSha,compositor,{scalePct:72,verticalAlign:'center',ink:'auto'});const second=await activate(store,await upload(store,comp,front),first);reg=await readRegistry(store);
 assert.equal(await resolvePublicCover(store,live,reg.registry,bookId,first,'cover'),null);assert.equal(reg.registry.revisions[first].status,'superseded');
 const restore=await createStartup(store,live,[choice],FINISHED_STYLE,true);assert.equal(restore.startup.books[0].existingArtwork,null);assert.equal(restore.startup.books[0].expectedActiveRevision,second);
 await applyTransition(store,live,reg.etag,'rollback',[first],{[bookId]:second});reg=await readRegistry(store);assert.deepEqual((await resolvePublicCover(store,live,reg.registry,bookId,first,'cover')).bytes,front);
 const same=await createStartup(store,live,[choice],FINISHED_STYLE,true);assert.equal(same.startup.books[0].existingArtwork.sha256,sha256(front));
});
