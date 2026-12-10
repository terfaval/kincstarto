import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yauzl from 'yauzl';
import { initializeKclShiori, readKclShiori, writeKclShiori } from '../../src/lib/kclShioriStore.ts';
import { publicShioriJson, publicShioriHasPersonalFields } from '../../src/lib/shioriPrivateState.ts';
import { createShioriAuthoringTask, listShioriAuthoringTasks, readShioriAuthoringTask, shioriStartupFiles } from '../../src/lib/kclShioriAuthoring.ts';
import { buildStartupZip } from '../../src/lib/kclStartupZip.ts';
import { startupHash } from '../../src/lib/kclStartupManifest.ts';
import { assertShioriTaskResult } from '../../src/lib/kclShioriAuthoringCore.ts';
import { planUnified } from '../../src/lib/shioriUnified.ts';

function unzip(bytes) {
  return new Promise((resolve,reject)=>yauzl.fromBuffer(bytes,{lazyEntries:true,strictFileNames:true},(error,zip)=>{
    if(error || !zip) return reject(error ?? new Error('No ZIP'));
    const entries=new Map();
    zip.on('error',reject);zip.on('end',()=>resolve(entries));
    zip.on('entry',entry=>zip.openReadStream(entry,(err,stream)=>{
      if(err || !stream) { zip.close(); return reject(err ?? new Error('No stream')); }
      const chunks=[];stream.on('data',chunk=>chunks.push(chunk));stream.on('error',reject);
      stream.on('end',()=>{entries.set(entry.fileName,Buffer.concat(chunks));zip.readEntry();});
    }));zip.readEntry();
  }));
}

test('local task persists native snapshot, ZIP hashes match, and native Result preserves CAS and privacy',async()=>{
  const root=await mkdtemp(join(tmpdir(),'kcl-authoring-'));
  try {
    const raw=JSON.parse(await readFile(new URL('../../data/spirit/library.json',import.meta.url),'utf8'));
    const initial=await initializeKclShiori(root,JSON.parse(publicShioriJson(raw)),'fixture');
    const ids=initial.library.books.slice(0,2).map(b=>b.id);
    await assert.rejects(()=>createShioriAuthoringTask(root,'edit_books',ids,'b'.repeat(64)),/conflict/i);
    const context=await createShioriAuthoringTask(root,'edit_books',ids,initial.sha256);
    assert.equal((await readKclShiori(root)).workspaceSha,initial.workspaceSha);
    assert.equal((await listShioriAuthoringTasks(root)).tasks[0].taskId,context.taskId);
    const task=await readShioriAuthoringTask(root,context.taskId);
    const zip=await buildStartupZip(task.context,shioriStartupFiles(task));
    const files=await unzip(zip.bytes);
    assert.deepEqual([...files.keys()].sort(),['TASK.md','manifest.json','result-example.json','startup.json']);
    const manifest=JSON.parse(files.get('manifest.json').toString('utf8'));
    for(const entry of manifest.files) { assert.equal(files.get(entry.path).length,entry.bytes); assert.equal(startupHash(files.get(entry.path)),entry.sha256); }
    const kit=JSON.parse(files.get('startup.json').toString('utf8'));
    assert.equal(kit.baseSha,initial.sha256);assert.equal(kit.library.books.length,initial.library.books.length);
    assert.equal(publicShioriHasPersonalFields(kit.library),false);
    const result={format:'shiori.result.v1',baseSha:kit.baseSha,changes:{books:[{id:ids[0],summary_short:'Fixture: javított könyvismertető.'}]}};
    assertShioriTaskResult(task.context,result,initial.library.books.map(b=>b.id));
    const plan=planUnified(initial.library,result,initial.sha256);
    await writeKclShiori(root,initial,plan.candidate);
    const after=await readKclShiori(root);
    assert.equal(after.library.books[0].summary_short,'Fixture: javított könyvismertető.');
    assert.deepEqual(after.library.books[1],initial.library.books[1]);
    assert.equal(after.source,'fixture');
    assert.throws(()=>planUnified(after.library,result,after.sha256),/elavult/i);
    assert.equal((await readShioriAuthoringTask(root,context.taskId)).native.baseSha,initial.sha256);
    await assert.rejects(()=>readShioriAuthoringTask(root,'../secret'));
  } finally { await rm(root,{recursive:true,force:true}); }
});
