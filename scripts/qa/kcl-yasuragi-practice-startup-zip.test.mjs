import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yauzl from 'yauzl';
import { buildStartupZip } from '../../src/lib/kclStartupZip.ts';
import { startupHash } from '../../src/lib/kclStartupManifest.ts';
import { practiceStartupFiles, practiceCoverStartupFiles } from '../../src/lib/kclYasuragiAuthoringCore.ts';
import { createYasuragiPracticeTask, readYasuragiPracticeTask, listYasuragiPracticeTasks } from '../../src/lib/kclYasuragiAuthoring.ts';
import { buildV2AuthoringKit } from '../../src/features/yasuragi/lib/practice-v2-authoring-kit.ts';
import { savePracticeV2Draft } from '../../src/features/yasuragi/lib/practice-v2-draft-store.ts';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';
const unzip = bytes => new Promise((resolve,reject)=>yauzl.fromBuffer(bytes,{lazyEntries:true,strictFileNames:true},(error,zip)=>{
  if(error || !zip) return reject(error ?? new Error('No ZIP'));
  const entries=new Map(); zip.on('error',reject);zip.on('end',()=>resolve(entries));
  zip.on('entry',entry=>zip.openReadStream(entry,(err,stream)=>{
    if(err || !stream) { zip.close(); return reject(err ?? new Error('No stream')); }
    const chunks=[];stream.on('data',chunk=>chunks.push(chunk));stream.on('error',reject);
    stream.on('end',()=>{entries.set(entry.fileName,Buffer.concat(chunks));zip.readEntry();});
  }));zip.readEntry();
}));
test('saved local practice Startup persists exact native baseline, draft index and ZIP hashes without publication',async()=>{
  const root=await mkdtemp(join(tmpdir(),'kcl-practice-startup-'));
  const keys=['KCL_LOCAL_MODE','KCL_WORKSPACE_DIR','KCL_SHIORI_REPO_READ','KCL_KAORI_REPO_READ','KCL_YASURAGI_REPO_READ','NODE_ENV'];
  const old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  try {
    process.env.KCL_LOCAL_MODE='1';process.env.KCL_WORKSPACE_DIR=root;process.env.NODE_ENV='test';
    for (const key of keys.filter(k=>k.endsWith('_REPO_READ'))) delete process.env[key];
    const poses=JSON.parse(await readFile(new URL('../../data/yogi/poses.json',import.meta.url),'utf8'));
    const kit={...buildV2AuthoringKit(poses,[], '2026-12-09T12:00:00Z'),catalogueRevision:'fixture'};
    const draft=await savePracticeV2Draft(kit.examplePractice);
    const readKit=async()=>kit, unavailable=async()=>{throw new Error('fixture unavailable')};
    const fresh=await createYasuragiPracticeTask(root,'new',null,readKit,[unavailable,unavailable]);
    const revised=await createYasuragiPracticeTask(root,'revision',draft.draftId,readKit,[unavailable,unavailable]);
    const task=await readYasuragiPracticeTask(root,revised.taskId);
    const {context,files}=practiceStartupFiles(task);
    const zip=await buildStartupZip(context,files);const entries=await unzip(zip.bytes);
    const manifest=JSON.parse(entries.get('manifest.json'));
    for (const file of manifest.files) { assert.equal(entries.get(file.path).length,file.bytes);assert.equal(startupHash(entries.get(file.path)),file.sha256); }
    assert.deepEqual(JSON.parse(entries.get('practice.json')),draft.script);
    assert.deepEqual(JSON.parse(entries.get('authoring-kit.json')),kit);
    const cover=practiceCoverStartupFiles(draft,kit);
    const coverZip=await buildStartupZip(cover.context,cover.files);
    const coverEntries=await unzip(coverZip.bytes);
    const coverManifest=JSON.parse(coverEntries.get('manifest.json'));
    assert.equal(coverManifest.task,'practice-cover');
    assert.deepEqual(coverManifest.imageSlots,['practice-cover']);
    for (const file of coverManifest.files) { assert.equal(coverEntries.get(file.path).length,file.bytes); assert.equal(startupHash(coverEntries.get(file.path)),file.sha256); }
    assert.deepEqual(JSON.parse(coverEntries.get('practice.json')),draft.script);
    assert.deepEqual(JSON.parse(coverEntries.get('authoring-kit.json')),kit);
    assert.equal(JSON.parse(coverEntries.get('draft-identity.json')).draftId,draft.draftId);
    assert.equal(JSON.parse(entries.get('practice-index.json')).drafts[0].draftId,draft.draftId);
    assert.equal((await listYasuragiPracticeTasks(root)).total,2);
    assert.equal((await readYasuragiPracticeTask(root,fresh.taskId)).baseline,null);
    assert.equal((await fileWorkspace(root).list('yasuragi/accepted-practices')).length,0);
    await assert.rejects(()=>readYasuragiPracticeTask(root,'../secret'));
  } finally {for(const k of keys) {if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];} await rm(root,{recursive:true,force:true});}
});
