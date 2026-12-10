import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yauzl from 'yauzl';
import { createAsanaStartup } from '../../src/features/yasuragi/lib/asana-authoring.ts';
import { asanaTaskFiles } from '../../src/lib/kclAsanaTaskCore.ts';
import { saveAsanaTask, readAsanaTask, listAsanaTasks, verifyAsanaTask } from '../../src/lib/kclAsanaTasks.ts';
import { buildStartupZip } from '../../src/lib/kclStartupZip.ts';
import { startupHash } from '../../src/lib/kclStartupManifest.ts';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';
import { getFamilyRegistryBackend } from '../../src/features/yasuragi/lib/pose-family-registry-store.ts';
import { getAsanaReviewRegistryBackend } from '../../src/features/yasuragi/lib/asana-review-registry-store.ts';
import { FamilyRegistryConflict } from '../../src/features/yasuragi/lib/pose-family-registry.ts';
const unzip = bytes=>new Promise((resolve,reject)=>yauzl.fromBuffer(bytes,{lazyEntries:true,strictFileNames:true},(error,zip)=>{
 if(error||!zip)return reject(error??new Error('No ZIP'));
 const entries=new Map();zip.on('error',reject);zip.on('end',()=>resolve(entries));zip.on('entry',entry=>zip.openReadStream(entry,(err,stream)=>{
 if(err||!stream){zip.close();return reject(err??new Error('No stream'));}const chunks=[];stream.on('data',c=>chunks.push(c));stream.on('error',reject);stream.on('end',()=>{entries.set(entry.fileName,Buffer.concat(chunks));zip.readEntry();});}));zip.readEntry();
}));
test('local asana task ZIP persists native snapshot; both private registries use workspace CAS and backups',async()=>{
 const root=await mkdtemp(join(tmpdir(),'kcl-asana-task-'));const keys=['KCL_LOCAL_MODE','KCL_WORKSPACE_DIR','KCL_SHIORI_REPO_READ','KCL_KAORI_REPO_READ','KCL_YASURAGI_REPO_READ','NODE_ENV','YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN'];const old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 try {
  process.env.KCL_LOCAL_MODE='1';process.env.KCL_WORKSPACE_DIR=root;process.env.NODE_ENV='test';process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN='fixture-must-not-be-used';for(const k of keys.filter(k=>k.endsWith('_REPO_READ')))delete process.env[k];
  const poses=JSON.parse(await readFile(new URL('../../data/yogi/poses.json',import.meta.url),'utf8')).slice(0,2);const revision='fixture';const startup={...createAsanaStartup(poses,revision,'2026-12-09T12:00:00Z'),poseSchema:{type:'object'}};
  const meta=await saveAsanaTask(root,'edit',poses[0].id,startup);const task=await readAsanaTask(root,meta.taskId);const {context,files}=asanaTaskFiles(task);const zip=await buildStartupZip(context,files);const entries=await unzip(zip.bytes);const manifest=JSON.parse(entries.get('manifest.json'));
  for(const entry of manifest.files){assert.equal(entries.get(entry.path).length,entry.bytes);assert.equal(startupHash(entries.get(entry.path)),entry.sha256);}
  assert.deepEqual(JSON.parse(entries.get('startup.json')),JSON.parse(JSON.stringify(startup)));assert.equal((await listAsanaTasks(root)).total,1);
  await verifyAsanaTask(meta.taskId,startup.resultTemplate,revision);await assert.rejects(()=>verifyAsanaTask(meta.taskId,startup.resultTemplate,'stale'));await assert.rejects(()=>verifyAsanaTask('../bad',startup.resultTemplate,revision));
  for(const [get,key] of [[getFamilyRegistryBackend,'yasuragi/pose-family-registry/current-v1.json'],[getAsanaReviewRegistryBackend,'yasuragi/asana-review-registry/current-v1.json']]){
   const b=get();assert.equal(b.kind,'local');assert.equal(await b.read(),null);const v1=await b.compareAndSwap('{"fixture":1}',null);await assert.rejects(()=>b.compareAndSwap('{}',null),FamilyRegistryConflict);const v2=await b.compareAndSwap('{"fixture":2}',v1);assert.notEqual(v1,v2);assert.deepEqual(await get().read(),{raw:'{"fixture":2}',version:v2});assert.equal((await fileWorkspace(root).readBackup(key,v1)).toString(),'{"fixture":1}');await assert.rejects(()=>b.compareAndSwap('{}',v1),FamilyRegistryConflict);
  }
 } finally {for(const k of keys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}await rm(root,{recursive:true,force:true});}
});
