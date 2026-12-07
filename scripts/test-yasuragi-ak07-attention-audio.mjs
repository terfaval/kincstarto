import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { V2AttentionAudio, attentionBoundaryCue } from '../src/features/yasuragi/lib/practice-v2-attention-audio.ts';
import { CustomMeditationCues } from '../src/features/meditations/lib/custom-meditation-cues.ts';
import { YASURAGI_V2_UX_DEMO } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
import { createV2Session, reduceV2Session, cancelV2Exit } from '../src/features/yasuragi/lib/practice-v2-runtime.ts';
import { advanceBrowserClock } from '../src/features/yasuragi/lib/practice-v2-browser-clock.ts';

const fixture = () => structuredClone(YASURAGI_V2_UX_DEMO);
const step = (p,s,event) => reduceV2Session(p,s,event);
const start = p => step(p,step(p,createV2Session(p),{type:'pick_entry',optionId:'seated'}),{type:'start'});
function advance(p,s,seconds) { for(let i=0;i<seconds;i++) s=step(p,s,{type:'tick',deltaMs:1000}); return s; }
function harness(p = fixture()) {
  const calls = [], errors = [], callbacks = [];
  const engine = {
    startSession(id,missing) { calls.push(['start',id]); callbacks.push({missing}); },
    playStageCue(id,repeats,done,missing) { calls.push(['cue',id,repeats]); callbacks.push({done,missing}); },
    stopSources() { calls.push(['stop']); }, dispose() { calls.push(['dispose']); }
  };
  return {p,calls,errors,callbacks,controller:new V2AttentionAudio(p,engine,e=>errors.push(e))};
}

