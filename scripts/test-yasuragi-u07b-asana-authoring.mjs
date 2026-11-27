import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  ASANA_STARTUP_FORMAT, ASANA_AUTHORING_FORMAT,
  createAsanaStartup, planAsanaResult, AsanaAuthoringError,
} from '../src/features/yasuragi/lib/asana-authoring.ts';
const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const realPoses = JSON.parse(await read('data/yogi/poses.json'));
const poses = realPoses.slice(0,2);
const revision = 'sha256:test-123';
const source = (updates=[], poseProposals=[]) => ({format:ASANA_AUTHORING_FORMAT,baseRevision:revision,updates,poseProposals});
const changed = (key='summary',value='A gyakorlas reszletesebben, egyedi szerkesztoi szoveggel, hosszabban.') => ({ poseId: poses[0].id, changes: {[key]:value} });

test('U07b: Startup contains current catalogue and editorial fields without image pointers', () => {
 const kit=createAsanaStartup(poses,revision,'2026-11-27T00:00:00.000Z');
 assert.equal(kit.format,ASANA_STARTUP_FORMAT);
 assert.equal(kit.baseRevision,revision);
 assert.deepEqual(kit.resultTemplate,source());
 assert.equal(kit.catalogue.length,2);
 const raw=JSON.stringify(kit);
 for(const secret of ['asset_ref','mannequin_angled','validated_by','ai_confidence','blobToken']) assert.doesNotMatch(raw,new RegExp(`"${secret}"`));
 assert.equal(kit.catalogue[0].fields.entry,poses[0].entry);
});
test('U07b: preview lists semantic text/list/duration edits and retains original approval/image', () => {
 const origin=structuredClone(poses[0]);
 const proposal=source([{poseId:origin.id, changes:{summary:'Javasolt rovid, szerkesztett megfogalmazas.',tags:['baratsagos','mozgas'],duration:{min_seconds:45,max_seconds:180}}}]);
 const plan=planAsanaResult(proposal,poses,revision);
 assert.equal(plan.changes.length,1);
 assert.deepEqual(plan.changes[0].fields,['summary','tags','duration']);
 assert.equal(plan.changes[0].after.summary,'Javasolt rovid, szerkesztett megfogalmazas.');
 for (const key of ['id','slug','status','content_status','mannequin_angled','validated']) {
  assert.deepEqual(plan.changes[0].after[key], origin[key]);
 }
 assert.deepEqual(poses[0],origin);
});
test('U07b: object field ordering cannot cause a false change', () => {
 const duration = {...poses[0].duration};
 const plan=planAsanaResult(source([{poseId:poses[0].id,changes:{duration:{max_seconds:duration.max_seconds,min_seconds:duration.min_seconds}}}]),poses,revision);
 // Preserve JSON semantic equivalence for the duration object even if key order changes.
 assert.equal(plan.changes.length,0);
 assert.equal(plan.unchanged,1);
});
test('U07b: stale revision, unsupported root and hidden publishing keys are refused', () => {
 assert.throws(()=>planAsanaResult({...source(),baseRevision:'old'},poses,revision),/revíziója/);
 assert.throws(()=>planAsanaResult({...source(),publish:true},poses,revision),AsanaAuthoringError);
 for(const key of ['status','content_status','validated','mannequin_angled','asset_ref','slug','id','ai_generated']) {
  assert.throws(()=>planAsanaResult(source([changed(key,true)]),poses,revision),/Nem authorolható mező/);
 }
});
test('U07b: invalid payloads, duplicate IDs, unknown pose and oversize groups fail closed',()=>{
 assert.throws(()=>planAsanaResult(null,poses,revision),AsanaAuthoringError);
 assert.throws(()=>planAsanaResult(source([changed(),changed()]),poses,revision),/azonosító/);
 assert.throws(()=>planAsanaResult(source([{poseId:'nonexisting',changes:{summary:'x'}}]),poses,revision),/Nem létező/);
 assert.throws(()=>planAsanaResult(source(Array.from({length:33},(_,i)=>({poseId:`other_${i}`,changes:{summary:'x'}}))),poses,revision),/Túl sok/);
 assert.throws(()=>planAsanaResult(source([changed('attention_points',['', 'x'])]),poses,revision),/Hibás lista/);
 assert.throws(()=>planAsanaResult(source([changed('duration',{min_seconds:200,max_seconds:10})]),poses,revision),/időtartam/);
});
test('U07b: new proposals must carry exact identifiers and illustration briefs',()=>{
 const proposal={poseId:'pose_test_new',record:{id:'pose_test_new'},illustration:{brief:'Original illustrated pose brief'}};
 const plan=planAsanaResult(source([],[proposal]),poses,revision);
 assert.equal(plan.proposals.length,1);assert.equal(plan.proposals[0].poseId,'pose_test_new');
 assert.throws(()=>planAsanaResult(source([],[proposal,proposal]),poses,revision),/ismételt/);
 assert.throws(()=>planAsanaResult(source([],[{...proposal,illustration:{brief:'',url:'x'}}]),poses,revision),/Érvénytelen/);
});
test('U07b: admin endpoint is strictly authenticated, read-only and uses live revision, schema/quality',async()=>{
 const api=await read('src/app/api/admin/yasuragi/asanas/authoring/route.ts');
 assert.match(api,/requireAdmin\(\)/);assert.match(api,/requireAdmin\(request\)/);
 assert.match(api,/readPoseSnapshot\(\)/);assert.match(api,/PoseSchema.safeParse/);
 assert.match(api,/validatePoseQuality/);assert.match(api,/assessV2PoseProposal/);
 assert.match(api,/Content-Disposition/);assert.match(api,/z.toJSONSchema\(PoseSchema\)/);assert.match(api,/private, no-store/);
 assert.match(api,/MAX_BYTES = 500_000/);
 assert.doesNotMatch(api, /savePoses\(|writeCollection\(|savePracticeV2Draft\(|publishPractice\(/);
});
test('U07b: authoring UI is collapsed within catalogue and offers no import/apply button',async()=>{
 const ui=await read('src/features/yasuragi/components/YasuragiAsanaAuthoring.tsx');
 const parent=await read('src/features/yasuragi/components/YasuragiAsanaStudio.tsx');
 const style=await read('src/features/yasuragi/styles/YasuragiAsanaAuthoring.module.css');
 assert.match(parent,/<YasuragiAsanaAuthoring revision=\{revision\} onNavigate=\{selectPose\}/);
 assert.match(ui, /<details className=\{styles.authoring\}>/);
 assert.match(ui,/Változások előnézete/);assert.match(ui,/Régi és javasolt értékek/);
 assert.match(ui,/saved: false/);assert.doesNotMatch(ui, /"apply"|"publish"|"commit"/);
 assert.match(style,/max-width: 420px/);
});
