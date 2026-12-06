import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildPoseFamilyReview, parsePoseFamilyPilot, PoseFamilyContractError } from '../src/features/yasuragi/lib/pose-families.ts';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const pilot = JSON.parse(await read('data/yogi/pose-families.pilot.v1.json'));
const memberIds = pilot.families.flatMap(f => f.members.map(m => m.poseId));
const fixtureIds = [...new Set([...memberIds, ...pilot.relations.flatMap(r => [r.fromPoseId, r.toPoseId]), 'pose_standalone'])];
const fixtures = fixtureIds.map(poseId => ({ poseId, nameHu: `Current ${poseId}`, status:'active', contentStatus:'published', validated:false, imageReady:true }));
const revision = pilot.sourceCatalogueRevision;
const review = (p = pilot, rows = fixtures, rev = revision) => buildPoseFamilyReview(p, rows, rev);
const change = fn => { const p = structuredClone(pilot); fn(p); return p; };

test('pilot has seven distinct families, fifteen members and eighteen directional relation proposals', () => {
  const parsed = parsePoseFamilyPilot(pilot);
  assert.equal(parsed.families.length, 7);
  assert.equal(memberIds.length, 15);
  assert.equal(new Set(memberIds).size, 15);
  assert.equal(parsed.relations.length, 18);
  assert.equal(parsed.status, 'proposal_only');
});
test('complete snapshot: one representative per family; all actual IDs partitioned without mutation', () => {
  const before = JSON.stringify([pilot, fixtures]);
  const result = review();
  assert.equal(result.referencesValid, true);
  assert.equal(result.counts.assigned, 15);
  assert.equal(result.counts.assigned + result.counts.standalone, fixtures.length);
  assert.ok(result.standalonePoseIds.includes('pose_standalone'));
  assert.equal(result.mode, 'review_only');
  assert.equal(result.saved, false);
  assert.equal(result.runtimeAlternatives, false);
  assert.equal(result.diagnostics.length, 0);
  for (const f of result.families) {
    assert.equal(f.members.filter(m => m.isRepresentative).length, 1);
    assert.equal(f.members.find(m => m.isRepresentative).poseId, f.representativePoseId);
  }
  assert.equal(JSON.stringify([pilot, fixtures]), before);
});
test('a renamed pose resolves its current name without changing ID or family label', () => {
  const result = review(pilot, fixtures.map(p => p.poseId === memberIds[0] ? {...p, nameHu:'New name'} : p));
  assert.equal(result.families[0].members[0].pose.nameHu, 'New name');
  assert.equal(result.families[0].labelHu, pilot.families[0].labelHu);
});
test('missing representative is visible and invalid; never replaced with an available member', () => {
  const rep = pilot.families[0].representativePoseId;
  const result = review(pilot, fixtures.filter(p => p.poseId !== rep));
  assert.equal(result.referencesValid, false);
  assert.equal(result.families[0].referencesValid, false);
  assert.equal(result.families[0].representativePoseId, rep);
  assert.equal(result.families[0].members.find(m => m.isRepresentative).pose, null);
  assert.ok(result.diagnostics.some(d => d.code === 'missing_family_member' && d.poseId === rep));
});
test('missing nonrepresentative member and missing relation endpoint are not dropped', () => {
  const missing = pilot.families[0].members[1].poseId;
  const relationOnly = 'pose_supported_forward_work_seat';
  const result = review(pilot, fixtures.filter(p => ![missing, relationOnly].includes(p.poseId)));
  assert.equal(result.referencesValid, false);
  assert.equal(result.families[0].members.length, pilot.families[0].members.length);
  assert.equal(result.relations.length, pilot.relations.length);
  assert.ok(result.diagnostics.some(d => d.code === 'missing_relation_pose' && d.poseId === relationOnly));
});
test('changed source revision is disclosed, not treated as a fresh review or new approval', () => {
  const result = review(pilot, fixtures, 'new-revision');
  assert.equal(result.sourceRevisionMatches, false);
  assert.equal(result.catalogueRevision, 'new-revision');
  assert.equal(result.sourceCatalogueRevision, revision);
  assert.equal(result.status, 'proposal_only');
  assert.ok(result.diagnostics.some(d => d.code === 'source_revision_changed'));
});
test('draft/archived or unillustrated members are retained with notices, never made available by grouping', () => {
  const result = review(pilot, fixtures.map(p => p.poseId === memberIds[0] ? {...p,status:'draft',contentStatus:'draft',imageReady:false} : p));
  const member = result.families[0].members[0];
  assert.equal(member.pose.status, 'draft');
  assert.equal(member.pose.imageReady, false);
  assert.equal(member.pose.validated, false);
  assert.ok(result.diagnostics.some(d => d.code === 'not_active_published'));
  assert.ok(result.diagnostics.some(d => d.code === 'image_not_ready'));
  assert.equal(result.runtimeAlternatives, false);
});
test('reject repeated family IDs, repeated members within/across families, singleton and absent representative', () => {
  for (const invalid of [
    p => {p.families[1].familyId = p.families[0].familyId;},
    p => {p.families[0].members.push(p.families[0].members[0]);},
    p => {p.families[1].members.push(p.families[0].members[0]);},
    p => {p.families[0].members = p.families[0].members.slice(0,1);},
    p => {p.families[0].representativePoseId = 'pose_unknown';},
  ]) assert.throws(() => parsePoseFamilyPilot(change(invalid)), PoseFamilyContractError);
});
test('reject unsupported relation, duplicate directed relation, self relation and hidden mutation fields', () => {
  for (const invalid of [
    p => {p.relations[0].kind = 'automatic_substitute';},
    p => {p.relations.push(p.relations[0]);},
    p => {p.relations[0].toPoseId = p.relations[0].fromPoseId;},
    p => {p.publish = true;},
    p => {p.status = 'approved';},
    p => {p.families[0].members[0].alternatives = ['pose_other'];},
    p => {p.families[0].familyId = '../invalid';},
  ]) assert.throws(() => parsePoseFamilyPilot(change(invalid)), PoseFamilyContractError);
});
test('direction is preserved; relation is not a family assignment or automatic practice alternative', () => {
  const result = review();
  const edge = result.relations.find(r => r.kind === 'functional_alternative');
  assert.ok(edge);
  assert.equal(edge.fromPoseId, 'pose_pigeon');
  assert.equal(edge.toPoseId, 'pose_supine_figure_four');
  assert.ok(result.standalonePoseIds.includes(edge.fromPoseId));
  assert.ok(result.standalonePoseIds.includes(edge.toPoseId));
  assert.equal(result.runtimeAlternatives, false);
});
test('duplicate canonical IDs fail closed; richer input cannot leak raw image or secret fields', () => {
  assert.throws(() => review(pilot,[...fixtures,fixtures[0]]), PoseFamilyContractError);
  const result = review(pilot,fixtures.map(p => ({...p, asset_ref:'SENSITIVE', related_pose_ids:['SENSITIVE']})));
  assert.doesNotMatch(JSON.stringify(result), /SENSITIVE|asset_ref|related_pose_ids/);
});
test('empty family catalogue leaves all poses standalone and does not invent a default', () => {
  const result = review(change(p => {p.families=[];p.relations=[];}));
  assert.equal(result.counts.assigned, 0);
  assert.deepEqual(result.standalonePoseIds, fixtures.map(p => p.poseId));
  assert.equal(result.referencesValid, true);
});
test('bundled source catalogue contains all pilot family members (relation-only draft endpoints may be absent)', async () => {
  const poses = JSON.parse(await read('data/yogi/poses.json'));
  const rows = poses.map(p => ({poseId:p.id,nameHu:p.name_hu,status:p.status,contentStatus:p.content_status,validated:p.validated,imageReady:p.mannequin_angled?.status==='verified' && Boolean(p.mannequin_angled.asset_ref)}));
  const result = review(pilot, rows, 'local-source-fixture');
  assert.equal(result.counts.assigned, 15);
  assert.ok(result.families.every(f => f.referencesValid));
  assert.equal(result.counts.assigned + result.counts.standalone, rows.length);
});
test('API remains authenticated, private, fresh and GET-only; no write or player integration', async () => {
  const route = await read('src/app/api/admin/yasuragi/asanas/families/route.ts');
  assert.match(route,/requireAdmin\(\)/);
  assert.ok(route.indexOf('await requireAdmin()') < route.indexOf('readPoseSnapshot()'));
  assert.match(route,/private, no-store/);
  assert.match(route,/force-dynamic/);
  assert.match(route,/buildPoseFamilyReview\(pilot, poses.map/);
  assert.doesNotMatch(route,/export async function (POST|PUT|PATCH|DELETE)|savePoses\(|writeCollection\(/);
  // AK03/5 intentionally exports the editorial family reference in the private Authoring Kit.
  // Runtime and the legacy relinker must still remain independent.
  for(const path of ['src/features/yasuragi/lib/practice-v2-runtime.ts','src/app/api/admin/yogi-knowledge/poses-relink/route.ts']) {
    assert.doesNotMatch(await read(path),/pose-families|pose-families\.pilot/);
  }
});