test('AK07/2: no prestart audio; one gesture-bound start, no duplicate render or M-expiry announcement',()=>{
  const {p,controller,calls} = harness();
  const pre=createV2Session(p);
  controller.startFromGesture(pre,true); controller.observe(pre);
  assert.deepEqual(calls,[]);
  let s=start(p); controller.startFromGesture(s,true); controller.observe(s); controller.observe({...s});
  assert.deepEqual(calls,[['start','bells']]);
  s=advance(p,s,20); controller.observe(s);
  s=advance(p,s,8); assert.equal(s.visibleCue.id,'movement_cue'); controller.observe(s);
  s=advance(p,s,16); controller.observe(s); assert.equal(s.visibleCue,null);
  assert.deepEqual(calls,[['start','bells'],['cue','bells',1]]);
});
test('AK07/2: Kesz, timed transition, choice timeout, and completion announce once without changing clocks',()=>{
  const {p,controller,calls,callbacks}=harness();
  let s=start(p); controller.startFromGesture(s,true);
  s=advance(p,s,20); controller.observe(s);
  s=step(p,s,{type:'finish'}); const before=structuredClone(s);
  controller.observe(s); controller.observe(s); assert.deepEqual(s,before);
  assert.equal(s.phase,'exit'); assert.equal(s.localMs,0);
  s=advance(p,s,12); controller.observe(s); assert.equal(s.nodeId,'transition_sample');
  s=advance(p,s,12); controller.observe(s);
  s=advance(p,s,25); controller.observe(s); assert.equal(s.phase,'decision');
  s=advance(p,s,12); controller.observe(s); controller.observe(s); assert.equal(s.phase,'completed');
  assert.deepEqual(calls,[['start','bells'],['cue','bells',1],['cue','singing-bowl-hit',1],['cue','singing-bowl-hit',1],['cue','bells',1],['cue','windchime',1],['cue','singing-bowl-hit',1]]);
  callbacks.at(-1).done(); controller.observe(s); assert.deepEqual(calls.at(-1),['stop']);
  assert.equal(s.elapsedMs,81000);
});
test('AK07/2: a timed ceiling and manual decision also use the committed boundary; no separate finish queue',()=>{
  const {p,controller,calls}=harness(); let s=start(p); controller.startFromGesture(s,true);
  s=advance(p,s,20); controller.observe(s);
  s=advance(p,s,70); controller.observe(s); assert.equal(s.phase,'exit');
  assert.equal(calls.at(-1)[1],'singing-bowl-hit');
  s=advance(p,s,12); controller.observe(s); s=advance(p,s,12); controller.observe(s); s=advance(p,s,25); controller.observe(s);
  s=step(p,s,{type:'choose_option',optionId:'extra'}); controller.observe(s); assert.equal(s.nodeId,'extra'); assert.equal(calls.at(-1)[1],'bells');
  s=advance(p,s,20); controller.observe(s); assert.equal(s.phase,'completed'); assert.equal(calls.at(-1)[1],'singing-bowl-hit');
});
test('AK07/2: stacked manual/info/exit/background pauses stop the clip, never replay on resume',()=>{
  const {p,controller,calls}=harness(); let s=start(p); controller.startFromGesture(s,true);
  for(const reason of ['manual','pose_info','exit_confirm','background']) { s=step(p,s,{type:'pause',reason}); controller.observe(s); }
  assert.deepEqual(calls,[['start','bells'],['stop']]);
  s=cancelV2Exit(s); controller.startFromGesture(s); controller.observe(s);
  for(const reason of ['pose_info','background']) {s=step(p,s,{type:'resume',reason});controller.startFromGesture(s);controller.observe(s);}
  assert.equal(calls.length,2);
  s=step(p,s,{type:'resume',reason:'manual'}); controller.startFromGesture(s); controller.observe(s); assert.deepEqual(calls.at(-1),['start',null]);
  s=advanceBrowserClock(p,s,2501); controller.observe(s); assert.equal(s.pauseReasons[0],'background'); assert.deepEqual(calls.at(-1),['stop']);
  controller.observe(s); assert.equal(calls.length,4);
});
test('AK07/2: hold-switch panel gets one safety cue despite its dedicated pause; cancellation, confirmation and stacked pause do not replay',()=>{
  const p=fixture();p.nodes[0].alternatives=['pose_staff_pose'];
  const {controller,calls}=harness(p);let s=start(p);controller.startFromGesture(s,true);
  const transition={nodeId:'seated_intro',fromPoseId:'pose_easy_pose',toPoseId:'pose_staff_pose'};
  s=step(p,s,{type:'request_hold_switch',transition}); controller.observe(s); controller.observe({...s,pendingHoldSwitch:{...transition}});
  assert.deepEqual(calls,[['start','bells'],['cue','singing-bowl-hit',1]]);
  s=step(p,s,{type:'pause',reason:'exit_confirm'});controller.observe(s);assert.deepEqual(calls.at(-1),['stop']);
  s=cancelV2Exit(s);controller.startFromGesture(s);controller.observe(s);assert.deepEqual(calls.at(-1),['start',null]);
  s=step(p,s,{type:'cancel_hold_switch',transition});controller.observe(s);assert.equal(calls.length,4);
  s=step(p,s,{type:'request_hold_switch',transition});controller.observe(s);assert.deepEqual(calls.at(-1),['cue','singing-bowl-hit',1]);
  s=step(p,s,{type:'confirm_hold_switch',transition});controller.observe(s);assert.equal(calls.length,5);assert.equal(s.visiblePoseIds[0],'pose_staff_pose');assert.equal(s.elapsedMs,0);
});
test('AK07/2: muting or audio failure cannot affect the practice; late callbacks ignored; retry never replays old signal',()=>{
  const {p,controller,calls,errors,callbacks}=harness();let s=start(p);controller.startFromGesture(s,true);const old=callbacks[0];
  controller.stop(); s=advance(p,s,20);controller.observe(s);old.missing();assert.deepEqual(errors,[false]);
  controller.startFromGesture(s);assert.deepEqual(calls.at(-1),['start',null]);old.missing();assert.equal(errors.at(-1),false);
  callbacks.at(-1).missing(); assert.deepEqual(calls.at(-1),['stop']);assert.equal(errors.at(-1),true);
  s=step(p,s,{type:'finish'});controller.observe(s);assert.deepEqual(calls.at(-1),['stop']);assert.equal(s.phase,'exit');
  controller.startFromGesture(s);controller.observe(s);assert.deepEqual(calls.at(-1),['start',null]);
  const last=callbacks.at(-1);controller.dispose();last.missing();controller.observe(s);controller.dispose();assert.deepEqual(calls.slice(-2),[['stop'],['dispose']]);
});
test('AK07/2: abort never announces completion and releases the active audio track',()=>{
  const {p,controller,calls}=harness();let s=start(p);controller.startFromGesture(s,true);
  s=step(p,s,{type:'pause',reason:'exit_confirm'}); controller.observe(s);
  s=step(p,s,{type:'confirm_exit'}); controller.observe(s); assert.deepEqual(calls,[['start','bells'],['stop']]);
  assert.equal(attentionBoundaryCue(p,start(p),s),null);
});

