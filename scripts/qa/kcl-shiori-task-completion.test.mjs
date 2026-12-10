import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeKclShiori, readKclShiori, writeKclShiori } from '../../src/lib/kclShioriStore.ts';
import { publicShioriJson } from '../../src/lib/shioriPrivateState.ts';
import { createShioriAuthoringTask, listShioriAuthoringTasks, readShioriAuthoringTask, shioriStartupFiles } from '../../src/lib/kclShioriAuthoring.ts';
import { planUnified } from '../../src/lib/shioriUnified.ts';
import { startupHash, startupJson } from '../../src/lib/kclStartupManifest.ts';

test('task receipt shares catalogue CAS; stale write cannot close another task, receipt survives later edits',async()=>{
  const root=await mkdtemp(join(tmpdir(),'kcl-task-complete-'));
  try {
    const raw=JSON.parse(await readFile(new URL('../../data/spirit/library.json',import.meta.url),'utf8'));
    const initial=await initializeKclShiori(root,JSON.parse(publicShioriJson(raw)),'fixture');
    const id=initial.library.books[0].id;
    const a=await createShioriAuthoringTask(root,'edit_books',[id],initial.sha256);
    const b=await createShioriAuthoringTask(root,'edit_books',[id],initial.sha256);
    const result={format:'shiori.result.v1',baseSha:initial.sha256,changes:{books:[{id,summary_short:'Fixture: elfogadott ismertető.'}]}};
    const plan=planUnified(initial.library,result,initial.sha256);
    const completion={taskId:a.taskId,baseSha:initial.sha256,resultSha:startupHash(startupJson(result)),previewSha:'a'.repeat(64),selectedCount:1,totalCount:2};
    assert.deepEqual((await readKclShiori(root)).taskReceipts,[]);
    await assert.rejects(()=>writeKclShiori(root,initial,initial.library,completion),/Invalid or completed/);
    assert.deepEqual((await readKclShiori(root)).taskReceipts,[]);
    await writeKclShiori(root,initial,plan.candidate,completion);
    await assert.rejects(()=>writeKclShiori(root,initial,plan.candidate,{...completion,taskId:b.taskId}),/conflict/i);
    const after=await readKclShiori(root);
    assert.equal(after.taskReceipts.length,1);
    assert.equal(after.taskReceipts[0].acceptedSha,after.sha256);
    assert.equal(after.taskReceipts[0].totalCount,2);
    assert.equal(after.library.books[0].summary_short,'Fixture: elfogadott ismertető.');
    assert.equal(JSON.parse(after.raw).taskReceipts,undefined);
    const listing=await listShioriAuthoringTasks(root);
    assert.equal(listing.tasks.find(t=>t.taskId===a.taskId).receipt.acceptedSha,after.sha256);
    assert.equal(listing.tasks.find(t=>t.taskId===b.taskId).receipt,undefined);
    const task=await readShioriAuthoringTask(root,a.taskId);
    assert.equal(task.native.baseSha,initial.sha256);
    assert.equal(JSON.parse(shioriStartupFiles(task).find(f=>f.path==='startup.json').bytes).taskReceipts,undefined);
    const later=planUnified(after.library,{format:'shiori.result.v1',baseSha:after.sha256,changes:{books:[{id,summary_short:'Fixture: újabb változat.'}]}},after.sha256);
    await assert.rejects(()=>writeKclShiori(root,after,later.candidate,{...completion,baseSha:after.sha256}),/Invalid or completed/);
    await writeKclShiori(root,after,later.candidate);
    assert.deepEqual((await readKclShiori(root)).taskReceipts,after.taskReceipts);
  } finally { await rm(root,{recursive:true,force:true}); }
});
