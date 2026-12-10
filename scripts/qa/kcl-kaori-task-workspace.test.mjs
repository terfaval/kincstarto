import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yauzl from 'yauzl';
import { initializeKaori, readKaori, writeKaori, KaoriStoreConflict } from '../../src/features/kaori/lib/store.ts';
import { Catalog } from '../../src/features/kaori/lib/schema.ts';
import { plan, previewToken, matchesPreviewToken } from '../../src/features/kaori/lib/unified.ts';
import { makeKaoriQAFixture } from '../../src/features/kaori/lib/qaFixture.ts';
import { saveKaoriTask, readKaoriTask, listKaoriTasks, verifyKaoriTask } from '../../src/lib/kclKaoriTasks.ts';
import { kaoriTaskFiles } from '../../src/lib/kclKaoriTaskCore.ts';
import { buildStartupZip } from '../../src/lib/kclStartupZip.ts';
import { startupHash } from '../../src/lib/kclStartupManifest.ts';
function unzip(buffer){return new Promise((resolve,reject)=>yauzl.fromBuffer(buffer,{lazyEntries:true},(error,zip)=>{if(error)return reject(error);const entries=new Map();zip.on('error',reject);zip.on('end',()=>resolve(entries));zip.on('entry',entry=>zip.openReadStream(entry,(err,stream)=>{if(err)return reject(err);const chunks=[];stream.on('data',x=>chunks.push(x));stream.on('error',reject);stream.on('end',()=>{entries.set(entry.fileName,Buffer.concat(chunks));zip.readEntry();});}));zip.readEntry();}));}
const result=(sha,id)=>({format:'kaori.result.v1',baseSha:sha,publicationIntent:'save_draft',editorialNotes:[],changes:{ingredients:[],methods:[],teas:[{op:'patch',id,expectedRevision:1,set:{cardLine:'Új tesztleírás'}}],preparationProfiles:[]}});
function nativeGroups(){const fixture=makeKaoriQAFixture(2);const meta={revision:1,editorialStatus:'draft',sourceRefs:[],requiresExpertReview:false};return {ingredients:fixture.ingredients.map(({gramsPerLevelTeaspoon,...r})=>({...r,...meta,identityVerified:false})),methods:fixture.methods.map(r=>({...r,...meta,riskClass:'standard'})),teas:fixture.teas.map(({visual,...r})=>({...r,...meta})),preparationProfiles:fixture.preparationProfiles.map(r=>({...r,...meta}))};}
test('native Kaori scoped ZIP and Result use same external snapshot, task-bound HMAC and CAS; no publication',async()=>{
 const root=await mkdtemp(join(tmpdir(),'kcl-kaori-task-'));const env={...process.env};try{
  process.env.KCL_LOCAL_MODE='1';process.env.KCL_WORKSPACE_DIR=root;delete process.env.KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN;delete process.env.KCL_KAORI_REPO_READ;delete process.env.KCL_SHIORI_REPO_READ;delete process.env.KCL_YASURAGI_REPO_READ;
  const initial=await initializeKaori();const catalog=Catalog.parse({...initial.catalog,editorial:nativeGroups()});await writeKaori(initial,catalog,{fixture:1});const live=await readKaori();
  await assert.rejects(()=>saveKaoriTask(root,'tea','tea_qa_01',initial.sha),/megváltozott/);
  const meta=await saveKaoriTask(root,'tea','tea_qa_01',live.sha);const other=await saveKaoriTask(root,'tea','tea_qa_01',live.sha);
  const t=await readKaoriTask(root,meta.taskId);assert.equal((await listKaoriTasks(root)).total,2);assert.equal(t.kit.releases.length,0);assert.equal(t.kit.baseSha,live.sha);
  const {context,files}=kaoriTaskFiles(t);const zip=await buildStartupZip(context,files);const entries=await unzip(zip.bytes);for(const file of zip.manifest.files)assert.equal(startupHash(entries.get(file.path)),file.sha256);assert.equal(JSON.parse(entries.get('startup.json')).catalog.teas.length,2);
  const src=result(live.sha,'tea_qa_01');const candidate=plan(live.catalog,src,live.sha);const binding=await verifyKaoriTask(meta.taskId,src,candidate.candidate.editorial,live.sha);const second=await verifyKaoriTask(other.taskId,src,candidate.candidate.editorial,live.sha);const token=previewToken(live.sha,live.etag,candidate.candidate,'fixture-secret',binding);assert.equal(matchesPreviewToken(token,previewToken(live.sha,live.etag,candidate.candidate,'fixture-secret',second)),false);assert.equal(matchesPreviewToken(token,previewToken(live.sha,live.etag,candidate.candidate,'fixture-secret')),false);
  const wrong=result(live.sha,'tea_qa_02');const otherPlan=plan(live.catalog,wrong,live.sha);await assert.rejects(()=>verifyKaoriTask(meta.taskId,wrong,otherPlan.candidate.editorial,live.sha),/hatókör/);
  await writeKaori(live,candidate.candidate,candidate.summary.changes);const after=await readKaori();assert.equal(after.catalog.editorial.teas[0].cardLine,'Új tesztleírás');assert.deepEqual(after.catalog.editorial.teas[1],live.catalog.editorial.teas[1]);assert.deepEqual(after.catalog.published,live.catalog.published);assert.equal((await readKaoriTask(root,meta.taskId)).sha,binding);await assert.rejects(()=>verifyKaoriTask(meta.taskId,src,candidate.candidate.editorial,after.sha),/elavult/);await assert.rejects(()=>writeKaori(live,candidate.candidate,{}),KaoriStoreConflict);
 }finally{for(const k of Object.keys(process.env))if(!(k in env))delete process.env[k];Object.assign(process.env,env);await rm(root,{recursive:true,force:true});}
});
