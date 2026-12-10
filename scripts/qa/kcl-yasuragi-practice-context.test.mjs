import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { asanaWorkspaceHref, equipmentWorkspaceHref, practiceWorkspaceHref, validPracticeReturn, retainAsanaSelection, practiceDependencyRows } from '../../src/features/yasuragi/lib/practice-workspace-context.ts';
import { YASURAGI_V2_UX_DEMO } from '../../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
import { inspectPracticeV2 } from '../../src/features/yasuragi/lib/practice-v2-validator.ts';
import { practiceCoverStartupFiles } from '../../src/lib/kclYasuragiAuthoringCore.ts';
import { startupHash, describeStartup } from '../../src/lib/kclStartupManifest.ts';
const id='1760000000000-00000000-0000-4000-8000-000000000001.json';
test('return URLs preserve the exact draft; arbitrary redirect and malformed pose IDs cannot enter navigation',()=>{
  assert.equal(validPracticeReturn(id),id);
  for(const x of ['//evil.example','../x',[id],`${id}&x=1`]) {assert.equal(validPracticeReturn(x),null);assert.equal(practiceWorkspaceHref(x),'/admin/yasuragi/practices/v2');}
  assert.equal(new URL(asanaWorkspaceHref('pose_cat',id,'families'),'https://fixture.invalid').searchParams.get('returnDraft'),id);
  assert.equal(new URL(asanaWorkspaceHref('../bad',id,'https://evil.example'),'https://fixture.invalid').searchParams.has('pose'),false);
  const equipment=new URL(equipmentWorkspaceHref('párna & x=1',id),'https://fixture.invalid');
  assert.equal(equipment.searchParams.get('equipment'),'párna & x=1');assert.equal(equipment.searchParams.get('x'),null);
  assert.equal(new URL(practiceWorkspaceHref(id),'https://fixture.invalid').searchParams.get('draft'),id);
});
test('explicit missing asana never silently selects first unrelated record',()=>{
  assert.equal(retainAsanaSelection('missing',['other'],'missing'),'missing');
  assert.equal(retainAsanaSelection('other',['other'],'missing'),'other');
  assert.equal(retainAsanaSelection('removed',['other'],'missing'),'removed');
  assert.equal(retainAsanaSelection('',['other'],''),'other');
  assert.equal(retainAsanaSelection('',[],''),'');
});
test('dependency display retains native route roles, exit, alternatives, featured poses and node equipment',()=>{
  const script=structuredClone(YASURAGI_V2_UX_DEMO);
  const report=inspectPracticeV2(script).report;assert.equal(report.ok,true);
  const hold=script.nodes.find(n=>n.type==='hold');hold.alternatives=['alternate_fixture'];hold.guidance.equipment=[{catalogKey:'párna',tip:'fixture'}];
  const seq=script.nodes.find(n=>n.type==='sequence');seq.timing.exit.steps=[{poseIds:['exit_fixture']}];
  script.catalogue.featuredPoseIds=['featured_fixture'];script.catalogue.equipmentKeys=['takaró'];
  const result=practiceDependencyRows(script,report);const map=new Map(result.poses.map(x=>[x.id,x.role]));
  for(const x of report.requiredPoseIds) assert.equal(map.get(x),'required');
  for(const x of report.optionalPoseIds) assert.equal(map.get(x),'alternative');
  assert.equal(map.get('alternate_fixture'),'future');assert.equal(map.get('exit_fixture'),'future');assert.equal(map.get('featured_fixture'),'featured');
  assert.deepEqual(new Set(result.equipment),new Set(['takaró','párna']));
});
test('cover package carries the exact immutable native practice and kit, no practice Result or publication',()=>{
  const script=structuredClone(YASURAGI_V2_UX_DEMO);const draft={draftId:id,createdAt:'2026-12-09T12:00:00Z',sha256:startupHash(JSON.stringify(script)),script};
  const kit={format:'yasuragi.authoring-kit.v2',catalogueRevision:'fixture',generatedAt:'2026-12-09T12:01:00Z',poses:[]};
  const {context,files}=practiceCoverStartupFiles(draft,kit);assert.equal(context.task,'practice-cover');assert.deepEqual(context.imageSlots,['practice-cover']);
  assert.deepEqual(JSON.parse(files.find(f=>f.path==='practice.json').bytes),script);assert.deepEqual(JSON.parse(files.find(f=>f.path==='authoring-kit.json').bytes),kit);
  assert.equal(JSON.parse(files.find(f=>f.path==='draft-identity.json').bytes).sha256,draft.sha256);
  for(const f of describeStartup(context,files).files) assert.equal(f.sha256,startupHash(files.find(x=>x.path===f.path).bytes));
  assert.throws(()=>practiceCoverStartupFiles({...draft,sha256:'0'.repeat(64)},kit));assert.throws(()=>practiceCoverStartupFiles(draft,{...kit,catalogueRevision:null}));
});
test('workshop links context, refuses stale inventory and cover GET remains protected and read-only',async()=>{
  const read=p=>readFile(new URL(`../../${p}`,import.meta.url),'utf8');
  const ui=await read('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx');assert.match(ui,/inventorySnapshot\.draftSha === opened\.sha256/);assert.match(ui,/YasuragiPracticeDependencies/);assert.match(ui,/coverDraft=/);
  const api=await read('src/app/api/admin/kcl/yasuragi/authoring/route.ts');const get=api.slice(0,api.indexOf('export async function POST'));assert.match(get,/await requireAdmin\(request\)/);assert.match(get,/kclLocalRoot\(\)/);assert.match(get,/readPracticeV2Draft\(coverDraft\)/);assert.doesNotMatch(get,/await createYasuragiPracticeTask|savePracticeV2Draft/);
  const editor=await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');assert.match(editor,/practiceWorkspaceHref\(savedId \|\| draftId\)/);assert.match(editor,/onPaste=/);assert.match(editor,/coverUploadLock\.current/);
  const asanas=await read('src/app/admin/yasuragi/asanas/page.tsx');assert.match(asanas,/validPracticeReturn\(params.returnDraft\)/);assert.match(asanas,/returnDraft=\{returnDraft\}/);
});
