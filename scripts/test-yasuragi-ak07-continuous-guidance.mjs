import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';
import { createV2Session, reduceV2Session, viewV2Session } from '../src/features/yasuragi/lib/practice-v2-runtime.ts';
import { V2AttentionAudio, attentionBoundaryCue } from '../src/features/yasuragi/lib/practice-v2-attention-audio.ts';
import { advanceBrowserClock } from '../src/features/yasuragi/lib/practice-v2-browser-clock.ts';
import { buildV2AuthoringKit } from '../src/features/yasuragi/lib/practice-v2-authoring-kit.ts';
import { inspectV2AuthoringStructure } from '../src/features/yasuragi/lib/practice-v2-authoring-bridge.ts';
import { freshV2EditorHistory, editV2EditorHistory, undoV2EditorHistory, redoV2EditorHistory } from '../src/features/yasuragi/lib/practice-v2-editor-history.ts';
import { applyV2StructureAction } from '../src/features/yasuragi/lib/practice-v2-structure.ts';
import { convertV2UnitToSelfPaced } from '../src/features/yasuragi/lib/practice-v2-self-paced-editor.ts';
const text = label => ({full:`${label} teljes szöveg`,mini:`${label} rövid`});
const followup = (id,atLocalSec) => ({id,atLocalSec,text:text(id)});
const cue = (id,atLocalSec,attentionSound,extra={}) => ({id,atLocalSec,latestStartLocalSec:atLocalSec+1,minVisibleSec:5,maxVisibleSec:10,text:text(id),...(attentionSound===undefined?{}:{attentionSound}),...extra});
const fixture = () => ({format:'yasuragi.practice.v2',status:'draft',version:'ak07-3-test',practiceId:'ak07_3_test',title:'Technikai képernyőpróba',locale:'hu-HU',
  catalogue:{summaryShort:'Csak technikai próba, ne végezd a pózokat.',intensity:'gentle',primaryTimeOfDay:'anytime'},entry:{type:'direct',nextNodeId:'hold'},endNodeId:'END',nodes:[
    {id:'hold',type:'hold',name:'Első szakasz',poseId:'pose_a',alternatives:['pose_b'],timing:{mode:'fixed',durationSec:60},guidance:{t:text('T1'),tFollowups:[followup('T2',20),followup('T3',40),followup('T4',50)],cues:[cue('M1',10,true),cue('M2',30,false)]},nextNodeId:'rest'},
    {id:'rest',type:'hold',name:'Második szakasz',poseId:'pose_c',timing:{mode:'self_paced',maxActiveSec:40,typicalActiveSec:20,exit:{durationSec:8,text:text('EXIT')}},guidance:{t:text('Új T1'),tFollowups:[followup('Uj_T2',10)],cues:[]},nextNodeId:'END'}]});
const step = (p,s,event) => reduceV2Session(p,s,event);
const begin = p => step(p,createV2Session(p),{type:'start'});
function advance(p,s,seconds){for(let i=0;i<seconds;i++)s=step(p,s,{type:'tick',deltaMs:1000});return s;}
const view = (p,s) => viewV2Session(p,s).text;
const check = (p,s,kind,label,id) => {const t=view(p,s);assert.equal(t.kind,kind);assert.deepEqual(t.text,text(label));assert.equal(t.cueId??t.followupId,id);};
function bad(p,code){const r=inspectPracticeV2(p).report;assert.equal(r.ok,false);assert.ok(r.errors.some(e=>e.code===code),JSON.stringify(r.errors));}
function audioHarness(p){const calls=[];const errors=[];const engine={startSession(id,_missing,done){calls.push(['start',id]);done();},playStageCue(id,done){calls.push(['cue',id]);done();},stopSources(){calls.push(['stop']);},dispose(){calls.push(['dispose']);}};return {calls,errors,audio:new V2AttentionAudio(p,engine,e=>errors.push(e))};}

