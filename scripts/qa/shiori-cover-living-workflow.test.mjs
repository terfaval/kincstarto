import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import sharp from 'sharp';
import {createStartup,readLedger,startupZip,initRegistry,readRegistry,readPreflight,preflightResult,importPreflight,applyTransition,activeView} from '../../src/features/shiori/covers/workflow.ts';
import {validateStartup,validateResult,parseStrictJson,openCoverZip,writeCoverZip} from '../../src/features/shiori/covers/package.ts';
import {createUpload,putChunk,completeUpload,MAX_CHUNK} from '../../src/features/shiori/covers/upload.ts';
import {resolvePublicCover} from '../../src/features/shiori/covers/public.ts';
import {directUploadFile,singleCoverManifest} from '../../src/features/shiori/covers/direct-transport.ts';
import {LIVING_STYLE} from '../../src/features/shiori/covers/styles.ts';
import {sha256,projectCoverBook,coverInputSha,coverVisibilitySha} from '../../src/features/shiori/covers/core.ts';
class MemoryStore {
  data=new Map();n=0;
  async read(path){return this.data.get(path)??null;}
  async create(path,bytes){if(this.data.has(path))throw new Error('conflict');const value={bytes:Buffer.from(bytes),etag:`"v${++this.n}"`};this.data.set(path,value);return value;}
  async cas(path,etag,bytes){if(this.data.get(path)?.etag!==etag)throw new Error('CAS conflict');const value={bytes:Buffer.from(bytes),etag:`"v${++this.n}"`};this.data.set(path,value);return value;}
}
const library=JSON.parse(await readFile(new URL('../../data/spirit/library.json',import.meta.url),'utf8'));
const live={library,sha256:sha256(JSON.stringify(library)),schemaCompatible:true};
const master=await sharp({create:{width:1024,height:1536,channels:3,background:'#303E58'}}).png().toBuffer();
const master2=await sharp({create:{width:1024,height:1536,channels:3,background:'#E4DBCA'}}).png().toBuffer();
const desc=(path,bytes)=>({path,bytes:bytes.length,sha256:sha256(bytes)});
const choose=(book,i)=>({bookId:book.id,preferredLayout:i?'D':'B',preferredPalette:i?'natural_linen':'night_blue',preferredVisualFamily:i?'chan_zen':'taoist_inner_alchemy',visualBrief:'Synthetic test fixture only'});
async function setup(count=1){const store=new MemoryStore();await initRegistry(store);const out=await createStartup(store,live,library.books.slice(0,count).map(choose),LIVING_STYLE,true);return{store,...out};}
function manifest(out){return{format:'shiori.cover-direct.v1',exportId:out.startup.exportId,baseSha:out.startup.baseSha,styleVersion:LIVING_STYLE,origin:'live',startupSha:out.startupSha,covers:out.startup.books.map(s=>({slotId:s.slotId,bookId:s.book.id,coverInputSha:s.coverInputSha,expectedActiveRevision:s.expectedActiveRevision,outcome:'proposal',layout:s.preferredLayout,palette:s.preferredPalette,visualFamily:s.preferredVisualFamily,concept:'Synthetic test fixture only',artwork:{filename:`${s.slotId}.png`}}))};}
const png=(name,data)=>new File([data],name,{type:'image/png'});
async function pack(doc,images){return Buffer.from(await (await directUploadFile(new File([JSON.stringify(doc)],'result.json'),images)).arrayBuffer());}
async function local(payload,fn){const dir=await mkdtemp(join(tmpdir(),'shiori-living-test-'));try{const path=join(dir,'result.bin');await writeFile(path,payload);return await fn(path);}finally{await rm(dir,{recursive:true,force:true});}}
async function upload(store,payload){const session=await createUpload(store,payload.length,sha256(payload));for(let offset=0,i=0;offset<payload.length;offset+=MAX_CHUNK,i++){const part=payload.subarray(offset,offset+MAX_CHUNK);await putChunk(store,session.id,i,offset,sha256(part),part);}const result=await completeUpload(store,live,session.id);assert.deepEqual(await completeUpload(store,live,session.id),result);assert.deepEqual(await readPreflight(store,result.id),result);return result;}

