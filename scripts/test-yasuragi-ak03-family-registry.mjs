import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPoseFamilyReview, parsePoseFamilyPilot, PoseFamilyContractError } from '../src/features/yasuragi/lib/pose-families.ts';
import { familyCatalogueFingerprint, familyRegistryView, readFamilyRegistry, saveFamilyRegistry, localFamilyRegistryBackend, FamilyRegistryConflict, FamilyRegistrySaveUncertain } from '../src/features/yasuragi/lib/pose-family-registry.ts';
const read = p => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const seed = parsePoseFamilyPilot(JSON.parse(await read('data/yogi/pose-families.pilot.v1.json')));
const ids = [...new Set([...seed.families.flatMap(f=>f.members.map(m=>m.poseId)),...seed.relations.flatMap(r=>[r.fromPoseId,r.toPoseId]),'pose_independent'])];
const catalogue = {revision:'catalogue-rev-1', rows:ids.map(poseId=>({poseId,nameHu:poseId,status:'active',contentStatus:'published',validated:false,imageReady:true}))};
const date = '2026-12-06T16:00:00.000Z';
const current = async()=>structuredClone(catalogue);
function changed(label='Módosított család') { const p=structuredClone(seed); p.families[0].labelHu=label; return p; }
function memory() {
  let value=null, writes=0, version=0;
  return {kind:'private_blob', get writes(){return writes;}, read:async()=>value && {...value}, compareAndSwap:async(raw,expected)=>{
    if((value?.version??null)!==expected) throw new FamilyRegistryConflict();
    value={raw,version:`etag-${++version}`}; writes++; return value.version;
  }};
}
async function request(backend, proposal=changed(), cat=catalogue) {
  const s=await readFamilyRegistry(backend,seed);
  return {confirm:true,expectedRegistryRevision:s.revision,expectedCatalogueRevision:cat.revision,expectedCatalogueFingerprint:familyCatalogueFingerprint(cat),proposal};
}
const save=(backend,body,readCatalogue=current)=>saveFamilyRegistry(backend,seed,body,readCatalogue,()=>date);
test('AK03/2b: initial GET resolves pilot without writes; seed revision is tied to backend and content',async()=>{
  const backend=memory(), s=await readFamilyRegistry(backend,seed), view=familyRegistryView(s,catalogue,backend.kind);
  assert.equal(view.source,'repo_pilot'); assert.equal(view.savedAt,null); assert.equal(view.review.counts.families,7); assert.equal(backend.writes,0);
  assert.notEqual(s.revision,(await readFamilyRegistry({...backend,kind:'local'},seed)).revision);
  assert.notEqual(s.revision,(await readFamilyRegistry(backend,changed())).revision);
});
test('AK03/2b: explicit save persists exact catalogue proposal and server provenance, without altering inputs or approval',async()=>{
  const backend=memory(), body=await request(backend), before=JSON.stringify([seed,catalogue,body]);
  const result=await save(backend,body); const stored=await readFamilyRegistry(backend,seed); const view=familyRegistryView(stored,catalogue,backend.kind);
  assert.equal(result.ok,true); assert.equal(stored.revision,result.registryRevision); assert.equal(view.source,'stored'); assert.equal(view.savedAt,date);
  assert.equal(stored.proposal.sourceCatalogueRevision,catalogue.revision); assert.equal(stored.proposal.sourceGeneratedAt,date);
  assert.deepEqual(stored.proposal.families,body.proposal.families); assert.deepEqual(stored.proposal.relations,body.proposal.relations);
  assert.equal(view.review.status,'proposal_only'); assert.equal(view.review.runtimeAlternatives,false); assert.equal(result.approval,'unchanged');
  assert.equal(JSON.stringify([seed,catalogue,body]),before); assert.equal(backend.writes,1);
});
test('AK03/2b: an existing saved registry is authoritative even when the repo pilot changes',async()=>{
  const b=memory(); await save(b,await request(b));
  const stored=await readFamilyRegistry(b,changed('Másik repó-pilot'));
  assert.equal(stored.proposal.families[0].labelHu,'Módosított család'); assert.equal(b.writes,1);
});
test('AK03/2b: two first writers and two update writers cannot overwrite each other',async()=>{
  const b=memory();
  for(const n of [1,2]) {
    const [a,c]=await Promise.all([request(b,changed(`A ${n}`)),request(b,changed(`B ${n}`))]);
    const results=await Promise.allSettled([save(b,a),save(b,c)]);
    assert.equal(results.filter(x=>x.status==='fulfilled').length,1); assert.equal(results.filter(x=>x.status==='rejected'&&x.reason instanceof FamilyRegistryConflict).length,1);
    assert.equal(b.writes,n); assert.match((await readFamilyRegistry(b,seed)).proposal.families[0].labelHu,new RegExp(`^[AB] ${n}$`));
  }
});
test('AK03/2b: stale family and catalogue revisions and same-revision metadata changes block before write',async()=>{
  const b=memory(); const r=await request(b);
  await assert.rejects(save(b,{...r,expectedRegistryRevision:'stale'}),FamilyRegistryConflict);
  await assert.rejects(save(b,{...r,expectedCatalogueRevision:'stale'}),FamilyRegistryConflict);
  const altered=structuredClone(catalogue); altered.rows[0].imageReady=false;
  await assert.rejects(save(b,r,async()=>altered),FamilyRegistryConflict); assert.equal(b.writes,0);
});
test('AK03/2b: catalogue changes between validation and CAS block before write',async()=>{
  const b=memory(); let calls=0;
  await assert.rejects(save(b,await request(b),async()=>({ ...catalogue,revision:++calls===1?catalogue.revision:'changed' })),FamilyRegistryConflict);
  assert.equal(b.writes,0); assert.equal(calls,2);
});
test('AK03/2b: missing member or relationship endpoint, malformed or hidden mutation fields and no confirmation fail closed',async()=>{
  const b=memory(), r=await request(b);
  for(const payload of [{...r,confirm:false},{...r,approval:true},{...r,proposal:{...r.proposal,approved:true}},{...r,proposal:{...r.proposal,format:'wrong'}}]) await assert.rejects(save(b,payload),PoseFamilyContractError);
  for(const missing of [seed.families[0].members[0].poseId,'pose_supported_forward_work_seat']) {
    const cat={...catalogue,rows:catalogue.rows.filter(p=>p.poseId!==missing)};
    await assert.rejects(save(b,await request(b,changed(),cat),async()=>cat),PoseFamilyContractError);
  }
  assert.equal(b.writes,0);
});
test('AK03/2b: stored references are re-resolved after later pose changes, never auto-repaired',async()=>{
  const b=memory(); await save(b,await request(b));
  const snapshot=await readFamilyRegistry(b,seed);
  const cat={revision:'catalogue-rev-2',rows:catalogue.rows.filter(p=>p.poseId!==seed.families[0].representativePoseId)};
  const view=familyRegistryView(snapshot,cat,b.kind);
  assert.equal(view.review.referencesValid,false); assert.equal(view.review.sourceRevisionMatches,false);
  assert.equal(view.review.families[0].representativePoseId,seed.families[0].representativePoseId); assert.equal(view.review.runtimeAlternatives,false);
  assert.equal(b.writes,1);
});
test('AK03/2b: draft or unillustrated members remain editorial records and notices, not playable alternatives',async()=>{
  const b=memory(), cat=structuredClone(catalogue); cat.rows[0].status='draft'; cat.rows[0].imageReady=false;
  await save(b,await request(b,changed(),cat),async()=>cat);
  const view=familyRegistryView(await readFamilyRegistry(b,seed),cat,b.kind);
  assert.equal(view.review.referencesValid,true); assert.ok(view.review.diagnostics.some(d=>d.code==='not_active_published')); assert.ok(view.review.diagnostics.some(d=>d.code==='image_not_ready')); assert.equal(view.review.runtimeAlternatives,false);
});
test('AK03/2b: ambiguous write or lost readback is not retried; corrupt or unavailable store does not revert to pilot',async()=>{
  const b=memory(), r=await request(b); let count=0;
  const altered={...b,read:async()=>++count===1?null:Promise.reject(new Error('offline'))};
  await assert.rejects(save(altered,r),FamilyRegistrySaveUncertain); assert.equal(b.writes,1);
  await assert.rejects(readFamilyRegistry({...b,read:async()=>({raw:'bad JSON',version:'x'})},seed));
  await assert.rejects(readFamilyRegistry({...b,read:async()=>{throw new Error('offline');}},seed),/offline/);
});
test('AK03/2b: local backend persists across fresh instances, protects first-write and subsequent CAS, and rejects corrupt data',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'yasuragi-family-test-')); const path=join(dir,'registry.json');
  try {
    const a=localFamilyRegistryBackend(path), b=localFamilyRegistryBackend(path);
    assert.equal((await readFamilyRegistry(a,seed)).savedAt,null); assert.deepEqual(await readdir(dir),[]);
    const body=await request(a), other=await request(b,changed('Másik író'));
    const results=await Promise.allSettled([save(a,body),save(b,other)]);
    assert.equal(results.filter(x=>x.status==='fulfilled').length,1); assert.equal(results.filter(x=>x.status==='rejected'&&x.reason instanceof FamilyRegistryConflict).length,1);
    const old=await readFamilyRegistry(b,seed); assert.ok(old.savedAt); const oldRequest=await request(b,changed('Késői mentés'));
    const newRequest=await request(a,changed('Friss mentés')); await save(a,newRequest);
    await assert.rejects(save(b,oldRequest),FamilyRegistryConflict); assert.equal((await readFamilyRegistry(localFamilyRegistryBackend(path),seed)).proposal.families[0].labelHu,'Friss mentés');
    assert.notEqual(old.revision,(await readFamilyRegistry(a,seed)).revision); assert.deepEqual(await readdir(dir),['registry.json']);
    await writeFile(path,'{"invalid":true}'); await assert.rejects(readFamilyRegistry(a,seed));
  } finally {await rm(dir,{recursive:true,force:true});}
});
test('AK03/2b: authenticated same-origin POST, bounded request and separate private storage; client preserves draft on conflict',async()=>{
  const route=await read('src/app/api/admin/yasuragi/asanas/families/registry/route.ts');
  const adapter=await read('src/features/yasuragi/lib/pose-family-registry-store.ts');
  const ui=await read('src/features/yasuragi/components/YasuragiPoseFamilyWorkspace.tsx');
  assert.match(route,/export async function GET\(\) \{\s*const denied = await requireAdmin\(\)/);
  assert.match(route,/export async function POST\(request: Request\) \{\s*const denied = await requireAdmin\(request\)/);
  assert.match(route,/Buffer\.byteLength\(raw, "utf8"\) > MAX_REGISTRY_BYTES/); assert.match(route,/409/); assert.match(route,/private, no-store/);
  assert.doesNotMatch(route,/savePoses\(|writeCollection\(|publishPractice/);
  assert.match(adapter,/YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN/); assert.match(adapter,/assertYasuragiPrivateBlobIsolation\(token\)/);
  assert.match(adapter,/access: "private", useCache: false/); assert.match(adapter,/allowOverwrite: false/); assert.match(adapter,/ifMatch: expectedVersion/); assert.match(adapter,/BlobNotFoundError/);
  assert.match(adapter,/NODE_ENV === "production"/); assert.match(adapter,/yasuragi\/pose-family-registry\/current-v1\.json/);
  assert.match(ui,/window\.confirm\(`Elmented/); assert.match(ui,/expectedRegistryRevision: latest\.registryRevision/); assert.match(ui,/expectedCatalogueRevision: latest\.revision/);
  assert.match(ui,/saved\.registryRevision !== result\.registryRevision/); assert.match(ui,/setSaveBlocked\(true\)/); assert.match(ui,/setDraft\(next\); selectFamily\(next\.families\[0\]\)/);
  assert.match(ui,/JSON biztonsági másolat/); assert.doesNotMatch(ui,/setBaseline|localStorage|savePoses\(/);
});
