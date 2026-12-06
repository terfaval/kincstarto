import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { APPLY_SCHEMA, parseApplyResult, hashBytes, previewReviewApply, applyReviewResult } from '../src/features/yasuragi/lib/asana-review-apply.ts';
import { renderApplyImage, readApplyImage } from '../src/features/yasuragi/lib/asana-review-apply-images.ts';
import { reviewRows, blankReview } from '../src/features/yasuragi/lib/asana-review-workspace.ts';
const base=JSON.parse(await readFile(new URL('../data/yogi/poses.json',import.meta.url),'utf8'))[0];
const transform={scalePercent:85,offsetX:0,offsetY:0};
const pixels=Buffer.alloc(400*400*4);for(let y=50;y<350;y++)for(let x=50;x<350;x++){const i=(y*400+x)*4;pixels[i]=190;pixels[i+1]=80;pixels[i+3]=255;}
const png=await sharp(pixels,{raw:{width:400,height:400,channels:4}}).png().toBuffer(), hash=hashBytes(png);
const pose=(id,status='draft',content_status='verified')=>({...base,id,slug:id,name_hu:id,status,content_status,validated:true,mannequin_angled:{...base.mannequin_angled,asset_ref:`https://example.public.blob.vercel-storage.com/yogi/images/${id}/original.png`,status:'verified'}});
const op=(id,kind='scale')=>({kind,poseId:id,slot:'mannequin_angled',checksum:hash,...(kind==='scale'?{transform}:{})});
const result=(operations=[op('p1')])=>({schema:APPLY_SCHEMA,proposalOnly:true,sourceExportId:'32d31e6c-b0ba-4251-a46e-74dacc00b46f',sourceCatalogueRevision:'r1',operations});
function fixture(){
 const raw={revision:'r1',poses:[pose('p1','active','published'),pose('p2'),pose('p3')]};
 const projected={revision:'r1',poses:raw.poses.map(p=>({...p,props:['projected']}))};
 const reviews=reviewRows(projected.poses).filter(r=>r.slot==='mannequin_angled').map(r=>({...blankReview(r,hash),qa:{identity:'pass',style:'pass',anatomy:'pass',scale:r.poseId==='p1'?'fail':'pass',technical:'pass'},action:r.poseId==='p1'?'rescale':'keep',role:'illustration',...(r.poseId==='p1'?{proposedTransform:{...transform}}:{})}));
 const registry={version:'q1',savedAt:'2026-12-06T00:00:00Z',draft:{schema:'yasuragi.asana-review.workspace-draft.v1',proposalOnly:true,catalogueRevision:'r1',reviews}};
 const calls={uploads:0,saves:0,committed:null};const uploaded=new Map();
 const deps={readCatalogue:async()=>projected,readRawCatalogue:async()=>raw,readRegistry:async()=>registry,readImage:async ref=>uploaded.get(ref)??png,render:renderApplyImage,validatePublication:()=>[],saveImage:async(p,bytes)=>{calls.uploads++;const ref=`new-${p.id}`;uploaded.set(ref,bytes);return ref;},saveCatalogue:async(poses,rev)=>{assert.equal(rev,'r1');calls.saves++;calls.committed=poses;return 'r2';}};
 return {raw,projected,registry,calls,deps};
}
test('006 strict proposal contract, exact primary slot and one operation per pose',()=>{
 assert.equal(parseApplyResult(result(),'r1').operations[0].transform.scalePercent,85);
 for(const val of [{...result(),confirm:true},{...result(),proposalOnly:false},{...result(),sourceCatalogueRevision:'r2'},result([]),result([op('p1'),op('p1','publish')]),result([{...op('p1'),slot:'mannequin_front'}]),result([{...op('p1'),ref:'https://evil'}]),result([{...op('p1'),checksum:'x'}]),result([{...op('p1'),transform:{...transform,offsetX:769}}]),result(Array.from({length:11},(_,i)=>op(`p${i}`)))])assert.throws(()=>parseApplyResult(val,'r1'));
});
test('006 real RGBA render, whole canvas, deterministic output, clipping and opaque blocked',async()=>{
 const rendered=await renderApplyImage(png,transform), meta=await sharp(rendered.bytes).metadata();assert.equal(meta.width,1536);assert.equal(meta.height,1536);assert.equal(meta.hasAlpha,true);assert.ok(rendered.margin>=245);assert.match(rendered.correctedPreview,/^data:image\/webp;base64,/);assert.equal(hashBytes(rendered.bytes),hashBytes((await renderApplyImage(png,transform)).bytes));
 await assert.rejects(renderApplyImage(png,{scalePercent:200,offsetX:0,offsetY:0}),/levág/);const opaque=await sharp({create:{width:400,height:400,channels:3,background:'red'}}).png().toBuffer();await assert.rejects(renderApplyImage(opaque,transform));await assert.rejects(renderApplyImage(Buffer.from('not image'),transform));
});
test('006 non-square whole canvas, integer translation and transparent padding crop',async()=>{
 const img=await sharp(png).extend({left:200,right:200,top:0,bottom:0,background:{r:0,g:0,b:0,alpha:0}}).png().toBuffer();const out=await renderApplyImage(img,{scalePercent:120,offsetX:10,offsetY:0});assert.ok(out.margin>350);assert.equal((await sharp(out.bytes).metadata()).width,1536);
});
test('006 preview has no uploads or writes; mixed batch applies one raw CAS, preserves existing fields and QA',async()=>{
 const f=fixture(), input=result([op('p1'),op('p2','publish')]), initial=JSON.stringify(f.raw), qa=JSON.stringify(f.registry);
 const view=await previewReviewApply(input,f.deps);assert.equal(f.calls.uploads,0);assert.equal(f.calls.saves,0);assert.equal(view.items.length,2);assert.ok(view.items.every(p=>p.publicChange));
 const applied=await applyReviewResult(input,view.fingerprint,f.deps);assert.deepEqual(applied,{revision:'r2',scaled:1,published:1});assert.equal(f.calls.uploads,1);assert.equal(f.calls.saves,1);
 assert.equal(f.calls.committed[0].mannequin_angled.asset_ref,'new-p1');assert.equal(f.calls.committed[0].content_status,'published');assert.equal(f.calls.committed[0].validated,true);assert.deepEqual(f.calls.committed[0].props,f.raw.poses[0].props);assert.deepEqual(f.calls.committed[1],{...f.raw.poses[1],status:'active',content_status:'published'});assert.deepEqual(f.calls.committed[2],f.raw.poses[2]);assert.equal(JSON.stringify(f.raw),initial);assert.equal(JSON.stringify(f.registry),qa);
});
test('006 stale catalogue, outdated QA, mismatched source, invalid role or changed proposal fail closed',async()=>{
 for(const edit of [f=>{f.registry.draft.catalogueRevision='r0';},f=>{f.registry.draft.reviews[0].role='anatomy_reference';},f=>{f.registry.draft.reviews[0].proposedTransform.scalePercent=90;},f=>{f.registry.draft.reviews[0].qa.anatomy='fail';},f=>{f.deps.readImage=async()=>Buffer.from('different');},f=>{f.raw.revision='r2';}]){const f=fixture();edit(f);await assert.rejects(previewReviewApply(result(),f.deps));assert.equal(f.calls.uploads+f.calls.saves,0);}
});
test('006 publication requires validated canonical content, all QA pass, safe public image and quality',async()=>{
 for(const edit of [f=>{f.projected.poses[1].validated=false;},f=>{f.projected.poses[1].content_status='draft';},f=>{f.registry.draft.reviews[1].qa.anatomy='warning';},f=>{f.projected.poses[1].mannequin_angled.status='generated';},f=>{f.deps.validatePublication=()=>['hard error'];}]){const f=fixture();edit(f);await assert.rejects(previewReviewApply(result([op('p2','publish')]),f.deps));assert.equal(f.calls.saves,0);}
});
test('006 fingerprint is tied to revision, saved QA and actual output; no upload before match',async()=>{
 const f=fixture();const view=await previewReviewApply(result(),f.deps);f.registry.version='q2';await assert.rejects(applyReviewResult(result(),view.fingerprint,f.deps),/előnézet/);assert.equal(f.calls.uploads,0);assert.equal(f.calls.saves,0);
});
test('006 upload or post-upload QA conflict never commits partially; no retry or deletion',async()=>{
 for(const edit of [f=>{f.deps.saveImage=async()=>{throw Error('upload');};},f=>{f.deps.saveImage=async()=> 'wrong';},f=>{const original=f.deps.saveImage;f.deps.saveImage=async(...args)=>{const ref=await original(...args);f.registry.version='q2';return ref;};}]){const f=fixture();const view=await previewReviewApply(result(),f.deps);edit(f);await assert.rejects(applyReviewResult(result(),view.fingerprint,f.deps));assert.equal(f.calls.saves,0);}
});
test('006 canonical reader blocks arbitrary URLs, traversal and private hosts without fetching',async()=>{
 for(const ref of ['https://evil.example/yogi/images/a.png','https://foo.private.blob.vercel-storage.com/yogi/images/a.png','https://example.public.blob.vercel-storage.com/yogi/images/a.png?x=1','https://example.public.blob.vercel-storage.com:8443/yogi/images/a.png','/yogi-images/../secret'])await assert.rejects(readApplyImage(ref));
});
test('006 wiring: auth and explicit confirmation, separate apply from proposal merge, raw store, contract export',async()=>{
 const read=path=>readFile(new URL(`../${path}`,import.meta.url),'utf8');const route=await read('src/app/api/admin/yasuragi/asanas/review-apply/route.ts');const ui=await read('src/features/yasuragi/components/YasuragiAsanaReviewApply.tsx');const workspace=await read('src/features/yasuragi/components/YasuragiAsanaReviewWorkspace.tsx');const exp=await read('src/features/yasuragi/lib/asana-review-export.ts');
 assert.match(route,/requireAdmin\(request\)/);assert.match(route,/body.confirm===true/);assert.match(route,/readRawPoseSnapshot/);assert.match(ui,/window.confirm/);assert.match(ui,/fingerprint:preview.fingerprint,confirm:true/);assert.match(workspace,/YasuragiAsanaReviewApply disabled=\{busy\|\|dirty/);assert.match(exp,/apply-result-template.json/);assert.match(exp,/apply-contract.json/);
});

test('006 second upload failure leaves the entire catalogue unchanged',async()=>{
 const f=fixture();const q=f.registry.draft.reviews[1];q.action='rescale';q.proposedTransform={...transform};const input=result([op('p1'),op('p2')]);const view=await previewReviewApply(input,f.deps);const original=f.deps.saveImage;f.deps.saveImage=async(p,b)=>{if(p.id==='p2')throw Error('second upload failed');return original(p,b);};
 await assert.rejects(applyReviewResult(input,view.fingerprint,f.deps),/second upload failed/);assert.equal(f.calls.uploads,1);assert.equal(f.calls.saves,0);assert.equal(f.raw.poses[0].mannequin_angled.asset_ref,f.projected.poses[0].mannequin_angled.asset_ref);
});
test('006 raw source change during upload invalidates plan before CAS',async()=>{
 const f=fixture();const view=await previewReviewApply(result(),f.deps);const original=f.deps.saveImage;f.deps.saveImage=async(...args)=>{const ref=await original(...args);f.raw.poses[2].summary='concurrent change';return ref;};
 await assert.rejects(applyReviewResult(result(),view.fingerprint,f.deps),/közben megváltozott/);assert.equal(f.calls.saves,0);
});
