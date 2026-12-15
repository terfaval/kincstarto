import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CUSTOM_CUES } from '../../src/features/meditations/lib/custom-meditation-types.ts';
import { createValidatedPlaybackMachine } from '../../src/features/tamayura/lib/player-machine.ts';
import { compileFreeSession, FREE_SESSION_SCHEMA } from '../../src/features/tamayura/lib/free-session-core.ts';
import { resolveValidatedSession, definitionContentSha256, SESSION_SCHEMA } from '../../src/features/tamayura/lib/session-resolution-core.ts';
import { inspectPlaybackSemantics, summarizePlayback } from '../../src/features/tamayura/lib/playback-plan-core.ts';
const cues=CUSTOM_CUES.map(c=>c.id);
const catalogue={cueIds:cues,openingAvailable:true,backgroundAssetIds:['pad_neutral_loop_01']};
const fixture=n=>JSON.parse(readFileSync(new URL(`./fixtures/tamayura/${n}.test-only.json`,import.meta.url),'utf8'));
const find=(p,id)=>p.nodes.find(n=>n.id===id);
async function authored(name='metta',preferences={}){
 const d=fixture(name), revision={revision:1,definitionSha256:await definitionContentSha256(d)};
 const r=resolveValidatedSession(d,{schema:SESSION_SCHEMA,meditationId:d.identity.id,meditationRevision:1,definitionSha256:revision.definitionSha256,preferences},revision,cues);
 assert.equal(r.ok,true,JSON.stringify(r.issues));return r.plan;
}
// Explicit confirmed-intro regression cases still exercise the older opt-in behavior.
async function confirmedMetta(preferences={}) {
 const p=await authored('metta',{difficultRecipient:'offer-at-entry',...preferences});
 for(const n of p.nodes)if(n.intro?.advance==='guided'){n.intro.advance='confirm';delete n.intro.visibilitySeconds;}
 return p;
}
function free(options={}){return compileFreeSession({schema:FREE_SESSION_SCHEMA,title:'Szabad',stages:[{title:'Első',durationSec:15,cueId:'bells',repeats:8,persistentText:'Rāma'},{title:'Második',durationSec:20,cueId:null,repeats:1}],openingCue:true,backgroundAssetId:'pad_neutral_loop_01',clock:'exact',...options});}
const runControls=new Set(['pause','hidden','exit','endEarly','backgroundFailed','audioFinished']);
function driver(plan){
 assert.deepEqual(inspectPlaybackSemantics(plan,catalogue),[]);
 const m=createValidatedPlaybackMachine(plan);let s=m.initialState(), now=0;const effects=[];
 const send=(type,delta=0,extra={})=>{now+=delta;return raw({type,nowMs:now,...(runControls.has(type)?{run:s.run}:{token:s.token}),...extra});};
 function raw(a){const before=JSON.stringify(s),previous=s,r=m.reduce(s,a);assert.equal(JSON.stringify(previous),before,'reducer mutated previous state');s=r.state;effects.push(...r.effects);return r;}
 const ack=(outcome='complete',delta=0,token=s.pendingCues.at(-1))=>{assert.ok(s.pendingCues.includes(token));return send('cueResult',delta,{cueToken:token,outcome});};
 return {m,get s(){return s;},get v(){return m.view(s);},get now(){return now;},effects,send,raw,ack};
}
function noSoundIntro(d){while(d.s.pendingCues.length)d.ack();if(d.s.phase==='intro'){assert.equal(d.v.confirm,true);d.send('confirm');}else assert.equal(d.s.phase,'practice');}
function reach(d,id){for(let i=0;i<200;i++){if(d.s.nodeId===id)return;step(d);}assert.fail(`did not reach ${id}`);}
// Deliberately use exact authored boundaries, independent of production timers.
function step(d,chooseTarget){
 const s=d.s,n=s.nodeId?find(d.plan,s.nodeId):null;
 if(s.pendingCues.length){d.ack();return;}
 if(s.phase==='finishing'){d.send('audioFinished');return;}
 if(s.phase==='idle'){d.send('start');return;}
 if(d.v.choices.length){d.send('choose',1000,{target:chooseTarget??d.v.choices[0].target});return;}
 if(d.v.confirm){d.send('confirm',1000);return;}
 if(s.phase==='intro'){d.send('tick',n.intro.visibilitySeconds*1000-s.phaseMs);return;}
 if(s.phase==='event'){const e=n.events[s.activeEvent];d.send('tick',e.visibilitySeconds*1000-s.phaseMs);return;}
 if(s.phase==='practice'){
  const p=n.practice;if(p.mode==='selfPaced'){d.send('advance',1000);return;}
  if(p.mode==='sequence'){const item=p.items[s.sequenceIndex%p.items.length];d.send('tick',item.seconds*1000);return;}
  const boundary=n.events[s.nextEvent]?.offsetSeconds??p.durationSeconds;d.send('tick',boundary*1000-s.practiceMs);return;
 }
 assert.fail(`unexpected ${s.phase}`);
}
function using(plan){return Object.assign(driver(plan),{plan});}
function allPaths(plan,id=plan.entryNodeId,head=[]){const n=find(plan,id),path=[...head,id];return n.choices.length?n.choices.flatMap(c=>allPaths(plan,c.target,path)):n.next?allPaths(plan,n.next,path):[path];}
function runPath(plan,path){const d=using(plan);const observed=[];let last=null;for(let i=0;i<1000;i++){
 if(d.s.nodeId&&d.s.nodeId!==last){last=d.s.nodeId;observed.push(last);}
 if(d.s.phase==='finished'){assert.deepEqual(observed,path);assert.equal(d.s.completion,'normal');assert.deepEqual(d.s.pendingCues,[]);assert.equal(d.s.backgroundActive,false);const nominal=path.reduce((sum,id)=>sum+(find(plan,id).practice.durationSeconds??0)*1000,0);const selfPaced=path.filter(id=>find(plan,id).practice.mode==='selfPaced').length*1000;assert.equal(d.s.totalPracticeMs,nominal+selfPaced);return d;}
 const next=path[path.indexOf(d.s.nodeId)+1];step(d,next);
 }assert.fail('path did not finish');}

