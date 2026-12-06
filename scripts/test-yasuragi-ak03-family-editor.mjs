import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildPoseFamilyReview } from '../src/features/yasuragi/lib/pose-families.ts';
import { projectV2FamilyCatalogue, findV2HoldFamily, editV2HoldAlternative, editV2HoldCueScope } from '../src/features/yasuragi/lib/practice-v2-family-editor.ts';
import { replaceV2VisiblePose } from '../src/features/yasuragi/lib/practice-v2-editor-ergonomics.ts';
import { freshV2EditorHistory, editV2EditorHistory, undoV2EditorHistory, redoV2EditorHistory } from '../src/features/yasuragi/lib/practice-v2-editor-history.ts';
import { canSaveV2EditorScript } from '../src/features/yasuragi/lib/practice-v2-editor.ts';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';
import { createV2Session, reduceV2Session, viewV2Session } from '../src/features/yasuragi/lib/practice-v2-runtime.ts';

const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const pilot = JSON.parse(await read('data/yogi/pose-families.pilot.v1.json'));
const family = pilot.families.find(f => f.members.length === 3);
const base = family.members.find(m => m.poseId !== family.representativePoseId).poseId;
const rep = family.representativePoseId;
const second = family.members.find(m => ![base, rep].includes(m.poseId)).poseId;
const other = pilot.families.find(f => f.familyId !== family.familyId).representativePoseId;
const ids = [...new Set([...pilot.families.flatMap(f => f.members.map(m => m.poseId)), ...pilot.relations.flatMap(r => [r.fromPoseId, r.toPoseId]), 'pose_standalone'])];
const rows = ids.map(poseId => ({ poseId, nameHu: `Current ${poseId}`, status:'active', contentStatus:'published', validated:false, imageReady:true }));
const images = ids.map(id => ({ id, name:'old name', imageUrl:`/yogi-images/${id}.png`, validated:true, hidden:'do not expose' }));
const review = (records = rows, revision = pilot.sourceCatalogueRevision) => buildPoseFamilyReview(pilot, records, revision);
const catalogue = (records = rows, photos = images, source = 'stored') => projectV2FamilyCatalogue(review(records), source, 'registry-test', photos);
const txt = {full:'Teszt, nem gyakorlási útmutató.', mini:'Teszt.'};
const practice = () => ({ format:'yasuragi.practice.v2',status:'draft',version:'test',practiceId:'ak03_test',title:'Teszt',locale:'hu-HU',
  catalogue:{summaryShort:'Kizárólag technikai próba.',intensity:'gentle',primaryTimeOfDay:'anytime'},entry:{type:'direct',nextNodeId:'hold'},endNodeId:'END',
  nodes:[{id:'hold',type:'hold',name:'Teszt',poseId:base,timing:{mode:'self_paced',maxActiveSec:30,typicalActiveSec:20,exit:{durationSec:60,text:txt}},
    guidance:{t:txt,cues:[{id:'cue',atLocalSec:0,latestStartLocalSec:3,minVisibleSec:2,maxVisibleSec:4,text:txt}]},nextNodeId:'END'}] });
const add = (p, id = rep, cat = catalogue(), confirmed = true) => editV2HoldAlternative(p,'hold',{kind:'add',poseId:id,confirmed},cat);
const remove = (p, id = rep) => editV2HoldAlternative(p,'hold',{kind:'remove',poseId:id},null);
const scope = (p, action) => editV2HoldCueScope(p,'hold','cue',action);

