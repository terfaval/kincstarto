import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readEquipmentCatalogue, saveEquipmentCatalogue } from '../../src/lib/kclEquipmentStore.ts';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';
import { equipmentRecord, equipmentEditorial, equipmentResult, planEquipmentResult } from '../../src/lib/kclEquipmentCore.ts';
const key='yasuragi/equipment/catalogue.v1.json';
function edit(s,label){const r=equipmentRecord(s.catalogue,'takaró');return planEquipmentResult(s,r.key,equipmentResult(s,r.key,{...equipmentEditorial(r),label})).catalogue;}
test('read-only seed, explicit first save, stable native keys, restart, backup and CAS rejection',async()=>{
 const root=await mkdtemp(join(tmpdir(),'kcl-equipment-'));
 try { const s=await readEquipmentCatalogue(root);assert.equal(s.persisted,false);assert.deepEqual(await readdir(root),[]);const a=await saveEquipmentCatalogue(root,s,edit(s,'Takaró 1'));assert.equal(a.persisted,true);await assert.rejects(()=>saveEquipmentCatalogue(root,s,edit(s,'Stale')));const b=await readEquipmentCatalogue(root);assert.deepEqual(b,a);const c=await saveEquipmentCatalogue(root,b,edit(b,'Takaró 2'));assert.equal(equipmentRecord(c.catalogue,'takaró').label,'Takaró 2');assert.equal(equipmentRecord(JSON.parse((await fileWorkspace(root).readBackup(key,b.revision)).toString()),'takaró').label,'Takaró 1');await assert.rejects(()=>saveEquipmentCatalogue(root,b,edit(b,'Old')));await writeFile(join(root,key),'broken');await assert.rejects(()=>readEquipmentCatalogue(root)); } finally {await rm(root,{recursive:true,force:true});}
});
test('two concurrent first writers cannot both create the same catalogue',async()=>{
 const root=await mkdtemp(join(tmpdir(),'kcl-equipment-race-'));
 try {const s=await readEquipmentCatalogue(root);const outcomes=await Promise.allSettled([saveEquipmentCatalogue(root,s,edit(s,'A')),saveEquipmentCatalogue(root,s,edit(s,'B'))]);assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);assert.equal(outcomes.filter(x=>x.status==='rejected').length,1);assert.ok(['A','B'].includes(equipmentRecord((await readEquipmentCatalogue(root)).catalogue,'takaró').label));}finally{await rm(root,{recursive:true,force:true});}
});