test('opening and eight full end-cue repeats overlap practice; final drain separate',()=>{
 const d=using(free());d.send('start');assert.equal(d.s.phase,'practice');assert.deepEqual(d.effects.map(e=>e.type),['unlock','startBackground','playCue']);
 const opening=d.s.pendingCues[0];d.send('tick',5000);assert.equal(d.s.totalPracticeMs,5000);d.ack('complete',0,opening);assert.equal(d.s.nodeId,'stage-1');assert.equal(d.v.panels[0].lines[0],'Rāma');d.send('tick',9999);assert.equal(d.v.clock.remainingMs,1);d.send('tick',1);assert.equal(d.s.nodeId,'stage-2');assert.equal(d.effects.filter(e=>e.type==='playCue').at(-1).repeat,8);const end=d.s.pendingCues[0];d.send('tick',20000);assert.equal(d.s.phase,'finishing');assert.equal(d.s.totalPracticeMs,35000);assert.equal(d.s.sessionMs,35000);assert.equal(d.s.completion,'normal');assert.equal(d.effects.at(-1).type,'finishAudio');d.ack('complete',0,end);assert.equal(d.s.phase,'finishing');d.send('audioFinished');assert.equal(d.s.phase,'finished');assert.equal(d.effects.at(-1).type,'stopAudio');
});
test('no background or opening on silent free plan; plan and view copies cannot mutate machine',()=>{const p=free({openingCue:false,backgroundAssetId:null});const d=using(p);p.nodes[0].persistentContent.lines[0]='changed';d.send('start');assert.deepEqual(d.effects,[{type:'unlock'}]);assert.equal(d.v.panels[0].lines[0],'Rāma');d.v.panels[0].lines[0]='mutated';assert.equal(d.v.panels[0].lines[0],'Rāma');});
test('manual pause accounts observed foreground time; hidden freezes; explicit resume; stale ticks ignored',()=>{
 const d=using(free({openingCue:false,backgroundAssetId:null}));d.send('start');d.send('tick',1250);const old=d.s.token;d.send('pause',250);assert.equal(d.s.practiceMs,1500);d.send('tick',60000);assert.equal(d.s.practiceMs,1500);assert.equal(d.s.sessionMs,1500);d.send('resume');assert.equal(d.s.paused,false);d.raw({type:'tick',token:old,nowMs:d.now+300});assert.equal(d.s.practiceMs,1500);d.send('tick',500);d.send('hidden',500000);assert.equal(d.s.practiceMs,2000);assert.equal(d.s.pauseReason,'hidden');d.send('resume',60000);d.send('tick',13000);assert.equal(d.s.nodeId,'stage-2');assert.equal(d.s.totalPracticeMs,15000);assert.equal(d.s.sessionMs,15000);
});
test('clock is monotonic, drift within hold is accounted exactly, long tick stops at one boundary',()=>{const d=using(free({openingCue:false,backgroundAssetId:null}));d.send('start');for(const dt of [103,897,1234,3766])d.send('tick',dt);assert.equal(d.s.practiceMs,6000);const before=d.s;d.raw({type:'tick',token:d.s.token,nowMs:d.now-1});assert.equal(d.s,before);d.raw({type:'tick',token:d.s.token,nowMs:NaN});assert.equal(d.s,before);d.send('tick',1000000);assert.equal(d.s.nodeId,'stage-2');assert.equal(d.s.practiceMs,0);assert.equal(d.s.totalPracticeMs,15000);assert.equal(d.effects.filter(e=>e.type==='playCue').length,1);});
test('pause during opening tail freezes practice; restart invalidates old timer, cue and run commands',()=>{const d=using(free());d.send('start');const oldCue=d.s.pendingCues[0],oldRun=d.s.run,oldToken=d.s.token;d.send('pause',100);d.ack('complete',200);assert.equal(d.s.phase,'practice');assert.equal(d.s.paused,true);d.send('resume',500);assert.equal(d.s.nodeId,'stage-1');assert.equal(d.s.practiceMs,100);d.send('restart');assert.equal(d.s.phase,'practice');assert.notEqual(d.s.pendingCues[0],oldCue);const current=d.s;d.raw({type:'cueResult',cueToken:oldCue,outcome:'complete',nowMs:d.now});d.raw({type:'tick',token:oldToken,nowMs:d.now});d.raw({type:'hidden',run:oldRun,nowMs:d.now});assert.equal(d.s,current);});
test('opening and end cue failures warn without extra confirmation; direct exit always works',()=>{const d=using(free());d.send('start');d.ack('failed');assert.equal(d.v.audioWarning,true);assert.equal(d.v.confirm,false);d.send('tick',15000);assert.equal(d.s.nodeId,'stage-2');d.ack('failed');assert.equal(d.v.confirm,false);d.send('hidden');d.send('exit');assert.equal(d.s.phase,'exited');assert.equal(d.effects.at(-1).type,'stopAudio');});
test('background failure is isolated, no change to practice clock or cue',()=>{const d=using(free());d.send('start');const cue=d.s.pendingCues.at(-1);d.send('backgroundFailed',1000);assert.equal(d.s.backgroundActive,false);assert.equal(d.s.audioWarning,true);assert.equal(d.s.pendingCues.at(-1),cue);d.ack();assert.equal(d.s.nodeId,'stage-1');assert.equal(d.s.practiceMs,0);});
test('setting includes first confirmed instruction, one click starts arrival; later required intro remains',async()=>{const d=using(await confirmedMetta());assert.equal(d.s.phase,'idle');assert.equal(d.v.panels.length,2);assert.match(d.v.panels[0].lines[0],/Ülj/);assert.match(d.v.panels[1].lines[0],/Érzékeld/);d.send('tick',30000);assert.equal(d.s.totalPracticeMs,0);const token=d.s.token;d.send('start');assert.equal(d.s.phase,'practice');assert.equal(d.s.nodeId,'arrival');assert.equal(d.v.confirm,false);assert.match(d.v.panels[0].lines[0],/Érzékeld/);d.raw({type:'start',token,nowMs:d.now});assert.equal(d.s.nodeId,'arrival');d.send('tick',120000);assert.equal(d.s.nodeId,'self');assert.equal(d.s.phase,'intro');assert.equal(d.v.confirm,true);const old=d.s.token;d.send('confirm',5000);assert.equal(d.s.phase,'practice');assert.notEqual(d.s.token,old);d.raw({type:'confirm',token:old,nowMs:d.now});assert.equal(d.s.nodeId,'self');assert.equal(d.s.totalPracticeMs,120000);});
test('metta dual and single intro, anchor only, reminder order and return; optional event runs practice clock',async()=>{for(const display of ['single','dual']){const d=using(await confirmedMetta({display}));reach(d,'self');while(d.s.pendingCues.length)d.ack();assert.deepEqual(d.v.panels.map(p=>p.role),display==='dual'?['guidance','anchor']:['guidance']);d.send('confirm');assert.deepEqual(d.v.panels.map(p=>p.role),['anchor']);assert.equal(d.v.layout,'single');d.send('tick',90000);assert.equal(d.s.phase,'event');assert.deepEqual(d.v.panels.map(p=>p.role),display==='dual'?['anchor','guidance']:['guidance']);if(d.s.pendingCues.length)d.ack();d.send('tick',12000);assert.equal(d.s.phase,'practice');assert.equal(d.s.practiceMs,102000);assert.deepEqual(d.v.panels.map(p=>p.role),['anchor']);}});
test('required text reminder pauses until read, not until cue ends; tail continues',async()=>{const p=await confirmedMetta();const e=find(p,'self').events[0];Object.assign(e,{required:true,pausePracticeClock:true,advance:'confirm'});delete e.visibilitySeconds;const d=using(p);reach(d,'self');noSoundIntro(d);d.send('tick',90000);assert.equal(d.s.phase,'event');assert.equal(d.v.confirm,true);const token=d.s.pendingCues.at(-1);d.send('tick',99999);assert.equal(d.s.practiceMs,90000);d.send('confirm');assert.equal(d.s.phase,'practice');assert.ok(d.s.pendingCues.includes(token));d.send('tick',90000);assert.equal(d.s.nodeId,'friendly');d.ack('complete',0,token);assert.equal(d.s.nodeId,'friendly');});
test('optional paused reminder uses active reading duration; pause freezes reminder timer; no double cue',async()=>{const p=await confirmedMetta();find(p,'self').events[0].pausePracticeClock=true;const d=using(p);reach(d,'self');noSoundIntro(d);d.send('tick',90000);d.ack();d.send('tick',4000);d.send('pause');d.send('resume',20000);d.send('tick',8000);assert.equal(d.s.phase,'practice');assert.equal(d.s.practiceMs,90000);d.send('tick',90000);assert.equal(d.s.nodeId,'friendly');});
test('required cue-only reminder never blocks next boundary and survives it',async()=>{const p=await confirmedMetta();const e=find(p,'self').events[0];delete e.text;delete e.visibilitySeconds;e.required=true;e.offsetSeconds=179;const d=using(p);reach(d,'self');noSoundIntro(d);d.send('tick',179000);assert.equal(d.s.phase,'practice');const token=d.s.pendingCues.at(-1);d.send('tick',1000);assert.equal(d.s.nodeId,'friendly');assert.ok(d.s.pendingCues.includes(token));d.ack('failed',0,token);assert.equal(d.v.audioWarning,true);assert.equal(d.s.nodeId,'friendly');});
test('optional cue-only failure reports warning, does not stop or rewind practice',async()=>{const p=await confirmedMetta();const e=find(p,'self').events[0];delete e.text;delete e.visibilitySeconds;const d=using(p);reach(d,'self');noSoundIntro(d);d.send('tick',90000);assert.equal(d.s.phase,'practice');d.send('tick',1000);d.ack('failed');assert.equal(d.s.practiceMs,91000);assert.equal(d.v.audioWarning,true);});
test('auto intro uses separate reading time, late tick never advances through unseen practice',async()=>{const p=await confirmedMetta();const n=find(p,'arrival');n.intro.advance='auto';n.intro.visibilitySeconds=3;const d=using(p);reach(d,'arrival');while(d.s.pendingCues.length)d.ack();d.send('tick',100000);assert.equal(d.s.phase,'practice');assert.equal(d.s.practiceMs,0);});
test('auto intro audio failure does not delay authored reading or create confirmation',async()=>{const p=await confirmedMetta();const n=find(p,'arrival');n.intro.advance='auto';n.intro.visibilitySeconds=3;n.intro.cue={cueId:'bells',repeat:1};const d=using(p);reach(d,'arrival');d.ack('failed');assert.equal(d.v.audioWarning,true);assert.equal(d.v.confirm,false);d.send('tick',3000);assert.equal(d.s.phase,'practice');assert.equal(d.s.practiceMs,0);});
test('automatic sequence displays every item; no manual advance, pause/restart and long gaps safe',async()=>{const d=using(await authored('breath-count'));reach(d,'guided-count');noSoundIntro(d);assert.equal(d.v.advanceLabel,null);assert.equal(d.v.panels[0].lines[0],'1');d.send('tick',20000);assert.equal(d.v.panels[0].lines[0],'2');assert.equal(d.s.practiceMs,6000);d.send('pause');d.send('resume',60000);for(let n=3;n<=10;n++){d.send('tick',6000);assert.equal(d.v.panels[0].lines[0],String(n));}d.send('tick',6000);assert.equal(d.s.nodeId,'initiation');assert.equal(d.s.totalPracticeMs,60000);});
test('self-paced choices are available at the question, no estimate deadline or redundant dwell/advance',async()=>{const d=using(await authored('analytical'));reach(d,'question');noSoundIntro(d);assert.equal(d.v.advanceLabel,null);assert.equal(d.v.clock,null);assert.equal(d.v.choices.length,2);d.send('tick',10000000);assert.equal(d.s.nodeId,'question');const before=d.s;d.send('choose',0,{target:'missing'});assert.equal(d.s,before);const target=d.v.choices[1].target;d.send('choose',0,{target});assert.equal(d.s.nodeId,target);assert.equal(d.s.practiceMs,0);});
test('before-practice choice is confirmation, not auto/default; double click rejected',async()=>{const d=using(await confirmedMetta());reach(d,'difficult-choice');while(d.s.pendingCues.length)d.ack();assert.equal(d.v.confirm,false);assert.equal(d.v.choices.length,2);const token=d.s.token,target=d.v.choices[1].target;d.send('tick',100000);assert.equal(d.s.nodeId,'difficult-choice');d.send('choose',0,{target});assert.equal(d.s.nodeId,target);d.raw({type:'choose',target,token,nowMs:d.now});assert.equal(d.s.nodeId,target);});
test('early advance cancels pending optional events; author closure and direct exit remain separate',async()=>{const p=await confirmedMetta();find(p,'self').practice.allowEarlyAdvance=true;p.durationSummary=summarizePlayback(p.nodes,p.entryNodeId);const d=using(p);reach(d,'self');noSoundIntro(d);d.send('advance',1000);assert.equal(d.s.nodeId,'friendly');assert.equal(d.s.totalPracticeMs,121000);d.send('hidden');d.send('endEarly');assert.equal(d.s.nodeId,p.earlyClosureNodeId);assert.equal(d.s.phase,'closure');assert.equal(d.s.paused,false);while(d.s.pendingCues.length)d.ack();d.send('confirm');if(d.s.phase==='finishing')d.send('audioFinished');assert.equal(d.s.completion,'early');assert.equal(d.s.phase,'finished');});
test('early exit never emits an unseen event; exit ignores a stale phase within same run but not old runs',async()=>{const d=using(await confirmedMetta());reach(d,'self');noSoundIntro(d);const run=d.s.run;const count=d.effects.filter(e=>e.type==='playCue').length;d.send('endEarly',100000);assert.equal(d.s.phase,'closure');assert.ok(d.effects.filter(e=>e.type==='playCue').length<=count+1);d.raw({type:'exit',run,nowMs:d.now});assert.equal(d.s.phase,'exited');const before=d.s;d.raw({type:'tick',token:d.s.token-1,nowMs:d.now});assert.equal(d.s,before);});
test('clock view hidden by default, exact/subtle only during bounded practice, no estimate countdown',async()=>{for(const clock of ['hidden','subtle','exact']){const p=await authored('japa');p.presentation.clock=clock;const d=using(p);reach(d,'voiced');noSoundIntro(d);assert.equal(d.v.clock?.mode??'hidden',clock);reach(d,'mala');noSoundIntro(d);assert.equal(d.v.clock,null);assert.ok(d.v.advanceLabel);}});
for(const name of ['breath-count','wang','shikantaza','zuowang','metta','japa','analytical','body-scan','defusion','sensory'])test(`runtime all default paths: ${name}`,async()=>{const p=await authored(name),copy=JSON.stringify(p);for(const path of allPaths(p))runPath(p,path);assert.equal(JSON.stringify(p),copy);});
function* combinations(prefs,values={}){
 const key=Object.keys(prefs).find(k=>!Object.hasOwn(values,k)&&Object.keys(prefs[k].appliesWhen??{}).every(dep=>Object.hasOwn(values,dep)));
 if(!key){yield Object.fromEntries(Object.entries(values).filter(([,v])=>v!==null));return;}
 const p=prefs[key],active=Object.entries(p.appliesWhen??{}).every(([dep,allowed])=>allowed.includes(values[dep]));
 for(const v of active?p.allowed:[null])yield* combinations(prefs,{...values,[key]:v});
}
test('all 948 finite configurations and 1236 normal paths execute to completion on the same machine',async()=>{
 let count=0,paths=0;
 for(const name of ['breath-count','wang','shikantaza','zuowang','metta','japa','analytical','body-scan','defusion','sensory']){
  const d=fixture(name),revision={revision:1,definitionSha256:await definitionContentSha256(d)};
  for(const preferences of combinations(d.preferences)){
   const customPhraseForms=preferences.phraseSet==='custom'?{self:['Legyek békében.'],singular:['Légy békében.'],plural:['Legyenek békében.'],universal:['Legyen minden élőlény békében.']}:undefined;
   const result=resolveValidatedSession(d,{schema:SESSION_SCHEMA,meditationId:d.identity.id,meditationRevision:1,definitionSha256:revision.definitionSha256,preferences,...(customPhraseForms?{customPhraseForms}:{})},revision,cues);
   assert.equal(result.ok,true,JSON.stringify(result.issues));count++;
   for(const path of allPaths(result.plan)){runPath(result.plan,path);paths++;}
  }
 }
 assert.equal(count,948);assert.equal(paths,1236);
});
test('sequence repeats use authored per-item durations, never skip a repeat or offer a count button',async()=>{
 const p=await authored('breath-count');const n=find(p,'guided-count');n.practice.items=[{text:'A',seconds:2},{text:'B',seconds:4}];n.practice.repeatCount=10;n.practice.durationSeconds=60;
 const d=using(p);reach(d,'guided-count');noSoundIntro(d);
 for(let i=0;i<20;i++){assert.equal(d.v.panels[0].lines[0],i%2?'B':'A');assert.equal(d.v.advanceLabel,null);d.send('tick',i%2?4000:2000);}
 assert.equal(d.s.nodeId,'initiation');assert.equal(d.s.totalPracticeMs,60000);
});
test('optional event expiry at next offset triggers exactly one next event without cutting previous sound',async()=>{const p=await confirmedMetta();const n=find(p,'self');n.events.push({...n.events[0],id:'second-reminder',offsetSeconds:102,text:'Második.'});const d=using(p);reach(d,'self');noSoundIntro(d);d.send('tick',90000);const cue=d.s.pendingCues.at(-1);d.send('tick',12000);assert.equal(d.s.phase,'event');assert.equal(n.events[d.s.activeEvent].id,'second-reminder');assert.equal(d.s.practiceMs,102000);assert.ok(d.s.pendingCues.includes(cue));assert.notEqual(d.s.pendingCues.at(-1),cue);d.ack('complete',0,cue);assert.equal(d.s.phase,'event');const s=d.s;d.raw({type:'cueResult',cueToken:cue,outcome:'failed',nowMs:d.now});assert.equal(d.s,s);});
test('paused cue failure is nonblocking; stale completion cannot alter the resumed state',()=>{const d=using(free());d.send('start');const cue=d.s.pendingCues[0];d.send('hidden');d.ack('failed',1000);assert.equal(d.s.paused,true);assert.equal(d.v.audioWarning,true);d.send('resume',1000);assert.equal(d.s.phase,'practice');const before=d.s;d.raw({type:'cueResult',cueToken:cue,outcome:'complete',nowMs:d.now});assert.equal(d.s,before);});
test('optional event with early advance preserves already started sound, skips future event',async()=>{const p=await confirmedMetta();const n=find(p,'self');n.practice.allowEarlyAdvance=true;n.events.push({...n.events[0],id:'later',offsetSeconds:140});p.durationSummary=summarizePlayback(p.nodes,p.entryNodeId);const d=using(p);reach(d,'self');noSoundIntro(d);d.send('tick',90000);assert.equal(d.s.phase,'event');const cue=d.s.pendingCues.at(-1);assert.equal(d.v.advanceLabel,'Tovább');d.send('advance',1000);assert.equal(d.s.nodeId,'friendly');assert.ok(d.s.pendingCues.includes(cue));assert.ok(!d.effects.some(e=>e.type==='stopCue'&&e.cueToken===cue));d.ack('complete',0,cue);assert.equal(d.s.nodeId,'friendly');});
test('free early end fades and drains; direct exit bypasses fade',()=>{const d=using(free());d.send('start');const r=d.send('endEarly');assert.equal(d.s.phase,'finishing');assert.equal(d.s.completion,'early');assert.ok(r.effects.some(e=>e.type==='finishAudio'));assert.ok(!r.effects.some(e=>e.type==='stopAudio'));d.send('exit');assert.equal(d.s.phase,'exited');assert.deepEqual(d.s.pendingCues,[]);assert.equal(d.effects.at(-1).type,'stopAudio');});
test('timed after-practice choice appears at the authored boundary and never defaults to a branch',async()=>{
 const p=await confirmedMetta();const n=find(p,'difficult-choice');n.practice={mode:'timed',durationSeconds:10,allowEarlyAdvance:true};n.choices=n.choices.map(c=>({...c,when:'afterPractice'}));p.durationSummary=summarizePlayback(p.nodes,p.entryNodeId);
 const d=using(p);reach(d,'difficult-choice');noSoundIntro(d);assert.equal(d.v.choices.length,0);d.send('tick',10000);assert.equal(d.s.phase,'choice');assert.equal(d.v.choices.length,2);d.send('tick',100000);assert.equal(d.s.phase,'choice');const target=d.v.choices[0].target;d.send('choose',0,{target});assert.equal(d.s.nodeId,target);
});