test('v2 standalone JSON and matching ZIP use identical ledger bytes; v1 export still valid',async()=>{
  const out=await setup(2);assert.equal(out.stream,null);assert.equal(out.startup.format,'shiori.cover-startup.v2');assert.equal(out.startupSha,sha256(out.startupBytes));assert.deepEqual(out.startup.references,[]);
  const ledger=await readLedger(out.store,out.startup.exportId);assert.equal(ledger.startupSha,out.startupSha);
  const parts=[];for await(const chunk of await startupZip(out.store,ledger))parts.push(Buffer.from(chunk));
  await local(Buffer.concat(parts),async path=>{const zip=await openCoverZip(path);try{assert.deepEqual(await zip.read('startup.json'),out.startupBytes);assert.equal(sha256(await zip.read('style-spec.json')),out.startup.styleSpec.sha256);assert.deepEqual([...zip.files].sort(),['instructions.md','startup.json','style-spec.json']);}finally{zip.close();}});
  const bad=structuredClone(out.startup);bad.books[0].preferredPalette='plum';assert.throws(()=>validateStartup(bad),/schema/);bad.format='shiori.cover-startup.v1';assert.throws(()=>validateStartup(bad),/schema/);
  const old=await createStartup(out.store,live,[{bookId:library.books[0].id,preferredLayout:'B',preferredPalette:'deep_petrol_gold',visualBrief:''}],undefined,true);assert.equal(old.startup.format,'shiori.cover-startup.v1');assert.equal(old.startup.references.length,1);
});
test('direct multi-slot upload -> preflight -> staged -> approval -> activation, optional preview absent',async()=>{
  const out=await setup(2),doc=manifest(out),payload=await pack(doc,[png('s002.png',master2),png('s001.png',master)]);
  const pre=await upload(out.store,payload);assert.equal(pre.prepared.length,2);
  const stored=[...out.store.data.entries()].find(([path])=>path.endsWith(`/preflights/${pre.id}.json`));assert.ok(stored);
  const raw=parseStrictJson(stored[1].bytes);assert.equal(raw.prepared[0].contrastReport.encoding,'decimal-v1');assert.equal(typeof raw.prepared[0].contrastReport.title,'string');assert.equal(typeof raw.prepared[0].contrastReport.correction,'string');assert.equal(Number(raw.prepared[0].contrastReport.title),pre.prepared[0].contrastReport.title);
  assert.throws(()=>parseStrictJson(Buffer.from('{"ratio":3.25}')),/Unsafe JSON number/);
  // Old preflights had no report; they must remain readable. Reject malformed new reports.
  const old=structuredClone(raw);for(const p of old.prepared)delete p.contrastReport;
  out.store.data.set(stored[0],{...stored[1],bytes:Buffer.from(JSON.stringify(old))});assert.equal((await readPreflight(out.store,pre.id)).prepared[0].contrastReport,undefined);
  const broken=structuredClone(raw);broken.prepared[0].contrastReport.title='Infinity';out.store.data.set(stored[0],{...stored[1],bytes:Buffer.from(JSON.stringify(broken))});await assert.rejects(()=>readPreflight(out.store,pre.id),/Corrupt preflight contrast report/);
  out.store.data.set(stored[0],stored[1]);assert.equal(Object.keys((await readRegistry(out.store)).registry.revisions).length,0);
  for(const p of pre.prepared){assert.equal(p.revision.styleVersion,LIVING_STYLE);assert.equal(p.revision.assets.importedPreview,undefined);assert.equal(p.paths.importedPreview,undefined);assert.ok(p.revision.visualFamily);}
  const imported=await importPreflight(out.store,live,pre.id,pre.registryEtag);assert.equal(imported.replay,false);assert.equal((await importPreflight(out.store,live,pre.id,pre.registryEtag)).replay,true);
  const ids=imported.receipt.revisionIds;let reg=await readRegistry(out.store);assert.deepEqual(activeView(reg.registry,live),{});
  await applyTransition(out.store,live,reg.etag,'approve',ids);reg=await readRegistry(out.store);assert.deepEqual(activeView(reg.registry,live),{});
  await applyTransition(out.store,live,reg.etag,'activate',ids,Object.fromEntries(doc.covers.map(x=>[x.bookId,null])));reg=await readRegistry(out.store);
  assert.equal(activeView(reg.registry,live)[doc.covers[0].bookId].cloth,'#303E58');assert.equal(activeView(reg.registry,live)[doc.covers[1].bookId].cloth,'#E4DBCA');
  const resolved=await resolvePublicCover(out.store,live,reg.registry,doc.covers[0].bookId,ids[0],'cover');assert.equal(resolved.contentType,'image/png');
  const changed=structuredClone(library);changed.books[0].title+=' edited';assert.equal(activeView(reg.registry,{...live,library:changed})[doc.covers[0].bookId],undefined);
  const revised=await createStartup(out.store,live,[choose(library.books[0],0)],LIVING_STYLE,true);assert.equal(revised.startup.books[0].expectedActiveRevision,ids[0]);assert.equal(revised.startup.books[0].existingArtwork.sha256,sha256(master));
});
test('direct manifest rejects invalid versions, family/palette, approval, forged identity, wrong images and stale live data',async()=>{
  const out=await setup(),original=manifest(out);
  const mutations=[x=>x.format='draft',x=>x.styleVersion='shiori-cover-classic-v1',x=>x.origin='offline-pilot',x=>x.covers[0].palette='plum',x=>x.covers[0].approved=true,x=>x.covers[0].artwork=null,x=>x.covers[0].bookId='forged'];
  for(const mutate of mutations){const x=structuredClone(original);mutate(x);if(x.covers[0].bookId==='forged'){const payload=await pack(x,[png('s001.png',master)]);await local(payload,path=>assert.rejects(()=>preflightResult(out.store,live,path,sha256(payload)),/slot mismatch/));}else assert.throws(()=>validateResult(x),/schema/);}
  const payload=await pack(original,[png('s001.png',master)]);
  await local(payload,path=>assert.rejects(()=>preflightResult(out.store,{...live,sha256:'f'.repeat(64)},path,sha256(payload)),/katalógus módosult/));
  const wrong=await pack(original,[png('s001.png',Buffer.from('not PNG'))]);await local(wrong,path=>assert.rejects(()=>preflightResult(out.store,live,path,sha256(wrong))));
  const small=await sharp({create:{width:512,height:768,channels:3,background:'#303E58'}}).png().toBuffer();const smallPayload=await pack(original,[png('s001.png',small)]);await local(smallPayload,path=>assert.rejects(()=>preflightResult(out.store,live,path,sha256(smallPayload)),/1024/));
  const duplicateJson=JSON.stringify(original).replace('"origin":"live"','"origin":"live","origin":"live"');assert.throws(()=>parseStrictJson(Buffer.from(duplicateJson)),/Duplicate/);
  assert.equal(Object.keys((await readRegistry(out.store)).registry.revisions).length,0);
});
test('Living v2 optional ZIP uses its own schema and verified external preview',async()=>{
  const out=await setup(),doc=manifest(out);doc.format='shiori.cover-result.v2';const preview=await sharp(master).resize(640,960).webp().toBuffer(),review=Buffer.from('Synthetic fixture.');
  doc.covers[0].artwork=desc('covers/s001.png',master);doc.covers[0].preview=desc('previews/s001.webp',preview);doc.review=desc('review.md',review);
  validateResult(doc);
  // The legacy ZIP parser still verifies all descriptors and entry bounds.
  const zip=await writeCoverZip([{path:'result.json',bytes:Buffer.from(JSON.stringify(doc))},{path:'review.md',bytes:review},{path:'covers/s001.png',bytes:master},{path:'previews/s001.webp',bytes:preview}]);
  const pre=await upload(out.store,zip);assert.equal(pre.prepared[0].revision.assets.importedPreview,sha256(preview));
});


