import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';
import { createV2Session, reduceV2Session, viewV2Session, isV2ExitWaiting, cancelV2Exit } from '../src/features/yasuragi/lib/practice-v2-runtime.ts';
import { advanceBrowserClock } from '../src/features/yasuragi/lib/practice-v2-browser-clock.ts';
import { attentionBoundaryCue, V2AttentionAudio } from '../src/features/yasuragi/lib/practice-v2-attention-audio.ts';
import { buildV2AuthoringKit } from '../src/features/yasuragi/lib/practice-v2-authoring-kit.ts';
import { buildV2PoseDependencies, inspectV2AuthoringStructure } from '../src/features/yasuragi/lib/practice-v2-authoring-bridge.ts';
import { freshV2EditorHistory, editV2EditorHistory, undoV2EditorHistory, redoV2EditorHistory } from '../src/features/yasuragi/lib/practice-v2-editor-history.ts';
import { applyV2StructureAction } from '../src/features/yasuragi/lib/practice-v2-structure.ts';
import { privateDetailFacts } from '../src/features/yasuragi/lib/practice-detail.ts';
const text = s => ({full:`${s} teljes instrukció.`,mini:`${s} rövid.`});
const exit = () => ({durationSec:21,text:text('Összefoglaló'),steps:[
  {id:'one',durationSec:6,poseIds:['from','neutral'],text:text('Első')},
  {id:'two',durationSec:7,poseIds:['neutral'],text:text('Második')},
  {id:'three',durationSec:8,poseIds:['destination'],text:text('Harmadik')},
]});
const fixture = () => ({format:'yasuragi.practice.v2',status:'draft',version:'ak07-4-test',practiceId:'guided_exit_test',title:'Technikai képernyőpróba',locale:'hu-HU',
  catalogue:{summaryShort:'Csak technikai próba, ne végezd a pózokat.',intensity:'gentle',primaryTimeOfDay:'anytime'},entry:{type:'direct',nextNodeId:'hold'},endNodeId:'END',nodes:[
  {id:'hold',type:'hold',name:'Első szakasz',poseId:'from',alternatives:['alt'],timing:{mode:'self_paced',maxActiveSec:40,typicalActiveSec:20,exit:exit()},guidance:{t:text('T1'),cues:[]},nextNodeId:'rest'},
  {id:'rest',type:'hold',name:'Második szakasz',poseId:'rest',timing:{mode:'fixed',durationSec:60},guidance:{t:text('T2'),cues:[]},nextNodeId:'END'}]});