test('AK03/3: only the stored registry supplies suggestions; a bad reference blocks the entire snapshot', () => {
  assert.equal(catalogue().families.length, 7);
  assert.deepEqual(catalogue(rows, images, 'repo_pilot').families, []);
  assert.deepEqual(catalogue(rows.filter(p => p.poseId !== rep)).families, []);
  assert.deepEqual(catalogue(rows.filter(p => p.poseId !== 'pose_supported_forward_work_seat')).families, []);
  assert.equal(findV2HoldFamily(catalogue(), 'pose_standalone'), null);
  const changed = projectV2FamilyCatalogue(review(rows, 'new-pose-revision'),'stored','new-registry-revision',images);
  assert.equal(changed.sourceRevisionMatches,false);
  assert.equal(changed.registryRevision,'new-registry-revision');
});
test('AK03/3: draft, archived, unpublished, unverified-image and unsafe URL members are not selectable', () => {
  for (const patch of [{status:'draft'},{status:'archived'},{contentStatus:'verified'},{imageReady:false}]) {
    const cat = catalogue(rows.map(p => p.poseId === rep ? {...p,...patch}:p));
    assert.equal(findV2HoldFamily(cat, base).members.find(m => m.poseId === rep).photo,null);
    assert.equal(add(practice(),rep,cat).ok,false);
  }
  for (const url of ['//bad.example/x','https://bad.example/x','/../x','']) {
    const cat = catalogue(rows,images.map(p => p.id === rep ? {...p,imageUrl:url}:p));
    assert.equal(add(practice(),rep,cat).ok,false);
  }
  assert.equal(add(practice(),rep,catalogue(rows,images.filter(p=>p.id!==rep))).ok,false);
  assert.equal(add(practice(),rep,catalogue(rows.map(p=>p.poseId===base?{...p,imageReady:false}:p))).ok,false);
});
test('AK03/3: projected photo uses current name, real validation flag, and no extra data', () => {
  const before = JSON.stringify([pilot,rows,images]);
  const member = findV2HoldFamily(catalogue(),base).members.find(m=>m.poseId===rep);
  assert.equal(member.photo.name, `Current ${rep}`);
  assert.equal(member.photo.validated, false);
  assert.deepEqual(Object.keys(member.photo).sort(),['id','imageUrl','name','validated']);
  assert.equal(JSON.stringify([pilot,rows,images]), before);
});
test('AK03/3: explicit add only changes local alternatives, not default, route, timing, guidance or source', () => {
  const p = practice(); const before = JSON.stringify(p);
  for (const id of [base,other,'pose_standalone','unknown']) assert.equal(add(p,id).ok,false);
  assert.equal(add(p,rep,null).ok,false);
  assert.equal(add(p,rep,catalogue(),false).ok,false);
  const r = add(p); assert.equal(r.ok,true,r.error);
  const expected = structuredClone(p); expected.nodes[0].alternatives=[rep];
  assert.deepEqual(r.script,expected);
  assert.equal(JSON.stringify(p),before);
  const report=inspectPracticeV2(r.script).report;
  assert.equal(report.ok,true,JSON.stringify(report.errors));
  assert.deepEqual(report.requiredPoseIds,[base]); assert.deepEqual(report.optionalPoseIds,[rep]);
  assert.equal(add(r.script).ok,false);
  assert.equal(canSaveV2EditorScript(JSON.stringify(r.script),before,'',true,false),false);
});
test('AK03/3: alternatives remain explicit, bounded and removable even without a registry; scoped cue blocks removal', () => {
  const p=add(practice()).script;
  assert.equal(remove(p,'unknown').ok,false);
  const scoped=scope(p,{kind:'toggle',poseId:rep}).script;
  assert.equal(remove(scoped).ok,false);
  const common=scope(scoped,{kind:'all'}).script;
  const result=remove(common); assert.equal(result.ok,true);
  assert.equal(Object.hasOwn(result.script.nodes[0],'alternatives'),false);
  const capped=practice();capped.nodes[0].alternatives=Array.from({length:12},(_,i)=>`pose_cap_${i}`);
  assert.equal(add(capped).ok,false);
});
test('AK03/3: scope may explicitly narrow, extend or broaden; never silently broaden the last target', () => {
  const p=add(add(practice()).script,second).script;
  const original=JSON.stringify(p);
  assert.equal(scope(p,{kind:'toggle',poseId:other}).ok,false);
  const one=scope(p,{kind:'toggle',poseId:rep}).script;
  assert.deepEqual(one.nodes[0].guidance.cues[0].poseIds,[rep]);
  assert.equal(scope(one,{kind:'toggle',poseId:rep}).ok,false);
  const two=scope(one,{kind:'toggle',poseId:second}).script;
  assert.deepEqual(two.nodes[0].guidance.cues[0].poseIds,[rep,second]);
  const back=scope(two,{kind:'toggle',poseId:rep}).script;
  assert.deepEqual(back.nodes[0].guidance.cues[0].poseIds,[second]);
  assert.equal(Object.hasOwn(scope(back,{kind:'all'}).script.nodes[0].guidance.cues[0],'poseIds'),false);
  assert.equal(inspectPracticeV2(two).report.ok,true);
  assert.equal(JSON.stringify(p),original);
});
test('AK03/3: base swap must not silently carry existing alternatives to a different hold; nonholds untouched', () => {
  const p=add(practice()).script;
  assert.equal(replaceV2VisiblePose(p,'hold',0,other,[other]).ok,false);
  assert.equal(replaceV2VisiblePose(remove(p).script,'hold',0,other,[other]).ok,true);
  const seq=practice();seq.nodes[0]={...seq.nodes[0],type:'sequence',poseIds:[base,rep]};delete seq.nodes[0].poseId;
  assert.equal(add(seq).ok,false);assert.equal(scope(seq,{kind:'all'}).ok,false);
});
test('AK03/3: existing editor history can undo and redo exact alternative and scope edits', () => {
  const p=practice();const a=freshV2EditorHistory(p,'hold');
  const r=add(p).script;const b=editV2EditorHistory(a,next=>{next.nodes=r.nodes;});
  const s=scope(b.script,{kind:'toggle',poseId:rep}).script;
  const c=editV2EditorHistory(b,next=>{next.nodes=s.nodes;});
  assert.deepEqual(undoV2EditorHistory(c).script,r);
  assert.deepEqual(undoV2EditorHistory(undoV2EditorHistory(c)).script,p);
  assert.deepEqual(redoV2EditorHistory(undoV2EditorHistory(c)).script,s);
});
test('AK03/3+4: runtime consumes only explicit alternatives, keeps the default and does not reset clock on confirmed switch', () => {
  const p=scope(add(practice()).script,{kind:'toggle',poseId:rep}).script;
  let state=reduceV2Session(p,createV2Session(p),{type:'start'});
  assert.deepEqual(state.visiblePoseIds,[base]);
  state=reduceV2Session(p,state,{type:'tick',deltaMs:1000});
  const unknown=reduceV2Session(p,state,{type:'select_pose',atIndex:0,poseId:second});
  assert.strictEqual(unknown,state);
  const transition={nodeId:state.nodeId,fromPoseId:base,toPoseId:rep};
  assert.equal(reduceV2Session(p,state,{type:'select_pose',atIndex:0,poseId:rep}),state);
  state=reduceV2Session(p,state,{type:'request_hold_switch',transition});
  state=reduceV2Session(p,state,{type:'confirm_hold_switch',transition});
  assert.equal(state.localMs,1000);
  assert.deepEqual(state.visiblePoseIds,[rep]);
  assert.equal(viewV2Session(p,state).text?.cueId,'cue');
  state=reduceV2Session(p,state,{type:'finish'});
  assert.equal(state.phase,'exit');assert.deepEqual(state.visiblePoseIds,[rep]);
  assert.deepEqual(viewV2Session(p,state).text?.text,p.nodes[0].timing.exit.text);
});
test('AK03/3: private read-only API uses saved registry and same pose snapshot; existing editor retains save gate',async()=>{
  const api=await read('src/app/api/admin/yasuragi/practices/v2/pose-families/route.ts');
  assert.match(api,/requireAdmin\(/);assert.match(api,/readFamilyRegistry\(getFamilyRegistryBackend\(\), pilot\)/);
  assert.equal((api.match(/readPoseSnapshot\(/g)||[]).length,1);assert.match(api,/buildYasuragiPosePreviews\(poses\)/);
  assert.match(api,/private, no-store/);assert.doesNotMatch(api,/export async function POST|saveFamilyRegistry|savePracticeV2Draft|savePoses/);
  const ui=await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  assert.match(ui,/\/pose-families/);assert.match(ui,/editV2HoldAlternative/);assert.match(ui,/editV2HoldCueScope/);
  assert.match(ui,/window.confirm\("A változat hozzáadása/);assert.match(ui,/setFamilyCatalogue\(null\)/);
  assert.match(ui,/change\(next => \{ next.nodes = result.script.nodes; \}\)/);
  assert.match(ui,/canSaveV2EditorScript/);assert.doesNotMatch(ui,/localStorage|sessionStorage|action: "publish"/);
  const css=await read('src/features/yasuragi/styles/YasuragiV2VisualEditor.module.css');assert.match(css,/@media\(max-width:420px\).*familyEditor/);
});

test('AK03/3: registry changes never rewrite existing authored alternatives; expired M does not restart', () => {
  const p=scope(add(practice()).script,{kind:'toggle',poseId:rep}).script;
  const before=JSON.stringify(p);
  const updated=projectV2FamilyCatalogue(review(rows.map(row=>row.poseId===rep?{...row,status:'archived'}:row)),'stored','new-registry',images);
  assert.equal(findV2HoldFamily(updated,base).members.find(m=>m.poseId===rep).photo,null);
  assert.equal(JSON.stringify(p),before);
  let state=reduceV2Session(p,createV2Session(p),{type:'start'});
  for(let i=0;i<5;i++) state=reduceV2Session(p,state,{type:'tick',deltaMs:1000});
  const transition={nodeId:state.nodeId,fromPoseId:base,toPoseId:rep};
  assert.equal(reduceV2Session(p,state,{type:'select_pose',atIndex:0,poseId:rep}),state);
  state=reduceV2Session(p,state,{type:'request_hold_switch',transition});
  state=reduceV2Session(p,state,{type:'confirm_hold_switch',transition});
  assert.equal(state.localMs,5000);
  assert.equal(viewV2Session(p,state).text?.kind,'T');
  assert.equal(remove(p).ok,false);
});
