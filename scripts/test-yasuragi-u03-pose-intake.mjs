import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { assessNewPoseDraft } from '../src/features/yasuragi/lib/practice-review.ts';
import { createSavedV2AuthoringProject, parseSavedV2AuthoringProject } from '../src/features/yasuragi/lib/practice-v2-authoring-project.ts';
import { YASURAGI_V2_UX_DEMO } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const normal = slug => slug.trim().toLowerCase().replaceAll(' ', '_');
const record = (id='pose_u03_test') => ({ id, slug: 'u03_slug', status: 'draft', content_status: 'draft', validated: false,
  mannequin_angled: { status: 'missing', asset_ref: null } });

test('U03: v1 safe-create guard allows only absent unapproved drafts', () => {
  assert.equal(assessNewPoseDraft('pose_u03_test',record(),[], normal),'ok');
  assert.equal(assessNewPoseDraft('pose_u03_test',{...record(),status:'active'},[], normal),'unsafe_state');
  assert.equal(assessNewPoseDraft('pose_u03_test',{...record(),content_status:'published'},[], normal),'unsafe_state');
  assert.equal(assessNewPoseDraft('pose_u03_test',{...record(),validated:true},[], normal),'unsafe_state');
  assert.equal(assessNewPoseDraft('pose_u03_test',{...record(),mannequin_angled: {status:'generated',asset_ref:'x'}},[], normal),'unsafe_state');
  assert.equal(assessNewPoseDraft('another_id',record(),[],normal),'unsafe_state');
});

test('U03: duplicate ID or normalized slug stops creation, no accidental update path', () => {
  assert.equal(assessNewPoseDraft('pose_u03_test',record(),[{id:'pose_u03_test',slug:'other'}],normal),'collision');
  assert.equal(assessNewPoseDraft('pose_u03_test',record(),[{id:'another',slug:'U03_SLUG'}],normal),'collision');
  assert.equal(assessNewPoseDraft('pose_u03_test',record(),[{id:'another',slug:'other'}],normal),'ok');
});

test('U03: project hash stays protected and complete after unrelated pose intake', () => {
  const src={format:'yasuragi.authoring.v2',status:'draft',projectId:'project_u03',practice:structuredClone(YASURAGI_V2_UX_DEMO),
    poseProposals:[{poseId:'pose_u03_test',record:record(), illustration:{brief:'Részletes eredeti jóga ászana illusztrációs brief.'}}]};
  const archived=createSavedV2AuthoringProject(src,null,'2026-11-26T20:00:00.000Z');
  assert.deepEqual(parseSavedV2AuthoringProject(JSON.stringify(archived),'project_u03'),archived);
  const altered=structuredClone(archived);altered.source.poseProposals[0].record.status='active';
  assert.throws(()=>parseSavedV2AuthoringProject(JSON.stringify(altered),'project_u03'));
});

test('U03: private endpoint requires authentication for reads and origin guard for mutations', async () => {
  const api=await read('src/app/api/admin/yasuragi/practices/v2/pose-intake/route.ts');
  assert.match(api,/requireAdmin\(\)/);assert.match(api,/requireAdmin\(request\)/);
  assert.match(api,/MAX_BYTES = 4096/);assert.match(api,/Object.keys\(body\)\.sort\(\)/);
  assert.match(api,/body.confirm !== true/);assert.match(api,/V2_AUTHORING_PROJECT_ID\.test/);
  assert.match(api,/project\.sha256 !== body\.projectSha256/);
  assert.match(api,/readV2AuthoringProject/);assert.match(api,/HEADERS/);
});

test('U03: selected pose is checked against CURRENT CAS revision and full schema/quality', async () => {
  const api=await read('src/app/api/admin/yasuragi/practices/v2/pose-intake/route.ts');
  const helper=await read('src/features/yasuragi/lib/practice-v2-pose-intake.ts');
  assert.match(api,/store\.readPoseSnapshot\(\)/);
  assert.match(api,/revision !== body\.expectedRevision/);
  assert.match(api,/assessV2PoseProposal\(proposal, poses, normalizeSlug\)/);
  assert.match(api,/assessment\.item\.state !== "ready"/);
  assert.match(api,/store\.savePoses\(\[\.\.\.poses, assessment\.record\], revision\)/);
  assert.match(api,/PoseRevisionConflict/);
  assert.match(helper,/PoseSchema\.safeParse/);assert.match(helper,/validatePoseQuality/);
  assert.match(helper,/assessNewPoseDraft/);assert.match(helper,/pose\.mannequin_front/);
  assert.match(helper,/pose\.validated_by/);
});

test('U03: no other private or public persistence path and no automatic retries', async () => {
  const api=await read('src/app/api/admin/yasuragi/practices/v2/pose-intake/route.ts');
  const helper=await read('src/features/yasuragi/lib/practice-v2-pose-intake.ts');
  assert.doesNotMatch(api+helper,/savePracticeV2Draft|savePracticeRelease|saveV2AuthoringProject|put\s*\(|publishPose|retry\s*\(/);
  assert.match(api,/publication: "not_supported"/);assert.match(api,/status: "draft", contentStatus: "draft", validated: false/);
  assert.match(api,/expectedRevision/);
});

test('U03: opt-in inspector only for stored projects, with two-step confirmation', async () => {
  const ui=await read('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx');
  const intake=await read('src/features/yasuragi/components/YasuragiV2PoseIntake.tsx');
  assert.match(ui,/setSelectedProject\(result\.project\)/);
  assert.match(ui,/selectedProject && <YasuragiV2PoseIntake/);
  assert.match(intake,/window\.confirm/);assert.match(intake,/approved/);assert.match(intake,/aria-pressed/);
  assert.match(intake,/submitted\.includes/);assert.match(intake,/expectedRevision: preview\.revision/);
  assert.doesNotMatch(ui+intake,/savePracticeRelease|publishPractice|approvePose/);
});

test('U03: publication, existing v1 and U02 project storage stay isolated', async () => {
  const old=await read('src/app/api/admin/yasuragi/practices/pose/route.ts');
  const archived=await read('src/app/api/admin/yasuragi/practices/v2/authoring-projects/route.ts');
  assert.match(old,/readPracticeDraft/);assert.match(old,/savePoses/);
  assert.doesNotMatch(archived,/savePoses/);
});
