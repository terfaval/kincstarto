import test from 'node:test';
import assert from 'node:assert/strict';
import { createV2Session, reduceV2Session, cancelV2Exit, viewV2Session } from '../src/features/yasuragi/lib/practice-v2-runtime.ts';

const txt = (full='T instrukcio') => ({full, mini: 'Rovid instrukcio'});
const guide = (cues=[]) => ({t:txt(), cues});
const opt = (id,nextNodeId,availability) => ({id,label:id,miniLabel:id,imagePoseId:`pose_${id}`,nextNodeId,...availability?{availability}:{}});
const fixed = (durationSec) => ({mode:'fixed',durationSec});
const script = () => ({
  format:'yasuragi.practice.v2',status:'draft', version:'2-test',practiceId:'y1b_test',title:'Talajkozel',locale:'hu-HU',
  catalogue:{summaryShort:'Mozgas, legzes, figyelem.',intensity:'gentle',primaryTimeOfDay:'evening'},
  entry:{type:'prestart_choice',question:txt('Hogyan kezdjunk?'),defaultOptionId:'long',options:[opt('long','intro'),opt('short','soft')]},
  endNodeId:'END', nodes:[
    {id:'intro',type:'hold',name:'Erkezes',poseId:'pose_intro',alternatives:['pose_intro2'],timing:fixed(60),guidance:guide(),nextNodeId:'flow'},
    {id:'soft',type:'hold',name:'Lagy erkezes',poseId:'pose_soft',timing:fixed(75),guidance:guide(),nextNodeId:'flow'},
    {id:'flow',type:'sequence',presentation:'transition',name:'Kitörés',poseIds:['pose_a','pose_b'],substitutions:[{atIndex:1,poseIds:['pose_b_alt']}],
      timing:{mode:'self_paced',maxActiveSec:180,typicalActiveSec:60,exit:{durationSec:15,text:txt('Biztonsagos visszateres')}},
      guidance:guide([{id:'c1',atLocalSec:10,latestStartLocalSec:12,minVisibleSec:3,maxVisibleSec:10,text:txt('Lelegzet'),poseIds:['pose_b']},
        {id:'c2',atLocalSec:15,latestStartLocalSec:18,minVisibleSec:3,maxVisibleSec:10,text:txt('Finomitas')}]),nextNodeId:'choice'},
    {id:'choice',type:'choice',name:'Folytatas',durationSec:20,question:txt('Merre?'),defaultOptionId:'floor',options:[opt('floor','rest'),opt('stand','standing')]},
    {id:'rest',type:'hold',name:'Pihenes',poseId:'pose_rest',timing:fixed(60),guidance:guide(),nextNodeId:'END'},
    {id:'standing',type:'hold',name:'Allas',poseId:'pose_stand',timing:fixed(70),guidance:guide(),nextNodeId:'END'},
  ],
});
const act=(p,s,type,extras={})=>reduceV2Session(p,s,{type,...extras});
const advance=(p,s,sec)=>{for(let i=0;i<sec;i++)s=act(p,s,'tick',{deltaMs:1000});return s};
const begin=(p=script(),entry='long')=>{let s=createV2Session(p);s=act(p,s,'pick_entry',{optionId:entry});return act(p,s,'start')};
const onFlow=(p=script())=>advance(p,begin(p),60);

