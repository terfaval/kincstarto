import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {directUploadFile,singleCoverManifest} from '../../src/features/shiori/covers/direct-transport.ts';
import {openDirectPayload} from '../../src/features/shiori/covers/direct-reader.ts';
const manifest=new File([JSON.stringify({format:'shiori.cover-direct.v1',covers:[{outcome:'proposal',slotId:'s001',artwork:{filename:'s001.png'}},{outcome:'proposal',slotId:'s002',artwork:{filename:'s002.png'}}]})],'result.json');
const a=new File([Uint8Array.of(1,2,3)],'s001.png'),b=new File([Uint8Array.of(4,5,6,7)],'s002.png');
async function local(payload,fn){const dir=await mkdtemp(join(tmpdir(),'shiori-direct-test-'));try{const path=join(dir,'direct.bin');await writeFile(path,payload);return await fn(path);}finally{await rm(dir,{recursive:true,force:true});}}
async function bytes(file){return Buffer.from(await file.arrayBuffer());}
test('direct framing is deterministic across file order and returns exact manifest and master bytes',async()=>{
  const first=await bytes(await directUploadFile(manifest,[b,a])),second=await bytes(await directUploadFile(manifest,[a,b]));assert.deepEqual(first,second);
  await local(first,async path=>{const p=await openDirectPayload(path);try{assert.deepEqual([...p.files],['result.json','covers/s001.png','covers/s002.png']);assert.deepEqual(await p.read('result.json'),await bytes(manifest));assert.deepEqual(await p.read('covers/s001.png'),await bytes(a));assert.deepEqual(await p.read('covers/s002.png'),await bytes(b));await assert.rejects(()=>p.read('covers/s003.png'),/Missing/);}finally{await p.close();}});
});
test('direct client rejects missing, extra, duplicate, traversal, and draft files',async()=>{
  await assert.rejects(()=>directUploadFile(manifest,[a]),/fájlnevek/);
  await assert.rejects(()=>directUploadFile(manifest,[a,b,new File(['x'],'s003.png')]),/fájlnevek/);
  await assert.rejects(()=>directUploadFile(manifest,[a,a]),/egyedi/);
  await assert.rejects(()=>directUploadFile(manifest,[a,new File(['x'],'../s002.png')]),/egyedi/);
  await assert.rejects(()=>directUploadFile(new File(['{"format":"draft"}'],'result.json'),[]),/Result/);
});
test('server framing rejects truncation, duplicate name, invalid length, traversal and trailing bytes',async()=>{
  const payload=await bytes(await directUploadFile(manifest,[a,b])),start=12+manifest.size+4;
  const duplicate=Buffer.from(payload);duplicate.write('s001.png',start+12+a.size,'ascii');
  const wrongName=Buffer.from(payload);wrongName.write('../x.png',start,'ascii');
  const wrongLength=Buffer.from(payload);wrongLength.writeUInt32LE(20_000_001,start+8);
  for(const invalid of [payload.subarray(0,payload.length-1),Buffer.concat([payload,Buffer.of(0)]),duplicate,wrongName,wrongLength])await local(invalid,path=>assert.rejects(()=>openDirectPayload(path),/Invalid|Truncated|Trailing/));
  await local(Buffer.alloc(22),async path=>assert.equal(await openDirectPayload(path),null));
});


test('06: auto manifest binds exact single export identity and original image bytes',async()=>{
 const choice={bookId:'árvíztűrő',preferredLayout:'B',preferredPalette:'jade',preferredVisualFamily:'taoist_classics',visualBrief:'A belső út'};
 const startup={format:'shiori.cover-startup.v2',styleVersion:'shiori-cover-living-v2',origin:'live',exportId:'export1',baseSha:'a'.repeat(64),books:[{slotId:'s001',book:{id:choice.bookId},coverInputSha:'b'.repeat(64),expectedActiveRevision:'c'.repeat(64),preferredLayout:'B',preferredPalette:'jade',preferredVisualFamily:'taoist_classics',visualBrief:'A belső út'}]};
 const result=singleCoverManifest(startup,'d'.repeat(64),choice);
 assert.equal(result.covers[0].expectedActiveRevision,'c'.repeat(64));assert.equal(result.covers[0].coverInputSha,'b'.repeat(64));assert.equal(result.startupSha,'d'.repeat(64));assert.equal(result.covers[0].bookId,choice.bookId);
 for(const field of ['bookId','preferredPalette','preferredLayout','preferredVisualFamily']) assert.throws(()=>singleCoverManifest(startup,'d'.repeat(64),{...choice,[field]:'different'}),/eltér/);
 assert.throws(()=>singleCoverManifest({...startup,books:[...startup.books,...startup.books]},'d'.repeat(64),choice),/Startup/);
 assert.throws(()=>singleCoverManifest(startup,'bad',choice),/Startup/);
 const file=new File([JSON.stringify(result)],'result.json');const packed=await bytes(await directUploadFile(file,[a]));
 await local(packed,async path=>{const opened=await openDirectPayload(path);try{assert.deepEqual(await opened.read('covers/s001.png'),await bytes(a));assert.deepEqual(JSON.parse(await opened.read('result.json')),result);}finally{await opened.close();}});
});

test('08: illustration manifest reuses exact export identity and framing, with integer design',async()=>{
 const {singleIllustrationManifest}=await import('../../src/features/shiori/covers/direct-transport.ts');
 const choice={bookId:'árvíztűrő',preferredLayout:'B',preferredPalette:'jade',preferredVisualFamily:'taoist_classics',visualBrief:'Művészeti próba'};
 const startup={format:'shiori.cover-startup.v3',styleVersion:'shiori-cover-living-v3',origin:'live',exportId:'export1',baseSha:'a'.repeat(64),books:[{slotId:'s001',book:{id:choice.bookId},coverInputSha:'b'.repeat(64),expectedActiveRevision:'c'.repeat(64),preferredLayout:'B',preferredPalette:'jade',preferredVisualFamily:'taoist_classics',visualBrief:choice.visualBrief}]};
 const design={scalePct:72,verticalAlign:'center',ink:'auto'},digest='d'.repeat(64);
 const doc=singleIllustrationManifest(startup,digest,choice,design);assert.equal(doc.format,'shiori.cover-direct.v2');assert.equal(doc.startupSha,digest);assert.equal(doc.covers[0].bookId,choice.bookId);assert.deepEqual(doc.covers[0].illustrationDesign,design);assert.equal(doc.covers[0].typography,undefined);
 assert.throws(()=>singleIllustrationManifest(startup,digest,{...choice,bookId:'other'},design));assert.throws(()=>singleIllustrationManifest(startup,digest,choice,{...design,scalePct:72.5}));
 const framed=await directUploadFile(new File([JSON.stringify(doc)],'result.json'),[new File([new Uint8Array([1,2,3])],'s001.png')]);assert.equal((await framed.slice(0,8).text()),'SHIORI2!');
});