const act=(p,s,type,extras={})=>reduceV2Session(p,s,{type,...extras});
const start=p=>act(p,createV2Session(p),'start');
const finish=p=>act(p,start(p),'finish');
const advance=(p,s,n)=>{for(let i=0;i<n;i++)s=act(p,s,'tick',{deltaMs:1000});return s;};
const confirm=(p,s,id,nodeId='hold')=>act(p,s,'advance_exit_step',{nodeId,stepId:id});
const view=(p,s)=>viewV2Session(p,s);
const bad=(p,code)=>{const r=inspectPracticeV2(p).report;assert.equal(r.ok,false);assert.ok(r.errors.some(e=>e.code===code),JSON.stringify(r.errors));};
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('AK07/4: strict additive exit schema, bounded steps, unique ids, image order and exact minimum sum',()=>{
  const cases=[['EXIT_STEPS',e=>e.steps=[]],['EXIT_STEPS',e=>e.steps=null],['EXIT_STEPS',e=>e.steps=Array.from({length:9},(_,i)=>({...e.steps[0],id:`s${i}`}))],['OBJECT',e=>e.steps[0]=null],['DUPLICATE_EXIT_STEP',e=>e.steps[1].id='one'],['ID',e=>e.steps[0].id=''],['INTEGER',e=>e.steps[0].durationSec=4],['INTEGER',e=>e.steps[0].durationSec=6.5],['INTEGER',e=>e.steps[0].durationSec=301],['ARRAY',e=>e.steps[0].poseIds=[]],['ARRAY',e=>e.steps[0].poseIds=['a','b','c','d']],['DUPLICATE',e=>e.steps[0].poseIds=['a','a']],['ID',e=>e.steps[0].poseIds=['https://example.com/image.png']],['TEXT',e=>e.steps[0].text.mini=' '],['TEXT',e=>e.steps[0].text.mini='a'.repeat(601)],['UNKNOWN_FIELD',e=>e.steps[0].url='/file'],['UNKNOWN_FIELD',e=>e.steps[0].auto=true],['UNKNOWN_FIELD',e=>e.steps[0].published=true],['EXIT_STEP_SUM',e=>e.durationSec=22]];
  for(const [code,modify] of cases){const p=fixture();modify(p.nodes[0].timing.exit);bad(p,code);}
  const p=fixture();assert.equal(inspectPracticeV2(p).report.ok,true);
  const fixed=fixture();fixed.nodes[0].timing={mode:'fixed',durationSec:60,exit:exit()};bad(fixed,'UNKNOWN_FIELD');
});
test('AK07/4: all available step-only images required by actual preflight; optional id promoted only where needed',()=>{
  const p=fixture();p.nodes[0].alternatives.push('neutral');
  const r=inspectPracticeV2(p).report;assert.equal(r.ok,true);assert.equal(r.hasGuidedExitWaits,true);assert.deepEqual(r.requiredPoseIds,['destination','from','neutral','rest']);assert.deepEqual(r.optionalPoseIds,['alt']);
  const images=Object.fromEntries(r.requiredPoseIds.map(id=>[id,{imageUrl:'/fake/'+id+'.png'}]));
  assert.equal(inspectPracticeV2(p,{poses:images}).report.previewImagesAvailable,true);
  delete images.destination;const missing=inspectPracticeV2(p,{poses:images}).report;assert.equal(missing.previewImagesAvailable,false);assert.ok(missing.warnings.some(w=>w.code==='REQUIRED_IMAGE_MISSING'&&w.message.includes('destination')));
  const deps=buildV2PoseDependencies(r,Object.keys(images).map(id=>({id,name_hu:id,status:'active',validated:false,imageUrl:images[id].imageUrl})),[]);
  assert.deepEqual(deps.find(d=>d.poseId==='destination'),{poseId:'destination',required:true,label:'destination',state:'missing',validated:false,proposal:false});
});
test('YAS-P1-01b: three ordered images form one confirmed step and all three are required',()=>{
  const p=fixture();p.nodes[0].timing.exit.steps[0].poseIds=['from','neutral','third'];
  const report=inspectPracticeV2(p).report;assert.equal(report.ok,true,JSON.stringify(report.errors));
  assert.ok(report.requiredPoseIds.includes('third'));
  const images=Object.fromEntries(report.requiredPoseIds.map(id=>[id,{imageUrl:`/fixture/${id}.png`}]));
  assert.equal(inspectPracticeV2(p,{poses:images}).report.previewImagesAvailable,true);
  delete images.third;assert.equal(inspectPracticeV2(p,{poses:images}).report.previewImagesAvailable,false);
  let s=finish(p);assert.deepEqual(view(p,s).visiblePoseIds,['from','neutral','third']);
  assert.equal(view(p,s).exitStep.count,3);assert.equal(view(p,s).canAdvanceExitStep,false);
  s=advance(p,s,6);assert.equal(s.localMs,6000);assert.equal(view(p,s).canAdvanceExitStep,true);
  const next=confirm(p,s,'one');assert.equal(next.exitStepIndex,1);assert.equal(next.localMs,6000);
});
test('YAS-P1-01b: one to three image authoring contract and central mobile confirmation surface',()=>{
  const p=fixture();
  for(const ids of [['from'],['from','neutral'],['from','neutral','destination']]){
    p.nodes[0].timing.exit.steps[0].poseIds=ids;
    assert.equal(inspectPracticeV2(p).report.ok,true);
  }
  const kit=buildV2AuthoringKit([],[],'2026-12-16T08:00:00Z');
  assert.match(kit.transitionContract.exitSteps,/1–3/);
  const player=read('src/features/yasuragi/components/YasuragiV2Player.tsx');
  const css=read('src/features/yasuragi/styles/YasuragiV2Player.module.css');
  assert.match(player,/view\.exitStep && !miniWindow && <button type="button" className=\{styles\.exitContinue\}/);
  assert.match(player,/Érkezz meg a pózba/);
  assert.match(player,/finishSlot && !view\.exitStep/);
  assert.match(css,/\.textStage > \.exitContinue \{[^}]*min-height: 48px/);
  assert.match(css,/@media \(max-width: 420px\) \{[\s\S]*?\.guidedExitScene \.imageStrip\[data-pose-count="3"\]/);
});
test('AK07/4: blocked branch does not add required step images, waits or alter the active default route estimate',()=>{
  const p=fixture();p.entry={type:'prestart_choice',question:text('Választás'),defaultOptionId:'default',options:[{id:'default',label:'Alap',miniLabel:'Alap',imagePoseId:'rest',nextNodeId:'rest'},{id:'blocked',label:'Másik',miniLabel:'Másik',imagePoseId:'from',nextNodeId:'hold',availability:'blocked_missing_pose'}]};
  const r=inspectPracticeV2(p).report;assert.equal(r.ok,true,JSON.stringify(r.errors));assert.equal(r.hasGuidedExitWaits,false);assert.deepEqual(r.requiredPoseIds,['rest']);assert.deepEqual(r.durationEstimate,{minSec:60,typicalSec:60,maxSec:60});
});
test('AK07/4: Kesz and ceiling enter identical first step, preserving source and active pose identity',()=>{
  const p=fixture(),before=JSON.stringify(p),early=finish(p),late=advance(p,start(p),40);
  for(const s of [early,late]){const v=view(p,s);assert.equal(s.phase,'exit');assert.equal(s.localMs,0);assert.equal(s.exitStepIndex,0);assert.deepEqual(s.visiblePoseIds,['from']);assert.deepEqual(v.visiblePoseIds,['from','neutral']);assert.deepEqual(v.text.text,text('Első'));assert.equal(v.canFinish,false);assert.equal(v.canAdvanceExitStep,false);assert.equal(v.exitStep.remainingSec,6);}
  assert.equal(early.elapsedMs,0);assert.equal(late.elapsedMs,40000);assert.equal(JSON.stringify(p),before);
});
test('AK07/4: fractional minimum boundary freezes, surplus and arbitrarily long wait cannot advance',()=>{
  const p=fixture();let s=advance(p,finish(p),5);s=act(p,s,'tick',{deltaMs:999});assert.equal(view(p,s).canAdvanceExitStep,false);assert.equal(confirm(p,s,'one'),s);
  s=act(p,s,'tick',{deltaMs:1000});assert.equal(s.localMs,6000);assert.equal(s.elapsedMs,6000);assert.equal(view(p,s).canAdvanceExitStep,true);assert.equal(isV2ExitWaiting(p,s),true);assert.equal(advance(p,s,999),s);assert.equal(advanceBrowserClock(p,s,999999),s);assert.equal(view(p,s).exitStep.id,'one');
});
test('AK07/4: distinct step identity rejects stale, skipped, duplicate and wrong-node confirmation',()=>{
  const p=fixture();let s=advance(p,finish(p),6);assert.equal(confirm(p,s,'two'),s);assert.equal(confirm(p,s,'one','rest'),s);assert.equal(act(p,s,'finish'),s);
  s=confirm(p,s,'one');assert.deepEqual(view(p,s).visiblePoseIds,['neutral']);assert.deepEqual(view(p,s).text.text,text('Második'));assert.equal(view(p,s).exitStep.index,1);assert.equal(s.localMs,6000);assert.equal(view(p,s).exitStep.remainingSec,7);assert.equal(confirm(p,s,'one'),s);assert.equal(confirm(p,s,'two'),s);
  s=advance(p,s,50);assert.equal(s.localMs,13000);s=confirm(p,s,'two');assert.deepEqual(view(p,s).visiblePoseIds,['destination']);assert.deepEqual(view(p,s).text.text,text('Harmadik'));s=advance(p,s,30);assert.equal(s.elapsedMs,21000);assert.equal(view(p,s).phase,'exit');assert.equal(confirm(p,s,'two'),s);s=confirm(p,s,'three');assert.equal(s.nodeId,'rest');assert.equal(s.exitStepIndex,null);assert.equal(s.localMs,0);assert.equal(s.elapsedMs,21000);assert.deepEqual(view(p,s).visiblePoseIds,['rest']);assert.equal(confirm(p,s,'three'),s);s=advance(p,s,60);assert.equal(s.phase,'completed');assert.equal(s.elapsedMs,81000);
});
test('AK07/4: browser time never crosses an unconfirmed step; suspension freezes before minimum',()=>{
  const p=fixture();let s=advance(p,finish(p),5);s=advanceBrowserClock(p,s,1999);assert.equal(s.localMs,6000);assert.equal(isV2ExitWaiting(p,s),true);s=confirm(p,s,'one');s=advanceBrowserClock(p,s,2500);assert.deepEqual(s.pauseReasons,['background']);assert.equal(s.localMs,6000);assert.equal(confirm(p,s,'two'),s);s=act(p,s,'resume',{reason:'background'});s=advanceBrowserClock(p,s,1500);assert.equal(s.localMs,7500);
});
test('AK07/4: waiting and manual/exit-confirm pauses are independent; abort does not skip to completion',()=>{
  const p=fixture();let s=advance(p,finish(p),6);s=act(p,s,'pause',{reason:'manual'});s=act(p,s,'pause',{reason:'exit_confirm'});assert.equal(view(p,s).canAdvanceExitStep,false);assert.equal(confirm(p,s,'one'),s);assert.equal(advance(p,s,20),s);s=cancelV2Exit(s);assert.deepEqual(s.pauseReasons,['manual']);assert.equal(confirm(p,s,'one'),s);s=act(p,s,'resume',{reason:'manual'});assert.equal(view(p,s).canAdvanceExitStep,true);assert.equal(s.localMs,6000);s=act(p,s,'pause',{reason:'exit_confirm'});s=act(p,s,'confirm_exit');assert.equal(s.phase,'aborted');assert.equal(s.exitStepIndex,null);assert.equal(confirm(p,s,'one'),s);
});
test('AK07/4: one safety sound per entered step, no sound on minimum expiry, waiting, pause or repeated renders',()=>{
  const p=fixture(),calls=[];const a=new V2AttentionAudio(p,{startSession(id,_missing,done){calls.push(['start',id]);done();},playStageCue(id,done){calls.push(['cue',id]);done();},stopSources(){calls.push(['stop']);},dispose(){}},()=>{});
  let s=start(p);a.startFromGesture(s,true);s=act(p,s,'finish');a.observe(s);a.observe(s);let ready=advance(p,s,6);assert.equal(attentionBoundaryCue(p,s,ready),null);s=ready;a.observe(s);a.observe(advance(p,s,100));s=confirm(p,s,'one');a.observe(s);a.observe(s);s=advance(p,s,7);a.observe(s);s=act(p,s,'pause',{reason:'manual'});a.observe(s);s=act(p,s,'resume',{reason:'manual'});a.startFromGesture(s);a.observe(s);s=confirm(p,s,'two');a.observe(s);s=advance(p,s,8);a.observe(s);s=confirm(p,s,'three');a.observe(s);assert.deepEqual(calls,[['start','opening-signature'],['cue','singing-bowl-strike'],['cue','chime'],['cue','singing-bowl-strike'],['cue','chime'],['stop'],['start',null],['cue','singing-bowl-strike'],['cue','chime'],['cue','bell-hit-root-chakra']]);
});
test('AK07/4: rapid guided confirmations retain only the latest relevant pending step',()=>{
  const p=fixture(),calls=[],done=[];
  const audio=new V2AttentionAudio(p,{startSession(id,_missing,end){calls.push(id);done.push(end);},playStageCue(id,end){calls.push(id);done.push(end);},stopSources(){calls.push('stop');},dispose(){}},()=>{});
  let s=start(p);audio.startFromGesture(s,true);
  s=act(p,s,'finish');audio.observe(s);
  s=advance(p,s,6);s=confirm(p,s,'one');audio.observe(s);
  s=advance(p,s,7);s=confirm(p,s,'two');audio.observe(s);
  assert.deepEqual(calls,['opening-signature']);
  done[0]();assert.deepEqual(calls,['opening-signature','singing-bowl-strike']);
  s=advance(p,s,8);s=confirm(p,s,'three');audio.observe(s);
  done[1]();assert.deepEqual(calls,['opening-signature','singing-bowl-strike','bell-hit-root-chakra']);
});
test('YAS-P1-01b: readiness chime waits for tail, sounds once, and yields to a new step',()=>{
  const p=fixture(),calls=[],done=[];
  const audio=new V2AttentionAudio(p,{startSession(id,_missing,end){calls.push(id);done.push(end);},playStageCue(id,end){calls.push(id);done.push(end);},stopSources(){calls.push('stop');},dispose(){}},()=>{});
  let s=start(p);audio.startFromGesture(s,true,false);s=act(p,s,'finish');audio.observe(s,false);done[0]();
  s=advance(p,s,6);audio.observe(s,true);audio.observe(s,true);
  assert.deepEqual(calls,['opening-signature','singing-bowl-strike']);
  done[1]();assert.deepEqual(calls,['opening-signature','singing-bowl-strike','chime']);
  done[2]();audio.observe(s,true);assert.equal(calls.filter(id=>id==='chime').length,1);
  const next=confirm(p,s,'one');audio.observe(next,false);assert.equal(calls.at(-1),'singing-bowl-strike');

  const q=fixture(),queued=[],tails=[];
  const other=new V2AttentionAudio(q,{startSession(id,_missing,end){queued.push(id);tails.push(end);},playStageCue(id,end){queued.push(id);tails.push(end);},stopSources(){},dispose(){}},()=>{});
  let t=start(q);other.startFromGesture(t,true,false);t=act(q,t,'finish');other.observe(t,false);tails[0]();
  t=advance(q,t,6);other.observe(t,true);t=confirm(q,t,'one');other.observe(t,false);
  tails[1]();assert.deepEqual(queued,['opening-signature','singing-bowl-strike','singing-bowl-strike']);
});
test('YAS-P1-01b: image readiness activates once; resume at an already-ready step stays silent',()=>{
  const p=fixture(),calls=[];
  const audio=new V2AttentionAudio(p,{startSession(id,_missing,done){calls.push(id);done();},playStageCue(id,done){calls.push(id);done();},stopSources(){calls.push('stop');},dispose(){}},()=>{});
  let s=start(p);audio.startFromGesture(s,false,false);s=act(p,s,'finish');audio.observe(s,false);
  s=advance(p,s,6);audio.observe(s,false);assert.deepEqual(calls,[null,'singing-bowl-strike']);
  audio.observe(s,true);assert.equal(calls.filter(id=>id==='chime').length,1);
  audio.stop();audio.startFromGesture(s,false,true);audio.observe(s,true);
  assert.equal(calls.filter(id=>id==='chime').length,1);
});
test('AK07/4: legacy exit remains timed and old estimates unchanged, guided estimates explicitly exclude additional waits',()=>{
  const p=fixture();const legacy=structuredClone(p);delete legacy.nodes[0].timing.exit.steps;const a=inspectPracticeV2(legacy).report,b=inspectPracticeV2(p).report;assert.equal(a.hasGuidedExitWaits,false);assert.deepEqual(a.durationEstimate,b.durationEstimate);assert.deepEqual(b.durationEstimate,{minSec:81,typicalSec:101,maxSec:121});assert.match(privateDetailFacts(p,b).duration.note,/valós idő hosszabb/);assert.doesNotMatch(privateDetailFacts(legacy,a).duration.note??'',/valós idő hosszabb/);
  let s=finish(legacy);assert.equal(view(legacy,s).exitStep,null);assert.deepEqual(view(legacy,s).visiblePoseIds,['from']);assert.deepEqual(view(legacy,s).text.text,text('Összefoglaló'));s=advance(legacy,s,21);assert.equal(s.nodeId,'rest');
});
test('AK07/4: direct/unified JSON, immutable editor history and duplicated units preserve exact authored steps',()=>{
  const p=fixture();for(const payload of [p,{format:'yasuragi.authoring.v2',status:'draft',projectId:'test',practice:p,poseProposals:[]}]){const {parsed,validation}=inspectV2AuthoringStructure(JSON.parse(JSON.stringify(payload)));assert.equal(parsed.errors.length,0);assert.equal(validation.report.ok,true);assert.deepEqual(validation.script,p);}
  const h=freshV2EditorHistory(p,'hold');const changed=editV2EditorHistory(h,copy=>{const e=copy.nodes[0].timing.exit;e.steps[0].durationSec=9;e.durationSec=e.steps.reduce((sum,step)=>sum+step.durationSec,0);e.steps[1].text.mini='Új rövid instrukció.';});assert.equal(inspectPracticeV2(changed.script).report.ok,true);assert.deepEqual(undoV2EditorHistory(changed).script,p);assert.deepEqual(redoV2EditorHistory(undoV2EditorHistory(changed)).script,changed.script);
  const duplicate=applyV2StructureAction(p,'hold','duplicate');assert.equal(duplicate.ok,true,duplicate.error);assert.deepEqual(duplicate.script.nodes.find(n=>n.id===duplicate.selectedId).timing.exit,p.nodes[0].timing.exit);
  const kit=buildV2AuthoringKit([],[],'2026-12-07T10:00:00Z');assert.equal(kit.transitionContract.revision,'AK07/4');assert.match(kit.transitionContract.confirmation,/minimumideje után megáll az óra/);assert.equal(inspectPracticeV2(kit.examplePractice).report.ok,true);
});
test('AK07/4: one shared player clock and footer; distinct step art, loading gate, semantic scroll and editor preview',()=>{
  const player=read('src/features/yasuragi/components/YasuragiV2Player.tsx'),editor=read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx'),admin=read('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx'),css=read('src/features/yasuragi/styles/YasuragiV2Player.module.css');
  assert.match(player,/loadedExitImages\.has\(`\$\{exitImageKey\}\/\$\{id\}`\)/);assert.match(player,/setLoadedExitImages\(previous => previous\.has\(key\)/);assert.match(player,/exitStepWaiting \|\| !stepImagesReady/);assert.match(player,/state\.exitStepIndex !== exitStepIndex/);assert.match(player,/type: "advance_exit_step", nodeId: view\.nodeId, stepId: view\.exitStep\.id/);assert.match(player,/view\.text\?\.followupId, view\.exitStep\?\.id/);assert.match(player,/className=\{view\.exitStep \? styles\.exitPoseCaption/);assert.match(player,/view\.canAdvanceExitStep && stepImagesReady/);assert.match(player,/stepImagesFailed \? "Az átvezetés képe nem érhető el/);assert.equal((player.match(/className=\{styles\.finishButton\}/g)??[]).length,2);assert.equal((player.match(/\.setInterval\(/g)??[]).length,1);assert.match(css,/\.textStage > \.exitStepStatus \{ flex-shrink: 0/);
  assert.match(editor,/node\.timing\.exit\.steps\.map/);assert.match(editor,/item\.timing\.exit\.durationSec = item\.timing\.exit\.steps\.reduce/);assert.match(editor,/canSaveV2EditorScript\(/);assert.match(admin,/type: "advance_exit_step"/);assert.match(admin,/report\.hasGuidedExitWaits/);
});