// Exercise the real Tamayura engine with a deterministic media element stand-in.
// This verifies source/seek/callback lifecycle, not audible iOS playback.
function withMedia(fn) {
  const previousAudio=globalThis.Audio,previousWindow=globalThis.window;
  const instances=[]; let interval=0; const cleared=[];
  class FakeAudio {
    constructor(){this.currentTime=0;this.paused=true;this.seeking=false;this.playCount=0;this.pauseCount=0;this.sourceWrites=[];instances.push(this);}
    set src(value){this.sourceWrites.push(value);}
    play(){this.paused=false;this.playCount++;return this.nextPlay ?? Promise.resolve();}
    pause(){this.paused=true;this.pauseCount++;}
    removeAttribute(){this.removed=true;}
    load(){this.loaded=true;}
    at(t){this.currentTime=t;this.ontimeupdate?.();}
  }
  globalThis.Audio=FakeAudio;
  globalThis.window={location:{search:''},setInterval:()=>++interval};
  const originalClear=globalThis.clearInterval;globalThis.clearInterval=id=>cleared.push(id);
  const engine=new CustomMeditationCues();
  return Promise.resolve().then(()=>fn({engine,instances,cleared})).finally(()=>{
    engine.dispose();globalThis.clearInterval=originalClear;globalThis.Audio=previousAudio;globalThis.window=previousWindow;
  });
}
test('AK07/2: existing sprite starts at a chosen cue or silent bed, all automatic signals seek the same playing source',()=>withMedia(({engine,instances})=>{
  let missing=0;engine.startSession('bells',()=>missing++);const a=instances[0];assert.equal(a.currentTime,9);assert.equal(a.playCount,1);
  a.at(16);assert.equal(a.currentTime,63.25);a.at(151);assert.equal(a.currentTime,63.25);
  let done=0;engine.playStageCue('windchime',1,()=>done++,()=>missing++);assert.equal(a.currentTime,27);a.at(34);assert.equal(done,1);
  engine.playStageCue('singing-bowl-hit',1,()=>done++,()=>missing++);assert.equal(a.currentTime,36);
  engine.stopSources();assert.equal(a.paused,true);a.at(43);assert.equal(done,1);
  engine.startSession(null,()=>missing++);assert.equal(a.currentTime,63.25);assert.equal(a.playCount,2);
  assert.deepEqual(a.sourceWrites,['/audio/timer/meditation-sprite.mp3']);assert.equal(instances.length,1);assert.equal(missing,0);
}));
test('AK07/2: silent-bed failure is visible, stopped play rejection cannot resurrect error, dispose clears monitor',()=>withMedia(async({engine,instances,cleared})=>{
  let missing=0;engine.startSession(null,()=>missing++);const a=instances[0];
  a.onerror();assert.equal(missing,1);assert.equal(a.paused,true);
  let reject; a.nextPlay=new Promise((_,r)=>{reject=r;});engine.startSession(null,()=>missing++);engine.stopSources();reject(new Error('late play'));
  await Promise.resolve();assert.equal(missing,1);
  a.nextPlay=Promise.reject(new Error('blocked'));engine.startSession('bells',()=>missing++);await Promise.resolve();assert.equal(missing,2);
  engine.dispose();assert.equal(a.ontimeupdate,null);assert.equal(a.onerror,null);assert.equal(a.removed,true);assert.equal(cleared.length,1);
}));
test('AK07/2: Tamayura still plays its own opening, repeats and final callbacks; legacy pause/resume unchanged',()=>withMedia(({engine,instances})=>{
  let missing=0,done=0;engine.playOpening(()=>missing++);const a=instances[0];assert.equal(a.currentTime,0);a.at(7);assert.equal(a.currentTime,63.25);
  engine.playStageCue('cymbal',2,()=>done++,()=>missing++);assert.equal(a.currentTime,18);a.at(25);assert.equal(a.currentTime,18);a.at(25);assert.equal(done,1);
  engine.pause();assert.equal(a.paused,true);engine.resume();assert.equal(a.playCount,2);assert.equal(a.paused,false);
  engine.stopSources();engine.playOpening(()=>missing++);assert.equal(a.currentTime,0);assert.equal(a.playCount,3);assert.equal(missing,0);assert.equal(instances.length,1);
}));
test('AK07/2: player owns one gesture-only controller across mini portal; warning and toggle stay out of instruction slot',()=>{
  const player=readFileSync('src/features/yasuragi/components/YasuragiV2Player.tsx','utf8');
  const css=readFileSync('src/features/yasuragi/styles/YasuragiV2Player.module.css','utf8');
  assert.equal((player.match(/new CustomMeditationCues\(/g)||[]).length,1);
  assert.match(player,/onClick=\{startPractice\}/);assert.match(player,/resumeAttention\(next, true\);\s*send\(\{ type: "start" \}\)/);
  assert.match(player,/useEffect\(\(\) => \{ attentionAudioRef\.current\?\.observe\(session\); \}, \[session\]\)/);
  assert.match(player,/attentionAudioRef\.current\?\.dispose\(\)/);assert.match(player,/createPortal\(player, miniWindow\.mount\)/);
  assert.match(player,/aria-label="Hangjelzések" aria-pressed=\{soundEnabled\}/);assert.match(player,/className=\{styles\.soundNotice\} role="status"/);
  assert.match(css,/\.soundToggle \{[^}]*min-height: 44px; min-width: 44px/);assert.match(css,/\.page:has\(\.soundNotice\)/);
  assert.doesNotMatch(player,/new Audio\(|localStorage|sessionStorage|fetch\(/);
});