test('audio drain completion during pause waits for explicit resume; stale run ignored',()=>{const d=using(free());d.send('start');d.send('endEarly');const run=d.s.run;d.send('pause');d.send('audioFinished');assert.equal(d.s.phase,'finishing');assert.equal(d.s.paused,true);d.send('resume');assert.equal(d.s.phase,'finished');d.send('restart');const before=d.s;d.raw({type:'audioFinished',run,nowMs:d.now});assert.equal(d.s,before);});

// The real default path is continuously guided: no intermediate button presses.
test('metta default guided path: one start, automatic expansion to all beings, only closure confirms',async()=>{
 for(const durationProfile of ['short','standard','extended'])for(const display of ['single','dual']){
  const p=await authored('metta',{durationProfile,display}),d=using(p),path=allPaths(p)[0],seen=[];
  assert.equal(allPaths(p).length,1);assert.equal(d.v.canStart,true);d.send('start');
  for(let i=0;i<200 && d.s.phase!=='closure';i++){
   assert.equal(d.v.confirm,false,`${durationProfile} ${d.s.nodeId}`);assert.equal(d.v.advanceLabel,null);assert.equal(d.v.choices.length,0);
   if(seen.at(-1)!==d.s.nodeId)seen.push(d.s.nodeId);
   step(d);
  }
  assert.equal(d.s.phase,'closure');assert.equal(d.v.confirm,true);assert.ok(seen.includes('self'));assert.ok(seen.includes('friendly'));assert.ok(seen.includes('neutral'));assert.ok(seen.includes('nearby'));assert.ok(seen.includes('all'));assert.ok(!seen.includes('difficult-choice'));assert.deepEqual(seen,path.slice(1,-1));assert.equal(d.s.totalPracticeMs,p.durationSummary.maxNominalTimedSeconds*1000);
 }
});
test('guided metta starts the practice clock and cue together; guide expires without confirmation or extra time',async()=>{
 for(const display of ['dual','single']){
  const p=await authored('metta',{display}),d=using(p);reach(d,'self');assert.equal(d.s.phase,'practice');assert.equal(d.v.confirm,false);assert.equal(d.s.practiceMs,0);assert.deepEqual(d.v.panels.map(x=>x.role),display==='dual'?['guidance','anchor']:['guidance']);assert.equal(d.effects.at(-1).type,'playCue');
  d.send('tick',10000);assert.equal(d.s.practiceMs,10000);d.send('hidden',60000);assert.equal(d.s.practiceMs,10000);d.send('resume',1000);d.send('tick',14999);assert.equal(d.v.panels[0].role,'guidance');d.send('tick',1);assert.equal(d.s.practiceMs,25000);assert.deepEqual(d.v.panels.map(x=>x.role),['anchor']);d.send('tick',65000);assert.equal(d.s.phase,'event');assert.equal(d.s.practiceMs,90000);d.send('tick',12000);assert.equal(d.s.practiceMs,102000);d.send('tick',78000);assert.equal(d.s.nodeId,'friendly');assert.equal(d.s.practiceMs,0);assert.equal(d.s.phase,'practice');assert.equal(d.v.confirm,false);
 }
});
test('explicit difficult recipient choice is still real and is not timed away',async()=>{const p=await authored('metta',{difficultRecipient:'offer-at-entry'}),d=using(p);reach(d,'difficult-choice');assert.equal(d.v.choices.length,2);d.send('tick',300000);assert.equal(d.s.nodeId,'difficult-choice');d.send('choose',0,{target:'friendly-alternative'});assert.equal(d.s.phase,'practice');assert.equal(d.v.confirm,false);});