test('06: automatic single-book manifest uses authenticated ledger and cannot publish before explicit gates',async()=>{
 const out=await setup(),choice=choose(library.books[0],0);
 const typography={ink:"#FFF9ED",toneCorrection:false};
 const doc=singleCoverManifest(out.startup,out.startupSha,choice,typography);validateResult(doc);
 for(const invalid of [{ink:"red",toneCorrection:false},{ink:"auto",toneCorrection:"false"},{ink:"auto",toneCorrection:false,approval:true}]){const bad=structuredClone(doc);bad.covers[0].typography=invalid;assert.throws(()=>validateResult(bad),/schema/);}
 const pre=await upload(out.store,await pack(doc,[png('s001.png',master)]));
 assert.deepEqual(pre.prepared[0].revision.typography,typography);assert.equal(pre.prepared[0].contrastReport.ink,typography.ink);assert.equal(pre.prepared[0].contrastReport.correction,0);
 let reg=await readRegistry(out.store);assert.deepEqual(activeView(reg.registry,live),{});assert.equal(Object.keys(reg.registry.revisions).length,0);
 const receipt=await importPreflight(out.store,live,pre.id,pre.registryEtag);const ids=receipt.receipt.revisionIds;
 reg=await readRegistry(out.store);assert.deepEqual(activeView(reg.registry,live),{});
 await applyTransition(out.store,live,reg.etag,'approve',ids);reg=await readRegistry(out.store);assert.deepEqual(activeView(reg.registry,live),{});
 await applyTransition(out.store,live,reg.etag,'activate',ids,{[choice.bookId]:null});reg=await readRegistry(out.store);assert.equal(activeView(reg.registry,live)[choice.bookId].revisionId,ids[0]);
});