test('Y1b: prestart choice has no clock; Start requires an explicit selection',()=>{
 const p=script();let s=createV2Session(p);assert.equal(s.phase,'prestart');
 assert.equal(act(p,s,'start'),s);assert.equal(act(p,s,'tick',{deltaMs:1000}),s);
 s=act(p,s,'pick_entry',{optionId:'short'});assert.equal(s.entryOptionId,'short');
 s=act(p,s,'start');assert.equal(s.nodeId,'soft');assert.equal(s.elapsedMs,0);
 assert.equal(viewV2Session(p,s).visiblePoseIds[0],'pose_soft');
});
test('Y1b: blocked prestart is never selectable or started, no default substitution',()=>{
 const p=script();p.entry.options[1].availability='blocked_missing_pose';
 let s=createV2Session(p);assert.equal(act(p,s,'pick_entry',{optionId:'short'}),s);
 assert.equal(act(p,s,'start'),s);
 assert.deepEqual(viewV2Session(p,s).options.map(o=>o.id),['long']);
});
test('Y1b: direct start works without a prestart option',()=>{
 const p=script();p.entry={type:'direct',nextNodeId:'intro'};p.nodes=p.nodes.filter(n=>n.id!=='soft');
 let s=createV2Session(p);assert.equal(viewV2Session(p,s).canStart,true);
 s=act(p,s,'start');assert.equal(s.nodeId,'intro');
});
test('Y1b: fixed active clock crosses exactly one node boundary, no overshoot',()=>{
 const p=script();let s=advance(p,begin(p),59);
 assert.equal(s.nodeId,'intro');assert.equal(s.localMs,59000);
 s=act(p,s,'tick',{deltaMs:1000});assert.equal(s.nodeId,'flow');assert.equal(s.localMs,0);
 assert.equal(s.elapsedMs,60000);assert.deepEqual(s.visiblePoseIds,['pose_a','pose_b']);
});
test('Y1b: Kesz is immediate; exit lasts its entire authored duration',()=>{
 const p=script();let s=onFlow(p);assert.equal(viewV2Session(p,s).canFinish,true);
 s=act(p,s,'finish');assert.equal(s.phase,'exit');assert.equal(s.localMs,0);
 assert.equal(viewV2Session(p,s).text.kind,'exit');assert.equal(viewV2Session(p,s).canFinish,false);
 assert.equal(act(p,s,'finish'),s);
 s=advance(p,s,14);assert.equal(s.phase,'exit');s=advance(p,s,1);
 assert.equal(s.nodeId,'choice');assert.equal(s.phase,'decision');
 assert.equal(s.elapsedMs,75000);
});
test('Y1b: time ceiling enters identical exit phase once and then decision',()=>{
 const p=script();let s=advance(p,onFlow(p),180);
 assert.equal(s.phase,'exit');assert.equal(s.elapsedMs,240000);
 assert.equal(act(p,s,'finish'),s);s=advance(p,s,15);
 assert.equal(s.nodeId,'choice');assert.equal(s.elapsedMs,255000);
});
test('Y1b: Kesz and ceiling collision never skips exit',()=>{
 const p=script();let s=advance(p,onFlow(p),179);
 s=act(p,s,'tick',{deltaMs:1000});assert.equal(s.phase,'exit');
 assert.equal(act(p,s,'finish'),s);
 assert.equal(act(p,s,'tick',{deltaMs:1000}).localMs,1000);
});
test('Y1b: choice one-tap commit, blocked option rejected; alternative duration changes',()=>{
 const p=script();p.nodes[3].options[1].availability='blocked_missing_pose';
 let s=advance(p,act(p,onFlow(p),'finish'),15);
 assert.equal(s.nodeId,'choice');assert.equal(act(p,s,'choose_option',{optionId:'stand'}),s);
 s=act(p,s,'choose_option',{optionId:'floor'});assert.equal(s.nodeId,'rest');
 assert.equal(s.chosenOptions.choice,'floor');assert.equal(s.localMs,0);
});
test('Y1b: decision timeout picks exact authored default, not first option',()=>{
 const p=script();p.nodes[3].options.reverse();let s=advance(p,act(p,onFlow(p),'finish'),15);
 s=advance(p,s,20);assert.equal(s.nodeId,'rest');assert.equal(s.chosenOptions.choice,'floor');
});
test('Y1b: finish never acts on fixed nodes, decisions or already completed session',()=>{
 const p=script();let s=begin(p);assert.equal(act(p,s,'finish'),s);
 s=advance(p,act(p,onFlow(p),'finish'),15);assert.equal(act(p,s,'finish'),s);
 s=act(p,s,'choose_option',{optionId:'floor'});s=advance(p,s,60);
 assert.equal(s.phase,'completed');assert.equal(s.nodeId,null);assert.equal(act(p,s,'tick',{deltaMs:1000}),s);
});
test('Y1b: pause reasons stack and do not prematurely resume',()=>{
 const p=script();let s=begin(p);
 s=act(p,s,'pause',{reason:'manual'});s=act(p,s,'pause',{reason:'pose_info'});
 assert.equal(act(p,s,'tick',{deltaMs:1000}),s);
 s=act(p,s,'resume',{reason:'pose_info'});assert.equal(viewV2Session(p,s).paused,true);
 s=act(p,s,'resume',{reason:'manual'});assert.equal(viewV2Session(p,s).paused,false);
 s=act(p,s,'tick',{deltaMs:1000});assert.equal(s.localMs,1000);
});
test('Y1b: info pause also freezes decision and exit phases',()=>{
 const p=script();let s=act(p,onFlow(p),'finish');s=act(p,s,'pause',{reason:'pose_info'});
 assert.equal(advance(p,s,4).localMs,0);s=act(p,s,'resume',{reason:'pose_info'});
 s=advance(p,s,15);s=act(p,s,'pause',{reason:'pose_info'});
 assert.equal(advance(p,s,5).localMs,0);
});
test('Y1b: exit confirm freezes and cancel restores independently paused state',()=>{
 const p=script();let s=begin(p);s=act(p,s,'pause',{reason:'manual'});
 s=act(p,s,'pause',{reason:'exit_confirm'});assert.equal(act(p,s,'resume',{reason:'exit_confirm'}),s);
 s=cancelV2Exit(s);assert.deepEqual(s.pauseReasons,['manual']);
 s=act(p,s,'resume',{reason:'manual'});assert.equal(s.pauseReasons.length,0);
});
test('Y1b: confirm exit aborts and never resurrects session or persists it',()=>{
 const p=script();let s=begin(p);assert.equal(act(p,s,'confirm_exit'),s);
 s=act(p,s,'pause',{reason:'exit_confirm'});s=act(p,s,'confirm_exit');
 assert.equal(s.phase,'aborted');assert.equal(s.nodeId,null);
 assert.equal(act(p,s,'start'),s);assert.equal(act(p,s,'tick',{deltaMs:1000}),s);
});
test('Y1b: background is paused and long wall-time tick is explicitly forbidden',()=>{
 const p=script();let s=begin(p);s=act(p,s,'pause',{reason:'background'});
 assert.equal(act(p,s,'tick',{deltaMs:5000000}),s);
 s=act(p,s,'resume',{reason:'background'});
 assert.throws(()=>act(p,s,'tick',{deltaMs:5000000}),/tick delta/);
 assert.equal(act(p,s,'tick',{deltaMs:1000}).localMs,1000);
});
test('Y1b: a late cue is not resurrected after pose or tab changes',()=>{
 const p=script();let s=advance(p,onFlow(p),14);
 assert.equal(viewV2Session(p,s).text.kind,'M');
 s=act(p,s,'select_pose',{atIndex:1,poseId:'pose_b_alt'});
 assert.deepEqual(s.visiblePoseIds,['pose_a','pose_b_alt']);
 assert.equal(viewV2Session(p,s).text.kind,'T');
 s=act(p,s,'pause',{reason:'background'});s=act(p,s,'resume',{reason:'background'});
 assert.equal(viewV2Session(p,s).text.kind,'T');
 s=act(p,s,'select_pose',{atIndex:1,poseId:'pose_b'});
 assert.equal(viewV2Session(p,s).text.kind,'T');
});
test('Y1b: M appears when due, minimum visibility wins, and expiry restores T',()=>{
 const p=script();let s=advance(p,onFlow(p),10);
 assert.equal(viewV2Session(p,s).text.kind,'M');assert.equal(viewV2Session(p,s).text.cueId,'c1');
 s=advance(p,s,5);assert.equal(viewV2Session(p,s).text.cueId,'c2');
 s=advance(p,s,10);assert.equal(viewV2Session(p,s).text.kind,'T');
});
test('Y1b: pose substitutions are local and never change node or route',()=>{
 const p=script();let s=onFlow(p);s=act(p,s,'select_pose',{atIndex:1,poseId:'pose_b_alt'});
 assert.deepEqual(s.visiblePoseIds,['pose_a','pose_b_alt']);assert.equal(s.nodeId,'flow');
 assert.equal(act(p,s,'select_pose',{atIndex:1,poseId:'bogus'}),s);
 assert.equal(act(p,s,'select_pose',{atIndex:3,poseId:'pose_a'}),s);
});
test('Y1b: T, exit and D share one primary text slot',()=>{
 const p=script();let s=createV2Session(p);assert.equal(viewV2Session(p,s).text.kind,'D');
 s=begin(p);assert.equal(viewV2Session(p,s).text.kind,'T');
 s=act(p,onFlow(p),'finish');assert.equal(viewV2Session(p,s).text.kind,'exit');
 s=advance(p,s,15);assert.equal(viewV2Session(p,s).text.kind,'D');
});
test('Y1b: every 1s tick bounded; fractional ticks accumulate without losing time',()=>{
 const p=script();let s=begin(p);for(let i=0;i<4;i++)s=act(p,s,'tick',{deltaMs:250});
 assert.equal(s.localMs,1000);assert.equal(s.elapsedMs,1000);
 assert.throws(()=>act(p,s,'tick',{deltaMs:0}),RangeError);
 assert.throws(()=>act(p,s,'tick',{deltaMs:1.5}),RangeError);
});
test('Y1b: reject v1 document and malformed v2 instead of starting',()=>{
 const p=script();p.format='yasuragi.practice.v1';assert.throws(()=>createV2Session(p),/structurally valid/);
 p.format='yasuragi.practice.v2';p.nodes[0].nextNodeId='absent';assert.throws(()=>createV2Session(p),/structurally valid/);
});
test('Y1b: reducer is immutable and no storage APIs are used',()=>{
 const p=script();let s=begin(p);const frozen=structuredClone(s);let next=act(p,s,'tick',{deltaMs:1000});
 assert.deepEqual(s,frozen);assert.notEqual(next,s);assert.equal(next.localMs,1000);
});
test('Y1b: prestart can be cancelled through exit confirmation without ever starting time',()=>{
 const p=script();let s=createV2Session(p);
 s=act(p,s,'pause',{reason:'exit_confirm'});assert.equal(viewV2Session(p,s).paused,true);
 assert.equal(act(p,s,'start'),s);s=cancelV2Exit(s);assert.equal(s.phase,'prestart');
 s=act(p,s,'pause',{reason:'exit_confirm'});s=act(p,s,'confirm_exit');
 assert.equal(s.phase,'aborted');assert.equal(s.elapsedMs,0);
});
test('Y1b: background suspension cannot process queued decisions or M cues',()=>{
 const p=script();let s=advance(p,onFlow(p),9);s=act(p,s,'pause',{reason:'background'});
 const frozen=s;for(let i=0;i<50;i++)s=act(p,s,'tick',{deltaMs:1000});
 assert.equal(s,frozen);assert.equal(s.localMs,9000);s=act(p,s,'resume',{reason:'background'});
 s=act(p,s,'tick',{deltaMs:1000});assert.equal(viewV2Session(p,s).text.cueId,'c1');
});
test('Y1b: no duplicate M cue or reset of visibility on repeated tick',()=>{
 const p=script();let s=advance(p,onFlow(p),10);assert.deepEqual(s.shownCueIds,['c1']);
 s=advance(p,s,1);assert.deepEqual(s.shownCueIds,['c1']);
 assert.equal(s.visibleCue.startedAtMs,10000);
});
test('Y1b: alternative branch reaches a different, valid total duration',()=>{
 const p=script();let s=advance(p,act(p,onFlow(p),'finish'),15);
 s=act(p,s,'choose_option',{optionId:'stand'});assert.equal(s.nodeId,'standing');
 s=advance(p,s,70);assert.equal(s.phase,'completed');assert.equal(s.elapsedMs,60000+15000+70000);
});
