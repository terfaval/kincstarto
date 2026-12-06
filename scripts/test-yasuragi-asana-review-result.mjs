import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseReviewResult,mergeReviewResult,verifyResultSource,RESULT_SCHEMA} from '../src/features/yasuragi/lib/asana-review-result.ts';
import {reviewRows,blankReview,parseReviewDraft} from '../src/features/yasuragi/lib/asana-review-workspace.ts';
const base=JSON.parse(await readFile(new URL('../data/yogi/poses.json',import.meta.url),'utf8'))[0];
const pose={...base,mannequin_angled:{...base.mannequin_angled,asset_ref:'/yogi-images/test.png'},mannequin_front:undefined};
const missing={...pose,id:'missing',mannequin_angled:{...pose.mannequin_angled,asset_ref:null}};
const source={revision:'r1',poses:[pose,missing]},rows=reviewRows(source.poses),row=rows[0],hash='a'.repeat(64),id='59c36931-6a7b-4c2f-afa4-3f42dc8a0c53';
const transform={scalePercent:88,offsetX:0,offsetY:12};
const entry={poseId:row.poseId,slot:row.slot,checksum:hash,qa:{...blankReview(row).qa,scale:'fail'},role:'illustration',action:'rescale',notes:'Scale correction',proposedTransform:transform};
const missingEntry={poseId:rows[1].poseId,slot:rows[1].slot,checksum:null,qa:blankReview(rows[1]).qa,role:'undecided',action:'create_missing',notes:'Missing'};
const raw=(reviews=[entry,missingEntry])=>({schema:RESULT_SCHEMA,proposalOnly:true,sourceExportId:id,sourceCatalogueRevision:'r1',reviews});
const parse=value=>parseReviewResult(value,'r1',rows);
test('external result uses exact slots, current canonical refs, source export provenance and transforms',()=>{
 const result=parse(raw());assert.equal(result.reviews.length,2);assert.equal(result.reviews[0].assetRef,row.assetRef);assert.equal(result.reviews[0].key,row.key);assert.equal(result.reviews[0].sourceExportId,id);assert.deepEqual(result.reviews[0].proposedTransform,transform);assert.equal(result.reviews[1].assetRef,null);
 const restored=parseReviewDraft({schema:'yasuragi.asana-review.workspace-draft.v1',proposalOnly:true,catalogueRevision:'r1',reviews:result.reviews},'r1',rows);assert.deepEqual(restored.reviews,result.reviews);
});
test('reject wrong revision, invalid export ID, duplicate/unknown slots, wrong ref, wrong/missing checksum, non-proposal',()=>{
 for(const val of [{...raw(),sourceCatalogueRevision:'r2'},{...raw(),sourceExportId:'bad'},{...raw(),proposalOnly:false},raw([]),{...raw(),publish:true},raw([{...entry,output:"corrected.png"}]),raw([entry,entry]),raw([{...entry,slot:'wrong'}]),raw([{...entry,assetRef:'/other.png'}]),raw([{...entry,checksum:null}]),raw([{...entry,checksum:'x'}]),raw([{...missingEntry,checksum:hash}]),raw([{...missingEntry,qa:{...missingEntry.qa,technical:'pass'}}])])assert.throws(()=>parse(val));
});
test('transform is bounded, integer, illustration-only and requires correction action',()=>{
 for(const patch of [{proposedTransform:{...transform,scalePercent:201}},{proposedTransform:{...transform,offsetX:0.1}},{proposedTransform:{...transform,offsetY:769}},{proposedTransform:null},{proposedTransform:{...transform,unit:"percent"}},{role:'anatomy_reference'},{action:'keep'},{action:'reposition'}])assert.throws(()=>parse(raw([{...entry,...patch}])));
 assert.throws(()=>parse(raw([{...missingEntry,proposedTransform:transform}])));assert.equal(parse(raw([{...entry,action:'reposition',proposedTransform:{...transform,scalePercent:100}}])).reviews[0].proposedTransform.scalePercent,100);
});
test('merge defaults to preserving local decisions and only replaces selected result slots',()=>{
 const current={[row.key]:{...blankReview(row,hash),notes:'local'},unrelated:{notes:'untouched'}};const result=parse(raw());
 const keep=mergeReviewResult(current,result,false);assert.equal(keep.skipped,1);assert.equal(keep.added,1);assert.equal(keep.reviews[row.key].notes,'local');
 const replace=mergeReviewResult(current,result,true);assert.equal(replace.replaced,1);assert.equal(replace.reviews[row.key].notes,entry.notes);assert.equal(replace.reviews.unrelated,current.unrelated);assert.equal(current[row.key].notes,'local');
});
test('verification rechecks snapshots and all source bytes; refuses stale or unreachable source',async()=>{
 const result=parse(raw());let calls=0;const get=async()=>{calls++;return source;};let refs=[];
 await verifyResultSource(result,source,get,async ref=>{refs.push(ref);return hash;});assert.equal(calls,2);assert.deepEqual(refs,[row.assetRef]);
 await assert.rejects(verifyResultSource(result,source,get,async()=> 'b'.repeat(64)),/Megváltozott/);
 await assert.rejects(verifyResultSource(result,source,get,async()=>{throw Error('offline');}),/offline/);
 let n=0;await assert.rejects(verifyResultSource(result,source,async()=>++n===1?source:{...source,poses:[]},async()=>hash),/katalógus megváltozott/);
 const signal=AbortSignal.abort();await assert.rejects(verifyResultSource(result,source,get,async()=>hash,signal));
});
test('workspace preview and explicit merge both check source; transforms feed editor; no apply endpoint',async()=>{
 const w=await readFile(new URL('../src/features/yasuragi/components/YasuragiAsanaReviewWorkspace.tsx',import.meta.url),'utf8');const s=await readFile(new URL('../src/features/yasuragi/components/YasuragiAsanaScaleEditor.tsx',import.meta.url),'utf8');
 assert.equal((w.match(/await checkResult\(result,task.signal\)/g)||[]).length,2);assert.match(w,/window.confirm\("A javaslatokat/);assert.match(w,/setResultPreview\(result\)/);assert.match(w,/initialTransform=\{current.proposedTransform\}/);assert.match(s,/initialTransform\?\?DEFAULT_TRANSFORM/);assert.doesNotMatch(w,/method:\s*["'](?:POST|PUT|PATCH|DELETE)|\/authoring\/apply/);
});
