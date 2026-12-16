import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildV2AuthoringKit } from '../src/features/yasuragi/lib/practice-v2-authoring-kit.ts';
import { ASANA_AUTHORABLE_KEYS } from '../src/features/yasuragi/lib/asana-authoring.ts';
import { ALLOWED_PROPS } from '../src/lib/yogiPropCatalog.ts';
import { inspectV2HoldSwitchReadiness, buildV2HoldSwitchGuides, projectV2HoldSwitchInventory } from '../src/features/yasuragi/lib/practice-v2-hold-switch.ts';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';
import { parseV2AuthoringSource } from '../src/features/yasuragi/lib/practice-v2-authoring-bridge.ts';
import { createV2Session, reduceV2Session, viewV2Session } from '../src/features/yasuragi/lib/practice-v2-runtime.ts';
const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const date = '2026-12-06T18:00:00Z';
const revision = 'test:catalogue';
const prototype = JSON.parse(read('data/yogi/poses.json'))[0];
const row = (id, changes={}) => ({...structuredClone(prototype), id, slug:id, name_hu:id, status:'active',content_status:'published',validated:false,
  setup:'test setup', entry:'test entry', exit:'test exit', pain_notes:'test pain',
  mannequin_angled:{status:'verified',asset_ref:'/yogi-images/SECRET_ASSET.png',prompt:'SECRET_PROMPT'}, validated_by:'SECRET_REVIEWER',private:'SECRET_EXTRA', ...changes});
const photo = (id, imageUrl='/yogi-images/SECRET_URL.png') => ({id,name:id,sanskrit:null,setup:'setup',modifications:[],cautionAreas:[],validated:false,imageUrl});
const proposal = () => ({format:'yasuragi.pose-families.pilot.v1',status:'proposal_only',sourceCatalogueRevision:revision,sourceGeneratedAt:date,
  families:[{familyId:'family_test',labelHu:'Tesztcsalád',representativePoseId:'pose_test_b',rationaleHu:'Tesztelt közös alap.',members:[{poseId:'pose_test_a',differenceHu:'A változat.'},{poseId:'pose_test_b',differenceHu:'B változat.'}]}],
  relations:[]});
const rows=()=>[row('pose_test_a'),row('pose_test_b'),row('pose_test_c',{status:'draft',content_status:'draft'})];
const photos=()=>Object.fromEntries(['pose_test_a','pose_test_b','pose_test_c'].map(id=>[id,photo(id)]));
const context=(over={})=>({catalogueRevision:revision,registry:{revision:'test:registry',savedAt:date,proposal:proposal()},previews:photos(),...over});
const kit=(r=rows(), c=context())=>buildV2AuthoringKit(r,ALLOWED_PROPS,date,c);
const text={full:'Technikai teszt, ne végezd a mozgást.',mini:'Technikai teszt.'};
const practice=()=>({format:'yasuragi.practice.v2',status:'draft',version:'test',practiceId:'json_first_test',title:'Technikai teszt',locale:'hu-HU',
  catalogue:{summaryShort:'Csak technikai próba.',intensity:'gentle',primaryTimeOfDay:'anytime'},entry:{type:'direct',nextNodeId:'hold'},endNodeId:'END',nodes:[
  {id:'hold',type:'hold',name:'Próba',poseId:'pose_test_a',alternatives:['pose_test_b'],timing:{mode:'self_paced',maxActiveSec:40,typicalActiveSec:20,exit:{durationSec:5,text}},guidance:{t:text,cues:[{id:'m',poseIds:['pose_test_b'],atLocalSec:4,latestStartLocalSec:8,minVisibleSec:2,maxVisibleSec:4,text}]},nextNodeId:'next'},
  {id:'next',type:'hold',name:'Befejezés',poseId:'pose_test_a',timing:{mode:'fixed',durationSec:60},guidance:{t:text,cues:[]},nextNodeId:'END'}]});

