import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import yauzl from 'yauzl';
import { saveKclPoseImageAsset, readKclPoseImageAsset } from '../../src/lib/kclYasuragiImages.ts';
import { readEquipmentCatalogue, saveEquipmentCatalogue, readEquipmentPolicy } from '../../src/lib/kclEquipmentStore.ts';
import { equipmentRecord, equipmentStartup, withEquipmentImage } from '../../src/lib/kclEquipmentCore.ts';
import { buildStartupZip } from '../../src/lib/kclStartupZip.ts';
import { startupHash } from '../../src/lib/kclStartupManifest.ts';
const unzip=bytes=>new Promise((resolve,reject)=>yauzl.fromBuffer(bytes,{lazyEntries:true,strictFileNames:true},(error,zip)=>{if(error||!zip)return reject(error??new Error('No ZIP'));const entries=new Map();zip.on('error',reject);zip.on('end',()=>resolve(entries));zip.on('entry',entry=>zip.openReadStream(entry,(err,stream)=>{if(err||!stream){zip.close();return reject(err??new Error('No stream'));}const chunks=[];stream.on('data',c=>chunks.push(c));stream.on('error',reject);stream.on('end',()=>{entries.set(entry.fileName,Buffer.concat(chunks));zip.readEntry();});}));zip.readEntry();}));
test('real bounded image and ZIP remain private; equipment refs survive reload but do not enter authoring payload',async()=>{
 const root=await mkdtemp(join(tmpdir(),'kcl-equipment-img-'));const keys=['KCL_LOCAL_MODE','KCL_WORKSPACE_DIR','NODE_ENV','KCL_SHIORI_REPO_READ','KCL_YASURAGI_REPO_READ','KCL_KAORI_REPO_READ'];const old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 try {for(const k of keys.filter(k=>k.endsWith('_REPO_READ')))delete process.env[k];process.env.KCL_LOCAL_MODE='1';process.env.KCL_WORKSPACE_DIR=root;process.env.NODE_ENV='test';const s=await readEquipmentCatalogue();const png=await sharp({create:{width:64,height:64,channels:4,background:{r:1,g:3,b:5,alpha:0.5}}}).png().toBuffer();await assert.rejects(()=>saveKclPoseImageAsset(Buffer.from('not image'),'png'));const asset=await saveKclPoseImageAsset(png,'png');const a=await saveEquipmentCatalogue(root,s,withEquipmentImage(s,'takaró',s.revision,asset.url));assert.equal(equipmentRecord((await readEquipmentCatalogue()).catalogue,'takaró').imageRef,asset.url);assert.deepEqual(await readKclPoseImageAsset(asset.sha,'png'),png);assert.ok(!JSON.stringify(await readEquipmentPolicy()).includes(asset.url));const {context,files}=equipmentStartup(a,'takaró','2026-12-10T00:00:00Z');const zip=await buildStartupZip(context,files);const entries=await unzip(zip.bytes);for(const entry of JSON.parse(entries.get('manifest.json')).files){assert.equal(entries.get(entry.path).length,entry.bytes);assert.equal(startupHash(entries.get(entry.path)),entry.sha256);}assert.ok(!entries.get('startup.json').toString().includes(asset.url)); }finally{for(const k of keys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}await rm(root,{recursive:true,force:true});}
});