test('AK07/3: explicit T1 M1 T2 M2 T3 T4 progression, two independent text forms, no input mutation',()=>{
  const p=fixture(), before=JSON.stringify(p);assert.equal(inspectPracticeV2(p).report.ok,true);
  let s=begin(p);check(p,s,'T','T1',undefined);
  s=advance(p,s,10);check(p,s,'M','M1','M1');
  s=advance(p,s,10);check(p,s,'T','T2','T2');
  s=advance(p,s,10);check(p,s,'M','M2','M2');
  s=advance(p,s,10);check(p,s,'T','T3','T3');
  s=advance(p,s,10);check(p,s,'T','T4','T4');
  assert.equal(s.elapsedMs,50000);assert.equal(JSON.stringify(p),before);
});
test('AK07/3: T starts advance underneath an M; expiry exposes the latest due T and fractional ticks are exact',()=>{
  const p=fixture();p.nodes[0].guidance.tFollowups=[followup('T2',12),followup('T3',18)];let s=advance(p,begin(p),10);
  s=advance(p,s,9);check(p,s,'M','M1','M1');
  s=step(p,s,{type:'tick',deltaMs:999});check(p,s,'M','M1','M1');
  s=step(p,s,{type:'tick',deltaMs:1});check(p,s,'T','T3','T3');
});
test('AK07/3: omitted or empty followups retain legacy T fallback and unchanged route estimates',()=>{
  const p=fixture(),expected=inspectPracticeV2(p).report.durationEstimate;
  for(const field of [undefined,[]]){p.nodes[0].guidance.tFollowups=field;let s=advance(p,begin(p),20);check(p,s,'T','T1',undefined);assert.deepEqual(inspectPracticeV2(p).report.durationEstimate,expected);}
});
test('AK07/3: strict followup shape, unique IDs, ordered positive whole seconds and active-window bounds',()=>{
  const cases=[['T_FOLLOWUPS',g=>g.tFollowups=null],['T_FOLLOWUPS',g=>g.tFollowups=Array.from({length:241},(_,i)=>followup('t'+i,i+1))],['ID',g=>g.tFollowups[0].id=''],['DUPLICATE_T',g=>g.tFollowups[1].id=g.tFollowups[0].id],['T_ORDER',g=>g.tFollowups[1].atLocalSec=20],['T_ORDER',g=>g.tFollowups[1].atLocalSec=19],['INTEGER',g=>g.tFollowups[0].atLocalSec=0],['INTEGER',g=>g.tFollowups[0].atLocalSec=1.5],['T_OUT_OF_RANGE',g=>g.tFollowups[2].atLocalSec=60],['TEXT',g=>g.tFollowups[0].text.mini=' '],['TEXT',g=>g.tFollowups[0].text.mini='a'.repeat(601)],['UNKNOWN_FIELD',g=>g.tFollowups[0].poseIds=['pose_a']],['UNKNOWN_FIELD',g=>g.tFollowups[0].attentionSound=true],['UNKNOWN_FIELD',g=>g.tFollowups[0].url='/sound']];
  for(const [code,mutate] of cases){const p=fixture();mutate(p.nodes[0].guidance);bad(p,code);}
  const p=fixture();p.nodes[1].guidance.tFollowups[0].atLocalSec=40;bad(p,'T_OUT_OF_RANGE');
});
test('AK07/3: only boolean M attention markers; unsupported URL, audio object or hidden publish fields remain rejected',()=>{
  for(const v of ['true',1,null,{},[]]){const p=fixture();p.nodes[0].guidance.cues[0].attentionSound=v;bad(p,'ATTENTION_SOUND');}
  for(const key of ['sound','soundUrl','publish']){const p=fixture();p.nodes[0].guidance.cues[0][key]='yes';bad(p,'UNKNOWN_FIELD');}
  for(const v of [true,false,undefined]){const p=fixture();p.nodes[0].guidance.cues[0].attentionSound=v;assert.equal(inspectPracticeV2(p).report.ok,true);}
});
test('AK07/3: a skipped pose-scoped M does not delay a shared T or replay after a late guided switch',()=>{
  const p=fixture();p.nodes[0].guidance.cues[0].poseIds=['pose_b'];let s=advance(p,begin(p),20);check(p,s,'T','T2','T2');assert.equal(s.shownCueIds.length,0);
  const t={nodeId:'hold',fromPoseId:'pose_a',toPoseId:'pose_b'};s=step(p,s,{type:'request_hold_switch',transition:t});assert.equal(view(p,s),null);assert.equal(advance(p,s,15),s);
  const next=step(p,s,{type:'confirm_hold_switch',transition:t});check(p,next,'T','T2','T2');assert.equal(next.elapsedMs,20000);assert.equal(attentionBoundaryCue(p,s,next),null);
});
test('AK07/3: new scoped M can signal at a real confirmed switch, but only once',()=>{
  const p=fixture();p.nodes[0].guidance.cues[0].poseIds=['pose_b'];const {audio,calls}=audioHarness(p);let s=begin(p);audio.startFromGesture(s,true);s=advance(p,s,10);audio.observe(s);
  const t={nodeId:'hold',fromPoseId:'pose_a',toPoseId:'pose_b'};s=step(p,s,{type:'request_hold_switch',transition:t});audio.observe(s);s=step(p,s,{type:'confirm_hold_switch',transition:t});audio.observe(s);audio.observe(s);check(p,s,'M','M1','M1');
  assert.deepEqual(calls,[['start','opening-signature'],['cue','singing-bowl-strike'],['cue','chime']]);
  s=advance(p,s,10);audio.observe(s);check(p,s,'T','T2','T2');assert.equal(calls.length,3);
});
test('AK07/3: no audio on T change, M expiry, unmarked M, repeated render or elapsed seconds alone',()=>{
  const p=fixture(),{audio,calls}=audioHarness(p);let s=begin(p);audio.startFromGesture(s,true);audio.observe(s);s=advance(p,s,9);audio.observe(s);s=advance(p,s,1);audio.observe(s);audio.observe({...s});
  for(let i=0;i<45;i++){s=advance(p,s,1);audio.observe(s);}assert.deepEqual(calls,[['start','opening-signature'],['cue','chime']]);
});
test('AK07/3: pause, resume, mute and background suspension never repeat an old marked M',()=>{
  const p=fixture(),{audio,calls}=audioHarness(p);let s=begin(p);audio.startFromGesture(s,true);s=advance(p,s,10);audio.observe(s);
  s=step(p,s,{type:'pause',reason:'manual'});audio.observe(s);assert.equal(advance(p,s,10),s);check(p,s,'M','M1','M1');
  s=step(p,s,{type:'resume',reason:'manual'});audio.startFromGesture(s);audio.observe(s);assert.deepEqual(calls,[['start','opening-signature'],['cue','chime'],['stop'],['start',null]]);
  s=advanceBrowserClock(p,s,2501);audio.observe(s);assert.equal(s.localMs,10000);assert.deepEqual(calls.at(-1),['stop']);
  s=step(p,s,{type:'resume',reason:'background'});audio.startFromGesture(s);audio.observe(s);assert.deepEqual(calls.at(-1),['start',null]);s=advance(p,s,10);audio.observe(s);check(p,s,'T','T2','T2');
  audio.stop();s=advance(p,s,10);audio.observe(s);audio.startFromGesture(s);audio.observe(s);assert.deepEqual(calls.at(-1),['start',null]);
  assert.equal(calls.filter(c=>c[0]==='cue').length,1);
});
test('AK07/3: blocked, superseded or uncommitted M events never queue sound',()=>{
  const p=fixture();p.nodes[0].guidance.cues=[cue('silent',10,false,{minVisibleSec:10,maxVisibleSec:10}),cue('blocked',12,true,{latestStartLocalSec:12})];
  const {audio,calls}=audioHarness(p);let s=begin(p);audio.startFromGesture(s,true);s=advance(p,s,10);audio.observe(s);s=advance(p,s,10);audio.observe(s);assert.ok(!s.shownCueIds.includes('blocked'));assert.deepEqual(calls,[['start','opening-signature']]);
  const q=fixture();q.nodes[0].guidance.cues=[cue('brief',1,true,{latestStartLocalSec:1,minVisibleSec:1,maxVisibleSec:1})];const h=audioHarness(q);let t=begin(q);h.audio.startFromGesture(t,true);t=advanceBrowserClock(q,t,2000);h.audio.observe(t);assert.ok(t.shownCueIds.includes('brief'));assert.equal(t.visibleCue,null);assert.deepEqual(h.calls,[['start','opening-signature']]);
});
test('AK07/3: entry at 0s coalesces M with one boundary signal, exit and completion override T/M',()=>{
  const p=fixture();p.nodes[0].guidance.cues=[cue('initial',0,true)];const {audio,calls}=audioHarness(p);let s=begin(p);audio.startFromGesture(s,true);audio.observe(s);assert.equal(s.visibleCue.id,'initial');assert.deepEqual(calls,[['start','opening-signature']]);
  s=advance(p,s,60);audio.observe(s);check(p,s,'T','Új T1',undefined);s=advance(p,s,10);check(p,s,'T','Uj_T2','Uj_T2');
  s=step(p,s,{type:'finish'});audio.observe(s);check(p,s,'exit','EXIT',undefined);s=advance(p,s,7);assert.equal(s.phase,'exit');s=advance(p,s,1);audio.observe(s);assert.equal(s.phase,'completed');assert.deepEqual(calls,[['start','opening-signature'],['cue','bell-hit-root-chakra'],['cue','singing-bowl-strike'],['cue','singing-bowl-hit'],['stop']]);
});
test('AK07/3: direct/unified import preserves complete authored T/M; exported kit example uses the new fields',()=>{
  const p=fixture();for(const payload of [p,{format:'yasuragi.authoring.v2',status:'draft',projectId:'project_test',practice:p,poseProposals:[]}]){const {parsed,validation}=inspectV2AuthoringStructure(JSON.parse(JSON.stringify(payload)));assert.equal(parsed.errors.length,0);assert.equal(validation.report.ok,true);assert.deepEqual(validation.script,p);}
  const k=buildV2AuthoringKit([],[],'2026-12-07T08:00:00Z');assert.equal(k.guidanceContract.revision,'AK07/3');assert.equal(inspectPracticeV2(k.examplePractice).report.ok,true);assert.equal(k.examplePractice.nodes[0].guidance.cues[0].attentionSound,true);assert.equal(k.examplePractice.nodes[0].guidance.tFollowups.length,2);assert.equal(inspectV2AuthoringStructure(k.outputFormats.envelope).validation.report.ok,true);
});
test('AK07/3: optional local editing, undo, duplicate and timing conversion preserve authoring fields; invalid shortening fails closed',()=>{
  const p=fixture();const h=freshV2EditorHistory(p,'hold');const changed=editV2EditorHistory(h,copy=>{copy.nodes[0].guidance.tFollowups[0].text.mini='finomítás';copy.nodes[0].guidance.cues[0].attentionSound=false;});assert.deepEqual(undoV2EditorHistory(changed).script,p);assert.deepEqual(redoV2EditorHistory(undoV2EditorHistory(changed)).script,changed.script);
  const dup=applyV2StructureAction(p,'hold','duplicate');assert.equal(dup.ok,true);assert.deepEqual(dup.script.nodes.find(n=>n.id===dup.selectedId).guidance,p.nodes[0].guidance);
  const setup={maxActiveSec:60,typicalActiveSec:40,exitDurationSec:8,exitText:text('kilépés')};const conversionSource=structuredClone(p);conversionSource.nodes[1].timing={mode:'fixed',durationSec:60};const conv=convertV2UnitToSelfPaced(conversionSource,'hold',setup);assert.equal(conv.ok,true,conv.error);assert.deepEqual(conv.script.nodes[0].guidance,p.nodes[0].guidance);assert.equal(convertV2UnitToSelfPaced(conversionSource,'hold',{...setup,maxActiveSec:45}).ok,false);
});
test('AK07/3: view identity, local edit controls, private save gate and compact reader use the same contract',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');const player=read('src/features/yasuragi/components/YasuragiV2Player.tsx'),editor=read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx'),css=read('src/features/yasuragi/styles/YasuragiV2VisualEditor.module.css');
  assert.match(player,/view\.text\?\.cueId, view\.text\?\.followupId/);assert.match(player,/view\.text\?\.cueId \?\? view\.text\?\.followupId/);assert.match(player,/view\.text\.text\.mini : view\.text\.text\.full/);
  assert.match(editor,/T\/M · szerkesztői időrend/);assert.match(editor,/T-folytatás hozzáadása/);assert.match(editor,/checked=\{cue\.attentionSound === true\}/);assert.match(editor,/item\.guidance\.tFollowups/);assert.match(editor,/canSaveV2EditorScript\(/);assert.match(css,/\.fieldset \.attentionToggle\{[^}]*min-height:44px/);
});
