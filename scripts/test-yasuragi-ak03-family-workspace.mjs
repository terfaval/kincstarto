import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildPoseFamilyReview, parsePoseFamilyPilot } from '../src/features/yasuragi/lib/pose-families.ts';
import { familyProposalFromReview, assertFamilySnapshot, newFamilyId, exportFamilyProposal } from '../src/features/yasuragi/lib/pose-family-workspace.ts';
const read = p => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const pilot = parsePoseFamilyPilot(JSON.parse(await read('data/yogi/pose-families.pilot.v1.json')));
const ids = [...new Set([...pilot.families.flatMap(f=>f.members.map(m=>m.poseId)),...pilot.relations.flatMap(r=>[r.fromPoseId,r.toPoseId]),'pose_independent'])];
const rows = ids.map(poseId=>({poseId,nameHu:poseId,status:'active',contentStatus:'published',validated:false,imageReady:true}));
const rev = 'current-revision';
const review = buildPoseFamilyReview(pilot, rows, rev);
const date = '2026-12-06T16:00:00Z';
test('AK03/2: reconstruct exactly the strict proposal, not resolved flags or pose metadata',()=>{
  assert.deepEqual(familyProposalFromReview(review),pilot);
  assert.deepEqual(assertFamilySnapshot(review,rev,rows),pilot);
  assert.doesNotMatch(JSON.stringify(familyProposalFromReview(review)), /imageReady|isRepresentative|referencesValid|catalogueRevision|runtimeAlternatives/);
});
test('AK03/2: reject inconsistent canonical revision or changed pose readiness/name even with same revision',()=>{
  assert.throws(()=>assertFamilySnapshot(review,'other',rows));
  assert.throws(()=>assertFamilySnapshot(review,rev,rows.map(p=>p.poseId===ids[0]?{...p,nameHu:'Changed'}:p)));
  assert.throws(()=>assertFamilySnapshot({...review,saved:true},rev,rows));
});
test('AK03/2: explicit representative change exports without changing members, relations or input',()=>{
  const draft=structuredClone(pilot), old=structuredClone(pilot);
  draft.families[0].representativePoseId=draft.families[0].members[1].poseId;
  const out=exportFamilyProposal(draft,rows,rev,date);
  assert.equal(out.sourceCatalogueRevision,rev); assert.equal(out.sourceGeneratedAt,date);
  assert.equal(out.status,'proposal_only'); assert.deepEqual(out.families[0].members,pilot.families[0].members);
  assert.deepEqual(out.relations,pilot.relations); assert.deepEqual(pilot,old);
});
test('AK03/2: missing relation endpoints remain blocked, even if all families valid',()=>{
  const missing='pose_supported_forward_work_seat';
  assert.throws(()=>exportFamilyProposal(pilot,rows.filter(p=>p.poseId!==missing),rev,date));
});
test('AK03/2: incomplete texts, duplicate memberships, self-links and hidden approval cannot export',()=>{
  for(const edit of [p=>p.families[0].labelHu='',p=>p.families[0].members[0].differenceHu=' ',p=>p.families[1].members.push(p.families[0].members[0]),p=>p.relations[0].toPoseId=p.relations[0].fromPoseId,p=>p.approved=true]){
    const p=structuredClone(pilot); edit(p); assert.throws(()=>exportFamilyProposal(p,rows,rev,date));
  }
});
test('AK03/2: explicit new family IDs never collide and do not mutate source',()=>{
  const id=newFamilyId(pilot,'pose_low_lunge'); assert.equal(id,'family_low_lunge_2');
  assert.match(newFamilyId(pilot,'../weird name'),/^family_[a-z0-9][a-z0-9_]{0,63}$/);
  assert.equal(pilot.families.length,7);
});
test('AK03/2: page stays private, workshop default and old tools remain; registry is the only mutation endpoint',async()=>{
  const page=await read('src/app/admin/yasuragi/asanas/page.tsx');
  const ui=await read('src/features/yasuragi/components/YasuragiPoseFamilyWorkspace.tsx');
  assert.match(page,/await isAdminRequest\(\)/); assert.match(page,/view=families/); assert.match(page,/view === "families" \? <YasuragiPoseFamilyWorkspace/); assert.match(page,/<YasuragiAsanaStudio initialPoseId/);
  assert.match(ui,/latest\.revision !== context\.revision/); assert.match(ui,/JSON\.stringify\(latest\.pilot\)/); assert.match(ui,/assertFamilySnapshot\(review, list\.revision/);
  assert.match(ui,/members: \[newFirstId, newSecondId\]/); assert.match(ui,/beforeunload/); assert.match(ui,/resolveYogiImageUrl/);
  assert.match(ui,/fetch\(REGISTRY_ENDPOINT, \{ method: "POST"/);
  assert.match(ui,/const REGISTRY_ENDPOINT = "\/api\/admin\/yasuragi\/asanas\/families\/registry"/);
  assert.doesNotMatch(ui,/method:\s*["'](?:PUT|PATCH|DELETE)|localStorage|savePoses\(|\/publication/);
});
