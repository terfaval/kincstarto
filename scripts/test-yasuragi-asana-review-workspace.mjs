import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { reviewRows, blankReview, reviewState, validateReview, parseReviewDraft, DIMENSIONS } from '../src/features/yasuragi/lib/asana-review-workspace.ts';
const base=JSON.parse(await readFile(new URL('../data/yogi/poses.json',import.meta.url),'utf8'))[0];
const hash='a'.repeat(64);
const pose={...base, mannequin_angled:{...base.mannequin_angled,asset_ref:'/yogi-images/example.png'}, mannequin_front:{...base.mannequin_angled,asset_ref:'/yogi-images/front.png'}};
const rows=reviewRows([pose]); const row=rows[0];
const draft=reviews=>({schema:'yasuragi.asana-review.workspace-draft.v1',proposalOnly:true,catalogueRevision:'r1',reviews});
test('all primary slots and existing secondary views, including missing images, preserve IDs',()=>{
 const missing={...pose,id:'missing',mannequin_angled:{...pose.mannequin_angled,asset_ref:null},mannequin_front:undefined};
 const slots=reviewRows([pose,missing]);assert.equal(slots.length,3);assert.equal(slots[2].assetRef,null);assert.notEqual(slots[0].key,slots[1].key);assert.equal(slots[0].poseId,pose.id);
});
test('verified source status never confers QA; candidate needs all five pass, role, keep and hash',()=>{
 const start=blankReview(row,hash);assert.equal(reviewState(start),'pending');const qa=Object.fromEntries(DIMENSIONS.map(k=>[k,'pass']));
 assert.equal(reviewState({...start,qa,action:'keep',role:'illustration'}),'candidate');assert.notEqual(reviewState({...start,qa,action:'keep'}),'candidate');assert.notEqual(reviewState({...start,qa,action:'keep',role:'illustration',checksum:null}),'candidate');
 assert.equal(reviewState({...start,qa:{...qa,anatomy:'fail'},action:'keep',role:'illustration'}),'needs_fix');assert.equal(reviewState({...start,role:'anatomy_reference'}),'reference');
});
test('missing slots cannot get visual pass or illustration role',()=>{
 const missing=reviewRows([{...pose,mannequin_angled:{...pose.mannequin_angled,asset_ref:null}}])[0]; const r=blankReview(missing);
 assert.equal(validateReview({...r,action:'create_missing'},missing).action,'create_missing');assert.throws(()=>validateReview({...r,qa:{...r.qa,scale:'pass'}},missing));assert.throws(()=>validateReview({...r,role:'illustration'},missing));assert.throws(()=>validateReview({...r,action:'keep'},missing));
});
test('draft round trip with exact source identifiers and all QA fields',()=>{
 const r={...blankReview(row,hash),notes:'Alfa és méret ellenőrzendő.',action:'rescale'};assert.deepEqual(parseReviewDraft(JSON.parse(JSON.stringify(draft([r]))),'r1',rows).reviews,[r]);
});
test('reject stale revision, wrong refs, duplicated slots, invalid verdicts and malformed hash',()=>{
 const r=blankReview(row,hash);assert.throws(()=>parseReviewDraft(draft([r]),'r2',rows));assert.throws(()=>parseReviewDraft(draft([r,r]),'r1',rows));assert.throws(()=>parseReviewDraft(draft([{...r,assetRef:'other'}]),'r1',rows));assert.throws(()=>parseReviewDraft(draft([{...r,checksum:'bad'}]),'r1',rows));assert.throws(()=>parseReviewDraft(draft([{...r,qa:{...r.qa,scale:'approved'}}]),'r1',rows));assert.throws(()=>parseReviewDraft({...draft([r]),proposalOnly:false},'r1',rows));
});
test('workspace reuses protected snapshot and bounded reader, hashes before review and transfer, never applies',async()=>{
 const s=await readFile(new URL('../src/features/yasuragi/components/YasuragiAsanaReviewWorkspace.tsx',import.meta.url),'utf8');const page=await readFile(new URL('../src/app/admin/yasuragi/asanas/page.tsx',import.meta.url),'utf8');const css=await readFile(new URL('../src/features/yasuragi/styles/YasuragiAsanaReviewWorkspace.module.css',import.meta.url),'utf8');
 assert.match(s,/const hash = await sha256\(bytes\)/);assert.match(s,/await sha256\(await readImage/);assert.match(s,/reconcileReviews\(draft,rows,row=>hashRow/);assert.match(s,/writeReviewRegistry\(registry.version,draft/);assert.match(s,/parseReviewDraft/);assert.match(s,/beforeunload/);assert.doesNotMatch(s,/method:\s*["'](?:POST|PUT|PATCH|DELETE)|localStorage|\/authoring\/apply/);assert.match(page,/await isAdminRequest\(\)/);assert.match(page,/view === "review" \? <YasuragiAsanaReviewWorkspace/);assert.match(css,/object-fit:contain/);assert.match(css,/max-width:420px/);
});
