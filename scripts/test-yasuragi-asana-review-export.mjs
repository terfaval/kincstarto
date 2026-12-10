import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildReviewZip, crc32, detectReviewImage, fitCanvas, inspectAlpha, jsonFile, sha256, textFile } from '../src/features/yasuragi/lib/asana-review-zip.ts';
const read = p => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
test('CRC32 and SHA256 known vectors', async () => {
  const data = new TextEncoder().encode('123456789');
  assert.equal(crc32(data), 0xcbf43926);
  assert.equal(await sha256(data), '15e2b0d3c33891ebb0f1ef609ec419420c20e320ce94c65fbc8c3312448eb225');
});
test('ZIP local headers, original bytes and central directory', async () => {
  const files=[textFile('README.md','Ászanatár'),jsonFile('catalogue/poses.json', [{id:'test'}])];
  const buf=Buffer.from(await buildReviewZip(files).arrayBuffer());
  let off=0;
  for(const file of files){
    assert.equal(buf.readUInt32LE(off),0x04034b50); assert.equal(buf.readUInt16LE(off+8),0);
    assert.equal(buf.readUInt32LE(off+14),crc32(file.bytes));
    const n=buf.readUInt16LE(off+26); assert.equal(buf.toString('utf8',off+30,off+30+n),file.path);
    assert.deepEqual(buf.subarray(off+30+n,off+30+n+file.bytes.length),Buffer.from(file.bytes));
    off+=30+n+file.bytes.length;
  }
  assert.equal(buf.readUInt32LE(off),0x02014b50); assert.equal(buf.readUInt32LE(buf.length-22),0x06054b50); assert.equal(buf.readUInt32LE(buf.length-6),off);
});
test('ZIP rejects duplicate and unsafe names', () => {
  for(const path of ['../x','a/../x','/root','a\\x','C:/x']) assert.throws(()=>buildReviewZip([textFile(path,'x')]));
  assert.throws(()=>buildReviewZip([textFile('x','a'),textFile('x','b')]));
});
test('full canvas fit preserves relative scale and aspect ratio', () => {
  assert.deepEqual(fitCanvas(1536,1536,300),{width:300,height:300,x:0,y:0});
  assert.deepEqual(fitCanvas(1500,1000,300),{width:300,height:200,x:0,y:50});
  assert.deepEqual(fitCanvas(1000,1500,300),{width:200,height:300,x:50,y:0});
});
test('alpha observations distinguish opaque, empty, edge contact and partial alpha', () => {
  const pixels=new Uint8ClampedArray(3*3*4);
  assert.equal(inspectAlpha(pixels,3,3).alphaState,'empty');
  pixels[4*4+3]=128;
  const m=inspectAlpha(pixels,3,3); assert.equal(m.edgeContact,false); assert.equal(m.partialAlphaPixels,1); assert.deepEqual(m.bounds,{x:1,y:1,width:1,height:1});
  pixels[3]=255; assert.equal(inspectAlpha(pixels,3,3).edgeContact,true);
  pixels.fill(255); assert.equal(inspectAlpha(pixels,3,3).alphaState,'opaque');
});
test('file type detection uses bytes not names', () => {
  assert.equal(detectReviewImage(new Uint8Array([137,80,78,71,13,10,26,10,...Array(16).fill(0)])),'png');
  assert.equal(detectReviewImage(new TextEncoder().encode('RIFF0000WEBP')),'webp');
  assert.equal(detectReviewImage(new Uint8Array([255,216,255,1])),'jpg');
  assert.equal(detectReviewImage(new TextEncoder().encode('<html>')) ,null);
});
test('read-only export uses canonical protected GET, rechecks snapshot and no crop', async () => {
  const source=await read('src/features/yasuragi/lib/asana-review-export.ts');
  assert.match(source,/\/api\/admin\/yogi-knowledge\/poses/); assert.match(source,/end\.revision !== start\.revision/);
  assert.match(source,/fitCanvas\(bitmap\.width,bitmap\.height,CELL\)/); assert.match(source,/normalizeBoundingBox:false/);
  assert.match(source,/mannequin_angled.*mannequin_front/); assert.doesNotMatch(source,/method:\s*["'](?:POST|PUT|DELETE|PATCH)/);
  const page=await read('src/app/admin/yasuragi/asanas/page.tsx'); assert.match(page,/await isAdminRequest\(\)/); assert.match(page,/<YasuragiAsanaReviewExport/);
});

test('export orchestration: original bytes, missing/unavailable slots, manifest hashes and stale snapshot', async (t) => {
  const {createAsanaReviewExport}=await import('../src/features/yasuragi/lib/asana-review-export.ts');
  const png=new Uint8Array([137,80,78,71,13,10,26,10,...Array(16).fill(0)]);
  const pose=(id,ref)=>({id,slug:id,name_hu:id,name_en:id,status:'active',content_status:'published',validated:false,mannequin_angled:{asset_ref:ref,status:ref?'verified':'missing'}});
  const localRef='/api/admin/kcl/yasuragi/image/'+'a'.repeat(64)+'.png';
  const poses=[pose('ok',localRef),pose('missing',null),pose('unavailable','https://invalid.example/a.png')];
  let stale=false, reads=0, qaMode="saved", qaReads=0;
  const {blankReview,reviewRows}=await import('../src/features/yasuragi/lib/asana-review-workspace.ts');
  const reviewed={...blankReview(reviewRows(poses)[0],await sha256(png)),notes:'saved QA'};
  const oldMissing={...blankReview(reviewRows(poses)[1]),notes:'missing'};
  const changed={...blankReview(reviewRows(poses)[2],'a'.repeat(64)),notes:'unavailable'};
  const registry={version:'v1',savedAt:'2026-12-06T00:00:00Z',draft:{schema:'yasuragi.asana-review.workspace-draft.v1',proposalOnly:true,catalogueRevision:'old',reviews:[reviewed,oldMissing,changed]}};
  t.mock.method(globalThis,'fetch',async url=>{
    if(url==='/api/admin/yogi-knowledge/poses') return Response.json({poses,revision:stale&&++reads>1?'changed':'r1'});
    if(url==='/api/admin/yasuragi/asanas/review-registry'){if(qaMode==='unavailable')return new Response('',{status:503});return Response.json(qaMode==='changed'&&++qaReads>1?{...registry,version:'v2'}:registry);}
    if(url===localRef) return new Response(png);
    throw Error('unexpected network URL');
  });
  const previousDoc=globalThis.document, previousBitmap=globalThis.createImageBitmap;
  globalThis.document={createElement(){const el={width:0,height:0,toBlob(fn){fn(new Blob([png],{type:'image/png'}));},getContext(){return {fillRect(){},strokeRect(){},drawImage(){},fillText(){},getImageData(){const data=new Uint8ClampedArray(el.width*el.height*4);data[3]=255;return {data};}};}};return el;}};
  globalThis.createImageBitmap=async()=>({width:2,height:2,close(){}});
  try {
    const result=await createAsanaReviewExport(new AbortController().signal,()=>{},new File([png],'concept.png'));
    assert.deepEqual(result.counts,{poses:3,slots:3,included:1,missing:1,unavailable:1,measurementPending:0});
    const buf=Buffer.from(await result.blob.arrayBuffer()), entries=new Map();let off=0;
    while(buf.readUInt32LE(off)===0x04034b50){const n=buf.readUInt16LE(off+26),size=buf.readUInt32LE(off+18);entries.set(buf.toString('utf8',off+30,off+30+n),buf.subarray(off+30+n,off+30+n+size));off+=30+n+size;}
    const manifest=JSON.parse(entries.get('manifest.json'));assert.equal(manifest.catalogueRevision,'r1');
    assert.equal(manifest.references.conceptAnchor.status,'operator_supplied_unverified_master');
    const contract=JSON.parse(entries.get('review-contract.json')); const template=JSON.parse(entries.get('result-template.json')); assert.equal(contract.schema,'yasuragi.asana-review.result.v1'); assert.equal(template.sourceExportId,manifest.exportId); assert.equal(template.sourceCatalogueRevision,manifest.catalogueRevision); assert.deepEqual(template.reviews,[]); assert.ok(manifest.files.some(f=>f.path==='review-contract.json'));
    const applyContract=JSON.parse(entries.get('apply-contract.json'));const applyTemplate=JSON.parse(entries.get('apply-result-template.json'));assert.equal(applyContract.schema,'yasuragi.asana-review.apply-result.v1');assert.equal(applyContract.operationLimit,10);assert.equal(applyTemplate.sourceExportId,manifest.exportId);assert.equal(applyTemplate.sourceCatalogueRevision,manifest.catalogueRevision);assert.deepEqual(applyTemplate.operations,[]);
    assert.deepEqual(entries.get('images/published/0001-ok-mannequin_angled.png'),Buffer.from(png));
    const saved=JSON.parse(entries.get('catalogue/qa-review.json'));assert.equal(saved.status,'saved');assert.equal(saved.draft.catalogueRevision,'r1');assert.deepEqual(saved.draft.reviews,[reviewed,oldMissing]);assert.equal(saved.inactive[0].reason,'unavailable');assert.equal(manifest.savedQA.active,2);assert.equal(manifest.savedQA.inactive,1);
    for(const f of manifest.files)assert.equal(await sha256(new Uint8Array(entries.get(f.path))),f.sha256);
    const targeted=await createAsanaReviewExport(new AbortController().signal,()=>{},undefined,'ok');
    assert.deepEqual(targeted.counts,{poses:1,slots:1,included:1,missing:0,unavailable:0,measurementPending:0});
    const single=Buffer.from(await targeted.blob.arrayBuffer()), targetEntries=new Map();let pos=0;
    while(single.readUInt32LE(pos)===0x04034b50){const n=single.readUInt16LE(pos+26),size=single.readUInt32LE(pos+18);targetEntries.set(single.toString('utf8',pos+30,pos+30+n),single.subarray(pos+30+n,pos+30+n+size));pos+=30+n+size;}
    const targetManifest=JSON.parse(targetEntries.get('manifest.json'));
    assert.equal(targetManifest.scope,'selected-pose');assert.equal(targetManifest.targetPoseId,'ok');
    assert.deepEqual(JSON.parse(targetEntries.get('catalogue/assets.json')).map(x=>x.poseId),['ok']);
    assert.equal(JSON.parse(targetEntries.get('catalogue/poses.json')).length,3);
    assert.deepEqual(JSON.parse(targetEntries.get('catalogue/qa-review.json')).draft.reviews,[reviewed]);
    assert.deepEqual(JSON.parse(targetEntries.get('task-context.json')).targetIds,['ok']);
    assert.ok(targetEntries.has('TASK.md'));
    for(const f of targetManifest.files)assert.equal(await sha256(new Uint8Array(targetEntries.get(f.path))),f.sha256);
    await assert.rejects(createAsanaReviewExport(new AbortController().signal,()=>{},undefined,'absent'),/nem található/);
    const missing=await createAsanaReviewExport(new AbortController().signal,()=>{},undefined,'missing');
    assert.equal(missing.counts.missing,1);assert.equal(missing.counts.included,0);
    qaMode='changed';qaReads=0;await assert.rejects(createAsanaReviewExport(new AbortController().signal,()=>{}),/QA export közben megváltozott/);
    qaMode='unavailable';const offline=await createAsanaReviewExport(new AbortController().signal,()=>{});assert.ok(Buffer.from(await offline.blob.arrayBuffer()).includes(Buffer.from('"status": "unavailable"')));
    qaMode='saved';stale=true;reads=0;await assert.rejects(createAsanaReviewExport(new AbortController().signal,()=>{}),/export közben megváltozott/);
  } finally { if(previousDoc===undefined)delete globalThis.document;else globalThis.document=previousDoc;if(previousBitmap===undefined)delete globalThis.createImageBitmap;else globalThis.createImageBitmap=previousBitmap; }
});
