import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startupHash, startupJson } from '../../src/lib/kclStartupManifest.ts';
import { checkPracticeTaskScope } from '../../src/lib/kclYasuragiAuthoringCore.ts';
import { createSavedV2AuthoringProject, parseSavedV2AuthoringProject, v2AuthoringProjectDigest } from '../../src/features/yasuragi/lib/practice-v2-authoring-project.ts';
import { YASURAGI_V2_UX_DEMO } from '../../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
const taskId='1760000000000-00000000-0000-4000-8000-000000000001';
const draftId=`${taskId}.json`;
const later='1760000000001-00000000-0000-4000-8000-000000000002.json';
const practice=structuredClone(YASURAGI_V2_UX_DEMO);
const pid=practice.practiceId;
function task(revision=false) {
 const baseline=revision?practice:null;
 const meta={taskId,createdAt:'2026-12-09T12:00:00Z',kind:revision?'revision':'new',draftId:revision?draftId:null,practiceId:revision?pid:null,baselineSha:baseline?startupHash(JSON.stringify(baseline)):null,relatedPoseIds:[],title:'Fixture',catalogueRevision:'fixture',limitations:[]};
 const value={meta,kit:{format:'yasuragi.authoring-kit.v2'},practiceIndex:{drafts:[],publicIndex:[{practiceId:'published-v1'}]},baseline};
 return {...value,baseSha:startupHash(startupJson(value))};
}
const old={draftId,sha256:startupHash(JSON.stringify(practice)),practiceId:pid};
test('new task rejects exported public IDs, current private IDs and forged baseline',()=>{
 const t=task();assert.equal(checkPracticeTaskScope(t,'new-id',undefined,[]),null);
 assert.match(checkPracticeTaskScope(t,'published-v1',undefined,[]),/azonosító/);
 assert.match(checkPracticeTaskScope(t,pid,undefined,[old]),/azonosító/);
 assert.match(checkPracticeTaskScope(t,'new-id',draftId,[]),/alapverzió/);
});
test('revision task accepts exact latest identity, unrelated draft does not invalidate, wrong ID or changed latest fails',()=>{
 const t=task(true);assert.equal(checkPracticeTaskScope(t,pid,draftId,[old,{...old,draftId:later,practiceId:'unrelated'}]),null);
 assert.match(checkPracticeTaskScope(t,'other',draftId,[old]),/másik/);
 assert.match(checkPracticeTaskScope(t,pid,later,[old]),/alapverzió/);
 assert.match(checkPracticeTaskScope(t,pid,draftId,[old,{...old,draftId:later}]),/aktuális/);
 assert.match(checkPracticeTaskScope(t,pid,draftId,[{...old,sha256:'f'.repeat(64)}]),/aktuális/);
 t.meta.title='tampered';assert.throws(()=>checkPracticeTaskScope(t,pid,draftId,[old]),/snapshot mismatch/);
});
test('saved native project binding is optional, hashed and tamper-evident',()=>{
 const t=task(true),binding={taskId,baseSha:t.baseSha};
 const source={format:'yasuragi.authoring.v2',status:'draft',projectId:'bound-fixture',practice,poseProposals:[{poseId:'new_pose',record:{id:'new_pose',slug:'new-pose'},illustration:{brief:'Eredeti részletes illusztrációs brief.'}}]};
 const baseline={draftId,sha256:old.sha256};const date='2026-12-09T12:00:00Z';
 const legacy=createSavedV2AuthoringProject(source,baseline,date);
 const bound=createSavedV2AuthoringProject(source,baseline,date,binding);
 assert.equal(legacy.sha256,v2AuthoringProjectDigest(source,baseline));assert.notEqual(bound.sha256,legacy.sha256);
 assert.deepEqual(parseSavedV2AuthoringProject(JSON.stringify(bound),source.projectId),bound);
 assert.deepEqual(parseSavedV2AuthoringProject(JSON.stringify(legacy),source.projectId),legacy);
 assert.throws(()=>parseSavedV2AuthoringProject(JSON.stringify({...bound,taskBinding:{...binding,baseSha:'f'.repeat(64)}}),source.projectId));
 assert.throws(()=>parseSavedV2AuthoringProject(JSON.stringify({...bound,taskBinding:undefined}),source.projectId));
 assert.throws(()=>createSavedV2AuthoringProject(source,baseline,date,{taskId:'../bad',baseSha:t.baseSha}));
});
test('bound preflight, direct write, project archive and native commit all check the server task; UI restores project context',async()=>{
 const read=p=>readFile(new URL(`../../${p}`,import.meta.url),'utf8');
 const base='src/app/api/admin/yasuragi/practices/v2/';
 const [pre,direct,archive,commit,ui,store]=await Promise.all([read(base+'authoring-preflight/route.ts'),read(base+'route.ts'),read(base+'authoring-projects/route.ts'),read(base+'authoring-commit/route.ts'),read('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx'),read('src/features/yasuragi/lib/practice-v2-authoring-project-store.ts')]);
 for(const source of [pre,direct,archive,commit]){assert.match(source,/await requireAdmin\(request\)/);assert.match(source,/await verifyYasuragiPracticeTask\(/);}
 assert.ok(direct.indexOf('await verifyYasuragiPracticeTask(')<direct.indexOf('await savePracticeV2Draft(script)'));
 assert.ok(archive.lastIndexOf('await verifyYasuragiPracticeTask(')<archive.indexOf('await saveV2AuthoringProject('));
 assert.ok(commit.lastIndexOf('await verifyYasuragiPracticeTask(')<commit.indexOf('await savePracticeV2Draft(script)'));
 assert.match(archive,/readYasuragiTaskBinding\(project.taskBinding\)/);
 assert.match(ui,/setStartupTask\(result.task \?\? null\)/);assert.equal((ui.match(/taskId: startupTask.taskId/g)||[]).length,3);
 assert.match(store,/root \? null : token\(\)/);assert.match(store,/fileWorkspace\(root\).create/);
});
