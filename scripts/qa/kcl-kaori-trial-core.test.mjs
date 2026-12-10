import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeKaoriQAFixture } from '../../src/features/kaori/lib/qaFixture.ts';
import { parseKaoriTrialQuery, kaoriTrialHref, kaoriReturnHref, parseKaoriRecordContext, selectKaoriTrial } from '../../src/features/kaori/lib/preparationTrial.ts';
import { scaledDose } from '../../src/features/kaori/lib/preparationMath.ts';
const sha='a'.repeat(64);
const query={tea:'tea_qa_01',profile:'profile_qa_multi',sha,from:'tea'};
function groups(){const f=makeKaoriQAFixture(2);const meta={revision:1,editorialStatus:'draft',sourceRefs:[],requiresExpertReview:false};return {ingredients:f.ingredients.map(({gramsPerLevelTeaspoon,...r})=>({...r,...meta,identityVerified:false})),methods:f.methods.map(r=>({...r,...meta,riskClass:'standard'})),teas:f.teas.map(({visual,...r})=>({...r,...meta})),preparationProfiles:f.preparationProfiles.map(r=>({...r,...meta}))};}
const empty=()=>({ingredients:[],methods:[],teas:[],preparationProfiles:[]});
const catalog=()=>({format:'kaori.catalog.v1',editorial:groups(),published:empty(),releases:[]});
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('trial URL binds exact revision and record pair; return cannot redirect outside workshop',()=>{
 assert.deepEqual(parseKaoriTrialQuery(query),query);assert.match(kaoriTrialHref(query),/^\/admin\/kaori\/trial\?/);assert.equal(kaoriReturnHref(query),'/admin/kaori?tea=tea_qa_01');assert.equal(kaoriReturnHref({...query,from:'profile'}),'/admin/kaori?profile=profile_qa_multi');assert.deepEqual(parseKaoriRecordContext({profile:'profile_qa_multi'}),{kind:'preparationProfiles',id:'profile_qa_multi'});assert.equal(parseKaoriRecordContext({tea:query.tea,profile:query.profile}),null);
 for(const q of [{...query,sha:'a'},{...query,tea:['tea_qa_01']},{...query,from:'https://example.com'},{...query,profile:'../x'}])assert.equal(parseKaoriTrialQuery(q),null);
});
test('saved draft trial uses one exact linked profile and dependencies, with native steps and dose',()=>{
 const c=catalog(),before=JSON.stringify(c);const t=selectKaoriTrial(c,sha,query);assert.equal(t.accepted,false);assert.equal(t.reviewRequired,true);assert.equal(t.groups.teas.length,1);assert.deepEqual(t.groups.teas[0].preparationIds,[query.profile]);assert.equal(t.groups.methods[0].id,'method_qa_multi');assert.deepEqual(t.groups.preparationProfiles[0].steps.map(s=>s.type),['manual','timer','timer']);assert.deepEqual(t.groups.preparationProfiles[0].steps.filter(s=>s.type==='timer').map(s=>s.durationSeconds),[8,6]);assert.deepEqual(scaledDose(4,250,[60,40],500),{total:8,grams:[4.8,3.2]});assert.equal(JSON.stringify(c),before);
});
test('stale or mismatched profiles and broken references never fall back to another record',()=>{
 const c=catalog();assert.throws(()=>selectKaoriTrial(c,'b'.repeat(64),query),/megváltozott/);assert.throws(()=>selectKaoriTrial(c,sha,{...query,profile:'profile_qa_02'}),/kapcsolata/);assert.throws(()=>selectKaoriTrial(c,sha,{...query,profile:'profile_missing'}),/kapcsolata/);c.editorial.teas[0].preparationIds=['profile_qa_01'];assert.throws(()=>selectKaoriTrial(c,sha,query),/kapcsolata/);
});
test('local accepted indicator requires exact record and dependency match, not only approval label',()=>{
 const c=catalog();for(const kind of Object.keys(c.editorial))for(const r of c.editorial[kind]){r.editorialStatus='approved';r.sourceRefs=['https://example.com/fixture'];if(kind==='ingredients')r.identityVerified=true;}c.published=structuredClone(c.editorial);assert.equal(selectKaoriTrial(c,sha,query).accepted,true);assert.equal(selectKaoriTrial(c,sha,query).reviewRequired,false);c.editorial.methods.find(m=>m.id==='method_qa_multi').description='Changed even at same revision';assert.equal(selectKaoriTrial(c,sha,query).accepted,false);c.editorial.methods.find(m=>m.id==='method_qa_multi').riskClass='specialist';assert.equal(selectKaoriTrial(c,sha,query).reviewRequired,true);
});
test('admin trial is local/authenticated/read-only, uses shared wizard and fixed return; QA and public remain separate',()=>{
 const route=read('src/app/admin/kaori/trial/page.tsx'),admin=read('src/app/admin/kaori/KaoriAdmin.tsx'),app=read('src/features/kaori/components/KaoriApp.tsx'),qa=read('src/app/admin/kaori/preview/page.tsx');assert.ok(route.indexOf('await isAdminRequest()')<route.indexOf('await readKaori()'));assert.ok(route.indexOf('if (!kclLocalRoot())')<route.indexOf('await readKaori()'));assert.match(route,/parsePublicKaori\(publicKaori/);assert.doesNotMatch(route,/writeKaori|initializeKaori|makeKaoriQAFixture/);assert.match(qa,/makeKaoriQAFixture/);assert.match(admin,/trialLink\(p.teaId,p.id,"profile"\)/);assert.match(admin,/trialLink\(profile.teaId,id,"tea"\)/);assert.match(admin,/returnRecord.current/);assert.match(app,/function KaoriPreparationTrial[\s\S]*?<Preparation /);assert.match(app,/measure==="grams"/);assert.match(app,/router.replace\(returnHref\)/);assert.match(app,/scaledDose\(/);assert.match(app,/kitchenSpoonDisplay\(/);assert.match(app,/setInterval\(tick,250\)/);
});

test('Result discard renders a boolean condition rather than unknown JSON as React children',()=>{
 const admin=read('src/app/admin/kaori/KaoriAdmin.tsx');
 assert.match(admin,/useState<unknown\|null>\(null\)/);
 assert.match(admin,/\{Boolean\(source\)&&<button disabled=\{busy\}/);
 assert.doesNotMatch(admin,/\{source\s*&&\s*</);
 assert.match(admin,/setSource\(null\);setPreview\(null\);setFileName\(""\);setStatus\(""\);if\(resultInput.current\)resultInput.current.value="";/);
});
