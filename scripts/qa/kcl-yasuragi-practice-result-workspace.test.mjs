import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createYasuragiPracticeTask, verifyYasuragiPracticeTask, readYasuragiTaskBinding, PracticeTaskConflict } from '../../src/lib/kclYasuragiAuthoring.ts';
import { buildV2AuthoringKit } from '../../src/features/yasuragi/lib/practice-v2-authoring-kit.ts';
import { savePracticeV2Draft } from '../../src/features/yasuragi/lib/practice-v2-draft-store.ts';
import { saveV2AuthoringProject, readV2AuthoringProject, listV2AuthoringProjects, V2ProjectCollision } from '../../src/features/yasuragi/lib/practice-v2-authoring-project-store.ts';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';

test('local project uses the external workspace, binds exact Startup, blocks stale and cross-practice results; native project remains append-only', async () => {
  const root=await mkdtemp(join(tmpdir(),'kcl-practice-result-'));
  const keys=['KCL_LOCAL_MODE','KCL_WORKSPACE_DIR','KCL_SHIORI_REPO_READ','KCL_KAORI_REPO_READ','KCL_YASURAGI_REPO_READ','NODE_ENV','YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN'];
  const old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  try {
    process.env.KCL_LOCAL_MODE='1';process.env.KCL_WORKSPACE_DIR=root;process.env.NODE_ENV='test';
    // Any accidental legacy token path must fail, not silently use the repo or Blob.
    process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN='fixture-invalid-never-use';
    for (const key of keys.filter(k=>k.endsWith('_REPO_READ'))) delete process.env[key];
    const poses=JSON.parse(await readFile(new URL('../../data/yogi/poses.json',import.meta.url),'utf8'));
    const kit={...buildV2AuthoringKit(poses,[], '2026-12-09T12:00:00Z'),catalogueRevision:'fixture'};
    const draft=await savePracticeV2Draft(kit.examplePractice);
    const unavailable=async()=>{throw new Error('fixture unavailable')};
    const task=await createYasuragiPracticeTask(root,'revision',draft.draftId,async()=>kit,[unavailable,unavailable]);
    const fresh=await createYasuragiPracticeTask(root,'new',null,async()=>kit,[unavailable,unavailable]);
    const pid=draft.script.practiceId;
    const binding=await verifyYasuragiPracticeTask(task.taskId,pid,draft.draftId);
    assert.deepEqual(await readYasuragiTaskBinding(binding),task);
    await assert.rejects(()=>verifyYasuragiPracticeTask(task.taskId,'other',draft.draftId),PracticeTaskConflict);
    await assert.rejects(()=>verifyYasuragiPracticeTask(fresh.taskId,pid,undefined),PracticeTaskConflict);
    await assert.rejects(()=>verifyYasuragiPracticeTask(task.taskId,pid,draft.draftId,{...binding,baseSha:'f'.repeat(64)}),PracticeTaskConflict);
    // Store-level fixture: native API separately validates full pose schema and quality.
    const source={format:'yasuragi.authoring.v2',status:'draft',projectId:'bound-fixture',practice:draft.script,poseProposals:[{poseId:'new_pose',record:{id:'new_pose',slug:'new-pose'},illustration:{brief:'Eredeti részletes illusztrációs brief.'}}]};
    const baseline={draftId:draft.draftId,sha256:draft.sha256};
    const saved=await saveV2AuthoringProject(source,baseline,binding);
    assert.equal(saved.created,true);
    assert.deepEqual((await readV2AuthoringProject(source.projectId)).taskBinding,binding);
    assert.equal((await saveV2AuthoringProject(source,baseline,binding)).created,false);
    await assert.rejects(()=>saveV2AuthoringProject(source,baseline),V2ProjectCollision);
    assert.equal((await listV2AuthoringProjects()).items[0].projectId,source.projectId);
    assert.equal((await fileWorkspace(root).list('yasuragi/v2-authoring-projects')).length,1);
    assert.equal((await fileWorkspace(root).list('yasuragi/practice-v2-drafts')).length,1);
    // A later immutable draft invalidates the revision task, but never edits the saved project.
    await new Promise(resolve=>setTimeout(resolve,5));
    await savePracticeV2Draft(draft.script);
    await assert.rejects(()=>verifyYasuragiPracticeTask(task.taskId,pid,draft.draftId,binding),PracticeTaskConflict);
    assert.equal((await readV2AuthoringProject(source.projectId)).sha256,saved.item.sha256);
    assert.equal((await fileWorkspace(root).list('yasuragi/accepted-practices')).length,0);
  } finally {for(const k of keys) {if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];} await rm(root,{recursive:true,force:true});}
});