test('AK03/5: export all editable fields, preserve legacy fields and policy, no secret image URLs or approval metadata',()=>{
  const r=rows(), c=context(), before=JSON.stringify([r,c]); const k=kit(r,c);
  assert.equal(k.format,'yasuragi.authoring-kit.v2');
  assert.equal(k.catalogueRevision,revision);assert.equal(k.poses.length,r.length);
  assert.deepEqual(k.equipmentKeys,ALLOWED_PROPS);
  for(const p of k.poses) {
    assert.deepEqual(Object.keys(p.authoringFields).sort(),[...ASANA_AUTHORABLE_KEYS].sort());
    const source=r.find(x=>x.id===p.id);
    for(const key of ASANA_AUTHORABLE_KEYS)assert.deepEqual(p.authoringFields[key],source[key]);
    assert.equal(p.validated,source.validated);
  }
  assert.doesNotMatch(JSON.stringify(k),/SECRET_ASSET|SECRET_PROMPT|SECRET_REVIEWER|SECRET_EXTRA|SECRET_URL/);
  k.poses[0].authoringFields.tags.push('not a source edit');
  k.familyCatalogue.families[0].members[0].differenceHu='changed exported value';
  assert.equal(JSON.stringify([r,c]),before);
});
test('AK03/5: stored family proposal and directional relations retained; no implicit substitutions or representative replacement',()=>{
  const c=context();c.registry.proposal.relations=[{fromPoseId:'pose_test_a',toPoseId:'pose_test_c',kind:JSON.parse(read('data/yogi/pose-families.pilot.v1.json')).relations[0].kind,rationaleHu:'Tesztkapcsolat.'}];
  const k=kit(rows(),c); const f=k.familyCatalogue;
  assert.equal(f.source,'stored');assert.equal(f.registryRevision,c.registry.revision);assert.equal(f.referencesValid,true);
  assert.equal(f.usableForSuggestions,true);assert.equal(f.runtimeAlternatives,false);assert.equal(f.sourceRevisionMatches,true);
  assert.deepEqual(f.families,c.registry.proposal.families);assert.deepEqual(f.relations,c.registry.proposal.relations);
  assert.deepEqual(f.counts,{catalogue:3,families:1,assigned:2,standalone:1,relations:1});
  assert.deepEqual(f.standalonePoseIds,['pose_test_c']);
  assert.equal(k.examplePractice.nodes[0].poseId,'pose_test_a');assert.equal(k.examplePractice.nodes[0].alternatives,undefined);
});
test('AK03/5: stale source revision disclosed, missing member retained, unsaved pilot never a usable family source',()=>{
  const c=context({catalogueRevision:'test:new'}); const changed=kit(rows(),c).familyCatalogue;
  assert.equal(changed.sourceRevisionMatches,false);assert.equal(changed.referencesValid,true);
  assert.ok(changed.diagnostics.some(d=>d.code==='source_revision_changed'));
  const missing=kit(rows().filter(p=>p.id!=='pose_test_b'),c).familyCatalogue;
  assert.equal(missing.usableForSuggestions,false);assert.equal(missing.referencesValid,false);
  assert.equal(missing.families[0].representativePoseId,'pose_test_b');
  assert.ok(missing.diagnostics.some(d=>d.code==='missing_family_member'&&d.poseId==='pose_test_b'));
  c.registry.savedAt=null;const pilot=kit(rows(),c).familyCatalogue;
  assert.equal(pilot.source,'repo_pilot');assert.equal(pilot.usableForSuggestions,false);
  const old=buildV2AuthoringKit(rows(),ALLOWED_PROPS,date);
  assert.equal(old.familyCatalogue,null);assert.equal(old.catalogueRevision,null);assert.equal(old.poses[0].authoringReadiness.holdSwitchReady,null);
  assert.equal(inspectPracticeV2(old.examplePractice).report.ok,true);
  assert.throws(()=>kit([...rows(),rows()[0]],context()),/Duplicate canonical pose/);
});
test('AK03/5: authoring readiness matches exact player projection, not merely image reference or family membership',()=>{
  for (const bad of [{status:'draft'},{status:'archived'},{content_status:'verified'}, {mannequin_angled:{status:'generated',asset_ref:'/img'}},{setup:' '},{entry:''},{exit:''},{pain_notes:' '}]) {
    const r=rows();r[1]={...r[1],...bad};const k=kit(r);
    assert.equal(k.poses.find(p=>p.id==='pose_test_b').authoringReadiness.holdSwitchReady,false);
  }
  for(const url of ['', '//external', 'https://external', '/a/../b', '/\\bad']){
    const c=context();c.previews.pose_test_b=photo('pose_test_b',url);
    const readiness=kit(rows(),c).poses.find(p=>p.id==='pose_test_b').authoringReadiness;
    assert.equal(readiness.holdSwitchReady,false);assert.equal(readiness.imageResolved,false);
  }
  const r=rows(),c=context(),k=kit(r,c),g=projectV2HoldSwitchInventory(r,c.previews);
  for(const p of k.poses)assert.equal(p.authoringReadiness.holdSwitchReady,Object.hasOwn(g,p.id));
  assert.equal(k.poses.find(p=>p.id==='pose_test_b').authoringReadiness.holdSwitchReady,true);
  assert.equal(k.poses.find(p=>p.id==='pose_test_c').authoringReadiness.holdSwitchReady,false);
});
test('AK03/5: complete imported JSON preserves explicit alternatives and cue scope; no editor action required',()=>{
  const source=JSON.parse(JSON.stringify(practice())), before=JSON.stringify(source); const parsed=parseV2AuthoringSource(source);
  const {script,report}=inspectPracticeV2(parsed.practice,{poses:photos(),equipmentKeys:ALLOWED_PROPS});
  assert.equal(parsed.errors.length,0);assert.equal(report.ok,true,JSON.stringify(report.errors));assert.deepEqual(script,source);
  assert.deepEqual(report.optionalPoseIds,['pose_test_b']);assert.deepEqual(inspectV2HoldSwitchReadiness(script,rows(),photos()),[]);
  assert.deepEqual(Object.keys(buildV2HoldSwitchGuides(script,rows(),photos())),['pose_test_a','pose_test_b']);
  let s=reduceV2Session(script,createV2Session(script),{type:'start'});
  const event={nodeId:'hold',fromPoseId:'pose_test_a',toPoseId:'pose_test_b'};
  for(let i=0;i<2;i++)s=reduceV2Session(script,s,{type:'tick',deltaMs:1000});
  s=reduceV2Session(script,s,{type:'request_hold_switch',transition:event});
  assert.equal(s.localMs,2000);s=reduceV2Session(script,s,{type:'confirm_hold_switch',transition:event});
  assert.deepEqual(s.visiblePoseIds,['pose_test_b']);assert.equal(s.localMs,2000);
  for(let i=0;i<2;i++)s=reduceV2Session(script,s,{type:'tick',deltaMs:1000});
  assert.equal(viewV2Session(script,s).text.cueId,'m');
  assert.equal(JSON.stringify(source),before);
});
test('AK03/5: preflight catches non-switchable base and alternative without modifying or hiding a private draft',()=>{
  const p=practice(), before=JSON.stringify(p), r=rows();r[0].entry=' ';r[1].mannequin_angled.status='generated';
  const warnings=inspectV2HoldSwitchReadiness(p,r,photos());
  assert.equal(warnings.length,2);assert.ok(warnings.every(w=>w.code==='HOLD_SWITCH_UNAVAILABLE'));
  assert.ok(warnings.some(w=>w.path==='nodes[0].poseId'&&w.message.includes('pose_test_a')));
  assert.ok(warnings.some(w=>w.path==='nodes[0].alternatives'&&w.message.includes('pose_test_b')));
  assert.equal(JSON.stringify(p),before);assert.equal(inspectPracticeV2(p).report.ok,true);
});
test('AK03/5: deliberately blocked optional path does not generate an active hold-switch warning',()=>{
  const p=practice();p.entry={type:'prestart_choice',question:text,defaultOptionId:'safe',options:[{id:'safe',label:'Safe',miniLabel:'Safe',imagePoseId:'pose_test_a',nextNodeId:'next'},{id:'blocked',label:'Blocked',miniLabel:'Blocked',imagePoseId:'pose_test_b',nextNodeId:'hold',availability:'blocked_missing_pose'}]};
  assert.equal(inspectPracticeV2(p).report.ok,true);
  assert.deepEqual(inspectV2HoldSwitchReadiness(p,[rows()[0]],{pose_test_a:photo('pose_test_a')}),[]);
});
test('AK03/5: same canonical snapshot, read-only authenticated export and import diagnostics; strict v2 format unchanged',()=>{
  const route=read('src/app/api/admin/yasuragi/authoring-kit/v2/route.ts');
  const server=read('src/features/yasuragi/lib/practice-v2-authoring-kit-server.ts');
  assert.match(route,/requireAdmin\(\)/);assert.match(route,/readNativeV2AuthoringKit\(\)/);
  assert.match(server,/readFamilyRegistry\(getFamilyRegistryBackend\(\), pilot\)/);
  assert.match(server,/readPoseSnapshot\(\)/);assert.match(server,/buildYasuragiPosePreviews\(available\)/);assert.match(server,/catalogueRevision: revision, registry, previews/);
  assert.match(server,/z\.toJSONSchema\(PoseSchema\)/);assert.match(route,/Content-Disposition/);assert.match(route,/private, no-store/);
  assert.doesNotMatch(route+server,/export async function POST|savePoses|saveFamilyRegistry|\bput\(/);
  const preflight=read('src/app/api/admin/yasuragi/practices/v2/authoring-preflight/route.ts');
  assert.match(preflight,/inspectV2HoldSwitchReadiness\(script, library, previews\)/);assert.match(preflight,/canSavePracticeOnly: ok && parsed.proposals.length === 0/);
  const ui=read('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx');assert.match(ui,/HOLD_SWITCH_UNAVAILABLE/);
  const invalid=practice();invalid.nodes[0].variantGuidance={};assert.equal(inspectPracticeV2(invalid).report.ok,false);
});
