import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { taskMeta, createKaoriTask, kaoriTaskFiles, assertKaoriTaskScope, kaoriChangeDetails } from '../../src/lib/kclKaoriTaskCore.ts';
import { describeStartup } from '../../src/lib/kclStartupManifest.ts';
import { makeKaoriQAFixture } from '../../src/features/kaori/lib/qaFixture.ts';
const sha='a'.repeat(64), id='1760000000000-00000000-0000-4000-8000-000000000001';
const kit=()=>({format:'kaori.startup.v1',baseSha:sha,generatedAt:'2026-12-10T00:00:00Z',catalog:{...makeKaoriQAFixture(2),flavorVocabulary:[]},releases:[{backupPath:'private'}],resultExample:{format:'kaori.result.v1'}});
const task=(kind,target)=>{const k=kit();return createKaoriTask(taskMeta(id,kind,target,k),k);};
const result=(c={})=>({baseSha:sha,changes:{ingredients:[],methods:[],teas:[],preparationProfiles:[],...c}});
test('native snapshot is immutable, strips backup references and hashes all files',()=>{
 const t=task('tea','tea_qa_01'); const {context,files}=kaoriTaskFiles(t); const manifest=describeStartup(context,files); assert.equal(manifest.nativeFormat,'kaori.startup.v1'); assert.deepEqual(manifest.targetIds,['teas/tea_qa_01']); assert.ok(manifest.relatedIds.includes('preparationProfiles/profile_qa_multi')); assert.equal(manifest.files.length,3); assert.equal(t.kit.releases.length,0); assert.equal(t.kit.catalog.teas.length,2); assert.throws(()=>task('tea','bad')); t.kit.catalog.teas[0].title='tampered'; assert.throws(()=>kaoriTaskFiles(t),/sérült/);
});
test('tea permits only the selected tea and its own profiles, no unrelated knowledge or stale scope',()=>{
 const t=task('tea','tea_qa_01'); const g=structuredClone(t.kit.catalog); const patch={op:'patch',id:'tea_qa_01'}; const profile={op:'patch',id:'profile_qa_multi'};
 assert.doesNotThrow(()=>assertKaoriTaskScope(t,result({teas:[patch],preparationProfiles:[profile]}),g,sha));
 assert.throws(()=>assertKaoriTaskScope(t,result({teas:[{...patch,id:'tea_qa_02'}]}),g,sha)); assert.throws(()=>assertKaoriTaskScope(t,result({ingredients:[{id:'ingredient_qa_a'}]}),g,sha)); assert.throws(()=>assertKaoriTaskScope(t,result({preparationProfiles:[{...profile,id:'profile_qa_02'}]}),g,sha)); assert.throws(()=>assertKaoriTaskScope(t,result({teas:[patch]}),g,'b'.repeat(64)),/elavult/);
 g.preparationProfiles.find(p=>p.id===profile.id).methodId='method_qa_long'; assert.throws(()=>assertKaoriTaskScope(t,result({preparationProfiles:[profile]}),g,sha));
});
test('profile scope preserves exact tea and method; new tea scope creates one new linked bundle',()=>{
 const t=task('profile','profile_qa_01'); const g=structuredClone(t.kit.catalog); const op={op:'patch',id:'profile_qa_01'};
 assert.doesNotThrow(()=>assertKaoriTaskScope(t,result({preparationProfiles:[op]}),g,sha)); g.preparationProfiles[0].teaId='tea_qa_02'; assert.throws(()=>assertKaoriTaskScope(t,result({preparationProfiles:[op]}),g,sha));
 const n=task('new-tea',null); const next=structuredClone(n.kit.catalog); next.teas.push({...next.teas[0],id:'tea_new',preparationIds:['profile_new']}); next.preparationProfiles.push({...next.preparationProfiles[0],id:'profile_new',teaId:'tea_new'}); const c={teas:[{op:'create',id:'tea_new'}],preparationProfiles:[{op:'create',id:'profile_new'}]}; assert.doesNotThrow(()=>assertKaoriTaskScope(n,result(c),next,sha)); assert.throws(()=>assertKaoriTaskScope(n,result({...c,teas:[...c.teas,{op:'create',id:'tea_other'}]}),next,sha)); assert.throws(()=>assertKaoriTaskScope(n,result({...c,preparationProfiles:[{op:'patch',id:'profile_qa_01'}]}),next,sha));
});
test('native effective change preview shows old/new fields without revision noise',()=>{
 const g=kit().catalog, next=structuredClone(g); next.teas[0].cardLine='New'; next.teas[0].revision=2;
 const d=kaoriChangeDetails(g,next,result({teas:[{op:'patch',id:'tea_qa_01'}]})); assert.deepEqual(d[0].fields,['cardLine']); assert.equal(d[0].diff[0].after,'New'); assert.equal(d[0].diff[0].before,g.teas[0].cardLine);
});
test('HTTP scope and task token are checked before write; authenticated export and catalogue-first UI retain native route',()=>{
 const route=readFileSync('src/app/api/admin/kaori/unified/route.ts','utf8'), tasks=readFileSync('src/app/api/admin/kcl/kaori-authoring/route.ts','utf8'), ui=readFileSync('src/app/admin/kaori/KaoriAdmin.tsx','utf8');
 assert.ok(route.indexOf('const candidate=plan')<route.indexOf('const taskSha=await verifyKaoriTask')); assert.ok(route.indexOf('const taskSha=await verifyKaoriTask')<route.indexOf('const result=await writeKaori')); assert.match(route,/candidate\.candidate,secret,taskSha/); assert.match(tasks,/requireAdmin\(request\)/); assert.match(tasks,/kclLocalRoot\(\)/); assert.ok(ui.indexOf('Teák, profilok és tudástár')<ui.indexOf('GPT feladat és Result')); assert.match(ui,/taskId:taskId\|\|null/);
});
