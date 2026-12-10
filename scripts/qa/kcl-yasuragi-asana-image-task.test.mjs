import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { assertReviewTarget } from '../../src/features/yasuragi/lib/asana-review-scope.ts';
import { imageUrl } from '../../src/features/yasuragi/lib/asana-review-export.ts';
const read = p => readFile(new URL('../../'+p,import.meta.url),'utf8');

test('targeted QA rejects unrelated slots, apply operations and destructive full draft restore',()=>{
  for(const [kind,key] of [['review','reviews'],['apply','operations']]){
    assert.doesNotThrow(()=>assertReviewTarget('pose-a',{[key]:[{poseId:'pose-a'}]},kind));
    for(const bad of [{[key]:[{poseId:'pose-a'},{poseId:'pose-b'}]},{[key]:[]},null,{}])assert.throws(()=>assertReviewTarget('pose-a',bad,kind));
  }
  assert.throws(()=>assertReviewTarget('pose-a',{},'draft'));
  assert.doesNotThrow(()=>assertReviewTarget('',{},'draft'));
});
test('canonical local image URL works in QA; malformed private paths stay unsupported',()=>{
  const base='/api/admin/kcl/yasuragi/image/'+ 'a'.repeat(64);
  assert.equal(imageUrl(base+'.png'),base+'.png');
  assert.equal(imageUrl(base+'.webp'),base+'.webp');
  for(const ref of [base+'.jpg',base+'.png?x=1',base+'.png/../a','/api/admin/kcl/yasuragi/image/short.png','https://evil.example/yogi/images/a.png'])assert.equal(imageUrl(ref),'');
});
test('record navigation and native Result gates keep exact context, full registry and guarded direct image upload',async()=>{
  const page=await read('src/app/admin/yasuragi/asanas/page.tsx');
  const studio=await read('src/features/yasuragi/components/YasuragiAsanaStudio.tsx');
  const qa=await read('src/features/yasuragi/components/YasuragiAsanaReviewWorkspace.tsx');
  const route=await read('src/app/api/admin/yogi-knowledge/illustration/route.ts');
  assert.match(page,/YasuragiAsanaReviewExport key=\{poseId \|\| "all"\} targetPoseId=\{poseId\}/);
  assert.match(studio,/asanaWorkspaceHref\(selected.id, returnDraft, "review"\)/);
  assert.match(qa,/asanaWorkspaceHref\(selected.poseId,returnDraft\)/);
  assert.match(qa,/assertReviewTarget\(targetPoseId,raw,kind\)/);
  assert.match(qa,/reviewRows\(result.poses\).find\(row=>!targetPoseId\|\|row.poseId===targetPoseId\)/);
  assert.match(qa,/reconcileReviews\(stored.draft,reviewRows\(result.poses\)/);
  assert.match(studio,/body.set\("expected_revision", revision\)/);
  assert.match(route,/expectedRevision !== initialRevision/);
  assert.match(route,/revision !== expectedRevision/);
  assert.match(studio,/\[selected, dirty, savingText, savingImage, pickFile\]/);
});
