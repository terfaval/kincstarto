import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { kclYasuragiRegistry } from '../../src/lib/kclYasuragiRegistry.ts';
import { FamilyRegistryConflict, readFamilyRegistry, saveFamilyRegistry, familyCatalogueFingerprint } from '../../src/features/yasuragi/lib/pose-family-registry.ts';
import { parsePoseFamilyPilot } from '../../src/features/yasuragi/lib/pose-families.ts';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';
test('canonical family registry persists native records through external CAS; old revision and oversize are blocked',async()=>{
 const root=await mkdtemp(join(tmpdir(),'kcl-family-registry-'));
 try {
  const key='yasuragi/pose-family-registry/current-v1.json';const b=kclYasuragiRegistry(root,key,1_000_000);
  const seed=parsePoseFamilyPilot(JSON.parse(await readFile(new URL('../../data/yogi/pose-families.pilot.v1.json',import.meta.url),'utf8')));
  const ids=[...new Set([...seed.families.flatMap(f=>f.members.map(m=>m.poseId)),...seed.relations.flatMap(r=>[r.fromPoseId,r.toPoseId])])];
  const catalogue={revision:'fixture',rows:ids.map(poseId=>({poseId,nameHu:poseId,status:'active',contentStatus:'published',validated:false,imageReady:true}))};
  const readCatalogue=async()=>catalogue;
  const initial=await readFamilyRegistry(b,seed);assert.equal(initial.savedAt,null);assert.equal(await b.read(),null);
  const proposal=structuredClone(seed);proposal.families[0].labelHu='Első helyi címke';
  const req={confirm:true,expectedRegistryRevision:initial.revision,expectedCatalogueRevision:catalogue.revision,expectedCatalogueFingerprint:familyCatalogueFingerprint(catalogue),proposal};
  await saveFamilyRegistry(b,seed,req,readCatalogue);const stored=await b.read();assert.ok(stored);
  const again=kclYasuragiRegistry(root,key,1_000_000);const first=await readFamilyRegistry(again,seed);assert.equal(first.proposal.families[0].labelHu,'Első helyi címke');
  await assert.rejects(()=>saveFamilyRegistry(again,seed,req,readCatalogue),FamilyRegistryConflict);
  const next=structuredClone(first.proposal);next.families[0].labelHu='Második helyi címke';
  await saveFamilyRegistry(again,seed,{...req,expectedRegistryRevision:first.revision,proposal:next},readCatalogue);
  assert.equal((await readFamilyRegistry(b,seed)).proposal.families[0].labelHu,'Második helyi címke');
  assert.equal((await fileWorkspace(root).readBackup(key,stored.version)).toString(),stored.raw);
  await assert.rejects(async()=>again.compareAndSwap('x'.repeat(1_000_001),(await b.read()).version),/bound/);
 } finally {await rm(root,{recursive:true,force:true});}
});
