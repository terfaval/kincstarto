import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {renderFinishedCover,inspectFinishedCover,FINISHED_RENDERER_VERSION} from '../../src/features/shiori/covers/finished-renderer.ts';
import {hanko} from '../../src/features/shiori/covers/renderer.ts';
import {FINISHED_STYLE,ILLUSTRATION_STYLE,validFinishedDesign,validFamilyPalette,visibleSpineCredit} from '../../src/features/shiori/covers/styles.ts';
import {revisionId,sha256,assertRegistry,emptyRegistry} from '../../src/features/shiori/covers/core.ts';
import {singleFinishedManifest,directUploadFile} from '../../src/features/shiori/covers/direct-transport.ts';
const choice={bookId:'árvíztűrő',preferredLayout:'F',preferredPalette:'cinnabar',preferredVisualFamily:'taoist_classics',visualBrief:'Test fixture only'};
const startup={format:'shiori.cover-startup.v4',styleVersion:FINISHED_STYLE,origin:'live',exportId:'export1',baseSha:'a'.repeat(64),books:[{slotId:'s001',book:{id:choice.bookId},coverInputSha:'b'.repeat(64),expectedActiveRevision:null,preferredLayout:'F',preferredPalette:choice.preferredPalette,preferredVisualFamily:choice.preferredVisualFamily,visualBrief:choice.visualBrief}]};
const add={hanko:'add',reviewed:true},embedded={hanko:'embedded',reviewed:true};
const make=(width,height,background='#e4dbca')=>sharp({create:{width,height,channels:3,background}}).png().toBuffer();
test('CL02: explicit finished format and exact ledger identity; no automatic approval',async()=>{
 const doc=singleFinishedManifest(startup,'d'.repeat(64),choice,add);
 assert.equal(doc.format,'shiori.cover-direct.v3');assert.equal(doc.covers[0].layout,'F');assert.equal(doc.startupSha,'d'.repeat(64));assert.equal(doc.covers[0].expectedActiveRevision,null);assert.deepEqual(doc.covers[0].finishedDesign,add);
 assert.equal(doc.covers[0].illustrationDesign,undefined);assert.equal(doc.covers[0].typography,undefined);
 for(const d of [{hanko:'add',reviewed:false},{hanko:'add',reviewed:true,approved:true},{hanko:'other',reviewed:true},null])assert.equal(validFinishedDesign(d),false);
 assert.throws(()=>singleFinishedManifest(startup,'d'.repeat(64),{...choice,bookId:'other'},add));assert.throws(()=>singleFinishedManifest(startup,'d'.repeat(64),{...choice,preferredLayout:'B'},add));
 assert.ok(validFamilyPalette('taoist_classics','cinnabar',FINISHED_STYLE));assert.ok(!validFamilyPalette('taoist_classics','cinnabar',ILLUSTRATION_STYLE));assert.equal(visibleSpineCredit('Ismeretlen szerző',FINISHED_STYLE),'');
 const payload=await directUploadFile(new File([JSON.stringify(doc)],'result.json'),[new File(['fixture'],'s001.png')]);assert.equal(await payload.slice(0,8).text(),'SHIORI2!');
});
test('CL02: original front bytes retained in embedded mode, derivatives contain full image in 2:3 and 4:5',async()=>{
 for(const [w,h] of [[640,960],[640,800]]){
  const source=await make(w,h),before=sha256(source),r=await renderFinishedCover(source,embedded);
  assert.deepEqual(r.composed,source);assert.equal(sha256(source),before);assert.deepEqual(await renderFinishedCover(source,embedded),r);
  for(const key of ['preview','thumbnail']){const m=await sharp(r[key]).metadata();assert.ok(Math.abs(m.width/m.height-w/h)<.005);assert.equal(m.format,'webp');}
 }
});
test('CL02: add exact official Hanko only, no title or palette repaint',async()=>{
 const w=640,h=960,source=await make(w,h),before=sha256(source),result=await renderFinishedCover(source,add);
 const size=Math.round(w*.07),margin=Math.round(w*.035),left=w-margin-size,top=h-margin-size;
 const icon=await sharp(Buffer.from(hanko)).resize(size,size).png().toBuffer();
 const expected=await sharp(source).composite([{input:icon,left,top}]).removeAlpha().raw().toBuffer();
 const actual=await sharp(result.composed).raw().toBuffer();assert.deepEqual(actual,expected);assert.equal(sha256(source),before);
 const original=await sharp(source).raw().toBuffer();assert.deepEqual(actual.subarray(0,top*w*3),original.subarray(0,top*w*3));assert.notDeepEqual(actual,original);
 assert.deepEqual(await renderFinishedCover(source,add),result);
});
test('CL02: rejects transparent, landscape, tiny, trailing and invalid inputs',async()=>{
 const transparent=await sharp({create:{width:640,height:960,channels:4,background:{r:1,g:2,b:3,alpha:.5}}}).png().toBuffer();
 const correct=await make(640,960);
 for(const b of [transparent,await make(960,640),await make(511,767),Buffer.concat([correct,Buffer.of(1)]),Buffer.from('not PNG')]) await assert.rejects(()=>inspectFinishedCover(b));
 await assert.rejects(()=>renderFinishedCover(correct,{hanko:'embedded',reviewed:false}));
});
test('CL02: new identity distinguishes stamp handling and spine palette; legacy rejects F',()=>{
 const h='a'.repeat(64),rev={bookId:'x',artworkSha:h,coverInputSha:h,displaySha:h,layout:'F',palette:'jade',styleVersion:FINISHED_STYLE,rendererVersion:FINISHED_RENDERER_VERSION,visualFamily:'taoist_classics',finishedDesign:add};
 const id=revisionId(rev),registry=emptyRegistry();registry.revisions[id]={...rev,revisionId:id,status:'staged',parentRevision:null,sourceExportId:'x',createdAt:'2026-12-08',assets:{master:h,composed:h,preview:h,thumbnail:h}};
 assert.equal(assertRegistry(registry),registry);assert.notEqual(revisionId({...rev,finishedDesign:embedded}),id);assert.notEqual(revisionId({...rev,palette:'sage'}),id);
 assert.throws(()=>assertRegistry({...registry,revisions:{[id]:{...registry.revisions[id],styleVersion:ILLUSTRATION_STYLE}}}));
});
