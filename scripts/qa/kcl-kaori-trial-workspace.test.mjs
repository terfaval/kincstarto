import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeKaori, readKaori, writeKaori } from '../../src/features/kaori/lib/store.ts';
import { Catalog } from '../../src/features/kaori/lib/schema.ts';
import { makeKaoriQAFixture } from '../../src/features/kaori/lib/qaFixture.ts';
import { parsePublicKaori, publicKaori } from '../../src/features/kaori/lib/public.ts';
import { selectKaoriTrial } from '../../src/features/kaori/lib/preparationTrial.ts';
import { projectKclKaori } from '../../src/lib/kclKaoriProjection.ts';

test('saved local trial projects exactly one private profile, preserves documented measure, never writes or exposes editorial metadata', async()=>{
 const root=await mkdtemp(join(tmpdir(),'kcl-kaori-trial-'));const env={...process.env};
 try{
  process.env.KCL_LOCAL_MODE='1';process.env.KCL_WORKSPACE_DIR=root;delete process.env.KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN;delete process.env.KCL_KAORI_REPO_READ;delete process.env.KCL_SHIORI_REPO_READ;delete process.env.KCL_YASURAGI_REPO_READ;
  const f=makeKaoriQAFixture(2),meta={revision:1,editorialStatus:'draft',sourceRefs:['https://example.com/private-fixture-evidence'],requiresExpertReview:false};
  const editorial={ingredients:f.ingredients.map(({gramsPerLevelTeaspoon,...r},i)=>({...r,...meta,identityVerified:false,...(i===0?{spoonMeasure:{gramsPerLevelTeaspoon,evidenceUrl:meta.sourceRefs[0]}}:{})})),methods:f.methods.map(r=>({...r,...meta,riskClass:'standard'})),teas:f.teas.map(({visual,...r})=>({...r,...meta})),preparationProfiles:f.preparationProfiles.map(r=>({...r,...meta}))};
  const initial=await initializeKaori();await writeKaori(initial,Catalog.parse({...initial.catalog,editorial}),{fixture:1});
  const live=await readKaori();const filesBefore=(await readdir(root,{recursive:true})).sort();const query={tea:'tea_qa_01',profile:'profile_qa_multi',sha:live.sha,from:'tea'};
  const trial=selectKaoriTrial(live.catalog,live.sha,query);const runtime=parsePublicKaori(publicKaori({...live.catalog,published:trial.groups}));
  assert.equal(trial.accepted,false);assert.equal(trial.reviewRequired,true);assert.equal(runtime.teas.length,1);assert.equal(runtime.preparationProfiles.length,1);assert.equal(runtime.methods.length,1);assert.equal(runtime.preparationProfiles[0].id,query.profile);assert.deepEqual(runtime.teas[0].preparationIds,[query.profile]);assert.equal(runtime.ingredients[0].gramsPerLevelTeaspoon,1.2);assert.equal(runtime.ingredients[1].gramsPerLevelTeaspoon,null);
  assert.doesNotMatch(JSON.stringify(runtime),/editorialStatus|sourceRefs|requiresExpertReview|identityVerified|backupPath|private-fixture-evidence|tea_qa_02/);
  const projection=await projectKclKaori(root);assert.equal(JSON.parse(projection.files[0].bytes).teas.length,0);assert.equal(projection.readyForRelease,false);assert.equal(projection.acceptedRecords.teas.length,0);assert.equal(projection.pending.filter(row=>row.kind==='Tea').length,2);assert.ok(projection.releaseBlockers.length);assert.doesNotMatch(JSON.stringify(projection.pending),/private-fixture-evidence|sourceRefs|editorialStatus/);assert.equal((await readKaori()).raw,live.raw);assert.deepEqual((await readdir(root,{recursive:true})).sort(),filesBefore);
  await writeKaori(live,live.catalog,{fixture:2});const after=await readKaori();assert.throws(()=>selectKaoriTrial(after.catalog,after.sha,query),/megváltozott/);
 }finally{for(const k of Object.keys(process.env))if(!(k in env))delete process.env[k];Object.assign(process.env,env);await rm(root,{recursive:true,force:true});}
});