test('08: v3 direct intake, source reuse, immutable revisions and explicit cross-style rollback',async()=>{
 const {ILLUSTRATION_STYLE,defaultIllustrationDesign}=await import('../../src/features/shiori/covers/styles.ts');
 const {singleIllustrationManifest}=await import('../../src/features/shiori/covers/direct-transport.ts');
 const out=await setup(),choice=choose(library.books[0],0),store=out.store;
 const legacy=await upload(store,await pack(manifest(out),[png('s001.png',master)]));
 const legacyId=legacy.prepared[0].revision.revisionId;
 async function activate(pre){const imported=await importPreflight(store,live,pre.id,pre.registryEtag);const ids=imported.receipt.revisionIds;let reg=await readRegistry(store);await applyTransition(store,live,reg.etag,'approve',ids);reg=await readRegistry(store);await applyTransition(store,live,reg.etag,'activate',ids,{[choice.bookId]:reg.registry.activeRevisionByBook[choice.bookId]??null});return ids[0];}
 assert.equal(await activate(legacy),legacyId);
 const art=await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="768" height="512"><circle cx="384" cy="256" r="190" fill="#8c9e88"/></svg>')).png().toBuffer();
 const first=await createStartup(store,live,[choice],ILLUSTRATION_STYLE,true);assert.equal(first.startup.format,'shiori.cover-startup.v3');assert.equal(first.startup.books[0].existingArtwork,null);assert.equal(first.startup.books[0].expectedActiveRevision,legacyId);validateStartup(first.startup);
 const doc=singleIllustrationManifest(first.startup,first.startupSha,choice,defaultIllustrationDesign);validateResult(doc);
 for(const invalid of [{...defaultIllustrationDesign,scalePct:55.5},{...defaultIllustrationDesign,scalePct:86},{...defaultIllustrationDesign,approval:true}]){const bad=structuredClone(doc);bad.covers[0].illustrationDesign=invalid;assert.throws(()=>validateResult(bad),/schema/);}
 const p=await upload(store,await pack(doc,[png('s001.png',art)]));assert.equal(p.prepared[0].revision.assets.master,sha256(art));assert.deepEqual(p.prepared[0].revision.illustrationDesign,defaultIllustrationDesign);
 let reg=await readRegistry(store);assert.equal(activeView(reg.registry,live)[choice.bookId].revisionId,legacyId);assert.equal(await resolvePublicCover(store,live,reg.registry,choice.bookId,p.prepared[0].revision.revisionId,'cover'),null);
 const newId=await activate(p);reg=await readRegistry(store);assert.equal(activeView(reg.registry,live)[choice.bookId].styleVersion,ILLUSTRATION_STYLE);
 const front=await resolvePublicCover(store,live,reg.registry,choice.bookId,newId,'cover');assert.equal((await sharp(front.bytes).metadata()).height,1280);
 const choice2={...choice,preferredVisualFamily:'taoist_inner_alchemy',preferredPalette:'natural_linen'};const next=await createStartup(store,live,[choice2],ILLUSTRATION_STYLE,true);assert.equal(next.startup.books[0].existingArtwork.sha256,sha256(art));
 const doc2=singleIllustrationManifest(next.startup,next.startupSha,choice2,{scalePct:55,verticalAlign:'lower',ink:'auto',titleLayout:'editorial',emphasisWord:0});validateResult(doc2);const p2=await upload(store,await pack(doc2,[png('s001.png',art)]));assert.equal(p2.prepared[0].revision.artworkSha,p.prepared[0].revision.artworkSha);assert.notEqual(p2.prepared[0].revision.assets.composed,p.prepared[0].revision.assets.composed);
 const second=await activate(p2);reg=await readRegistry(store);
 const editorial=structuredClone(live.library);editorial.books[0].summary_short='Frissített szerkesztői ajánló';
 const projected=projectCoverBook(editorial.books[0],reg.registry.revisions[legacyId].styleVersion);
 assert.notEqual(coverInputSha(projected.book,projected.display),reg.registry.revisions[legacyId].coverInputSha);
 assert.equal(coverVisibilitySha(projected.book,projected.display),reg.registry.revisions[legacyId].visibilitySha);
 await applyTransition(store,{...live,library:editorial},reg.etag,'rollback',[legacyId],{[choice.bookId]:second});reg=await readRegistry(store);assert.equal(activeView(reg.registry,{...live,library:editorial})[choice.bookId].revisionId,legacyId);
});
