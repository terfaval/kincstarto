import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { V2AttentionAudio, attentionBoundaryCue, isV2Transition } from '../src/features/yasuragi/lib/practice-v2-attention-audio.ts';
import { YasuragiSpriteCues, YASURAGI_SLOTS } from '../src/features/yasuragi/lib/yasuragi-sprite-cues.ts';
import { CustomMeditationCues } from '../src/features/meditations/lib/custom-meditation-cues.ts';
import { YASURAGI_V2_UX_DEMO } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
import { createV2Session, reduceV2Session } from '../src/features/yasuragi/lib/practice-v2-runtime.ts';

const practice = () => structuredClone(YASURAGI_V2_UX_DEMO);
const step = (p, s, type, extra = {}) => reduceV2Session(p, s, { type, ...extra });
const start = p => step(p, step(p, createV2Session(p), 'pick_entry', { optionId: 'seated' }), 'start');
const advance = (p, s, seconds) => { for (let i = 0; i < seconds; i++) s = step(p, s, 'tick', { deltaMs: 1000 }); return s; };
function rig(p = practice()) {
  const calls = [], errors = [], endings = [];
  const engine = {
    startSession(id, missing, done) { calls.push(['start', id]); endings.push({ missing, done }); },
    playStageCue(id, done, missing) { calls.push(['cue', id]); endings.push({ missing, done }); },
    stopSources() { calls.push(['stop']); }, dispose() { calls.push(['dispose']); },
  };
  return { p, calls, errors, endings, audio: new V2AttentionAudio(p, engine, error => errors.push(error)) };
}

test('semantic palette: opening, T, marked M, transition, decision and completion', () => {
  const p = practice(); p.nodes.find(n => n.id === 'movement').guidance.cues[0].attentionSound = true; let s = start(p);
  assert.equal(attentionBoundaryCue(p, null, s), 'bell-hit-root-chakra');
  s = advance(p, s, 20); let next = advance(p, s, 8); assert.equal(next.visibleCue?.id, 'movement_cue');
  assert.equal(attentionBoundaryCue(p, s, next), 'chime');
  s = step(p, advance(p, s, 20), 'finish'); assert.equal(attentionBoundaryCue(p, start(p), s), 'singing-bowl-strike');
  let completed = { ...s, phase: 'completed' }; assert.equal(attentionBoundaryCue(p, s, completed), 'singing-bowl-hit');
  assert.equal(attentionBoundaryCue(p, completed, completed), null);
});

test('all transition mechanisms share one automatic strike and no normal T signal', () => {
  const p = practice(); p.nodes.find(n => n.id === 'movement').presentation = 'transition';
  let state = start(p), entered = advance(p, state, 20);
  assert.equal(isV2Transition(p, state), false);
  assert.equal(isV2Transition(p, entered), true);
  assert.equal(attentionBoundaryCue(p, state, entered), 'singing-bowl-strike');
  assert.equal(attentionBoundaryCue(p, entered, entered), null);
  state = step(p, entered, 'finish');
  assert.equal(isV2Transition(p, state), true);
  assert.equal(attentionBoundaryCue(p, entered, state), 'singing-bowl-strike');
  const hold = practice(); hold.nodes[0].alternatives = ['pose_staff_pose'];
  const from = start(hold), transition = { nodeId: 'seated_intro', fromPoseId: 'pose_easy_pose', toPoseId: 'pose_staff_pose' };
  const switching = step(hold, from, 'request_hold_switch', { transition });
  assert.equal(isV2Transition(hold, switching), true);
  assert.equal(attentionBoundaryCue(hold, from, switching), 'singing-bowl-strike');
  assert.equal(attentionBoundaryCue(hold, switching, switching), null);
});

test('one pending cue replaces stale events; completion waits for current tail and then stops', () => {
  const { p, audio, calls, endings } = rig(); let s = start(p);
  audio.startFromGesture(s, true); audio.observe(s);
  assert.deepEqual(calls, [['start', 'opening-signature']]);
  s = advance(p, s, 28); audio.observe(s); // normal T pending behind opening
  s = step(p, s, 'finish'); audio.observe(s); // exit replaces T
  endings[0].done(); assert.deepEqual(calls.at(-1), ['cue', 'singing-bowl-strike']);
  s = { ...s, phase: 'completed', nodeId: null }; audio.observe(s);
  endings[1].done(); assert.deepEqual(calls.at(-1), ['cue', 'singing-bowl-hit']);
  audio.observe(s); assert.equal(calls.filter(c => c[1] === 'singing-bowl-hit').length, 1);
  endings[2].done(); assert.deepEqual(calls.at(-1), ['stop']);
});

test('prestart choice takes opening priority; resume starts silently', () => {
  const { p, audio, calls, endings } = rig(); const chosen = { ...start(p), phase: 'decision' };
  audio.startFromGesture(chosen, true); assert.deepEqual(calls, [['start', 'windchime']]);
  audio.stop(); endings[0].done(); audio.startFromGesture(chosen); assert.deepEqual(calls.at(-1), ['start', null]);
});

test('expired M and old structural step do not play after a tail', () => {
  const { p, audio, calls, endings } = rig(); p.nodes.find(n => n.id === 'movement').guidance.cues[0].attentionSound = true; let s = start(p); audio.startFromGesture(s, true);
  s = advance(p, s, 20); audio.observe(s);
  s = advance(p, s, 8); audio.observe(s);
  s = advance(p, s, 16); audio.observe(s); assert.equal(s.visibleCue, null);
  endings[0].done(); assert.equal(calls.some(c => c[1] === 'chime'), false);
  s = step(p, s, 'finish'); audio.observe(s); assert.deepEqual(calls.at(-1), ['cue', 'singing-bowl-strike']);
  s = advance(p, s, 12); audio.observe(s); // next node supersedes pending transition
  endings[1].done(); assert.notEqual(calls.at(-1)?.[1], 'chime');
});

test('pause, mute, restart and late callbacks cannot revive an earlier session', () => {
  const { p, audio, calls, endings, errors } = rig(); let s = start(p); audio.startFromGesture(s, true);
  const old = endings[0]; s = step(p, s, 'pause', { reason: 'manual' }); audio.observe(s);
  old.done(); old.missing(); assert.deepEqual(calls, [['start', 'opening-signature'], ['stop']]);
  s = step(p, s, 'resume', { reason: 'manual' }); audio.startFromGesture(s); assert.deepEqual(calls.at(-1), ['start', null]);
  old.missing(); assert.equal(errors.at(-1), false);
  audio.stop(); endings.at(-1).done(); audio.dispose(); assert.deepEqual(calls.slice(-2), [['stop'], ['dispose']]);
});

function withMedia(fn) {
  const oldAudio = globalThis.Audio, oldWindow = globalThis.window, oldDocument = globalThis.document;
  const instances = [], listeners = new Map(), cleared = []; let interval = 0;
  class FakeAudio {
    constructor() { this._currentTime = 0; this.seeks = []; this.paused = true; this.seeking = false; this.playCount = 0; this.sourceWrites = []; instances.push(this); }
    get currentTime() { return this._currentTime; }
    set currentTime(value) { this._currentTime = value; this.seeks.push(value); }
    set src(value) { this.sourceWrites.push(value); }
    play() { this.paused = false; this.playCount++; return this.nextPlay ?? Promise.resolve(); }
    pause() { this.paused = true; }
    removeAttribute() {} load() {}
    at(position) { this.currentTime = position; this.ontimeupdate?.(); }
  }
  globalThis.Audio = FakeAudio;
  globalThis.window = { location: { search: '' }, setInterval: () => ++interval, clearInterval: id => cleared.push(id) };
  globalThis.document = { hidden: false, addEventListener: (key, cb) => listeners.set(key, cb), removeEventListener: key => listeners.delete(key) };
  return Promise.resolve().then(() => fn({ instances, listeners, cleared })).finally(() => { globalThis.Audio = oldAudio; globalThis.window = oldWindow; globalThis.document = oldDocument; });
}

test('variable sprite boundaries, silence loop, one source and one play per session', () => withMedia(({ instances }) => {
  const engine = new YasuragiSpriteCues(), done = []; engine.startSession('opening-signature', () => {}, () => done.push('opening'));
  const a = instances[0]; assert.deepEqual(a.sourceWrites, ['/audio/timer/yasuragi-sprite.mp3']); assert.equal(a.playCount, 1);
  a.at(7); assert.equal(a.currentTime, 60.25); assert.deepEqual(done, ['opening']);
  engine.playStageCue('chime', () => done.push('M'), () => {}); assert.equal(a.currentTime, 20); a.at(21.578667); assert.equal(a.currentTime, 60.25);
  engine.playStageCue('singing-bowl-strike', () => done.push('transition'), () => {}); a.at(36.729563); assert.equal(a.currentTime, 60.25);
  a.at(148); assert.equal(a.currentTime, 60.25); assert.equal(a.playCount, 1); assert.deepEqual(done, ['opening', 'M', 'transition']);
  engine.dispose();
}));

test('seek and delayed timeupdate return to silence without starting another recording', () => withMedia(({ instances }) => {
  const engine = new YasuragiSpriteCues(), done = []; engine.startSession('chime', () => {}, () => done.push('done'));
  const a = instances[0]; a.seeking = true; a.at(21.7); assert.equal(a.currentTime, 21.7);
  a.seeking = false; a.onseeked(); assert.equal(a.currentTime, 60.25); assert.deepEqual(done, ['done']);
  a.at(151); assert.equal(a.currentTime, 60.25); assert.equal(a.playCount, 1); engine.dispose();
}));

test('a queued transition seeks once to its own slot after the prior tail', () => withMedia(({ instances }) => {
  const p = practice(); p.nodes.find(n => n.id === 'movement').presentation = 'transition';
  const errors = [], audio = new V2AttentionAudio(p, new YasuragiSpriteCues(), failed => errors.push(failed));
  let state = start(p); audio.startFromGesture(state, true);
  state = advance(p, state, 20); assert.equal(isV2Transition(p, state), true);
  audio.observe(state); const media = instances[0]; assert.deepEqual(media.seeks, [0]);
  media.at(7); assert.deepEqual(media.seeks, [0, 7, 25]);
  assert.equal(media.playCount, 1); assert.deepEqual(media.sourceWrites, ['/audio/timer/yasuragi-sprite.mp3']);
  media.at(36.729563); assert.equal(media.currentTime, 60.25); assert.deepEqual(errors, [false]); audio.dispose();
}));

test('tab switch with live mini keeps audio; mini event and return use the same session', () => withMedia(({ instances, listeners, cleared }) => {
  const p = practice(), errors = [];
  const engine = new YasuragiSpriteCues();
  const audio = new V2AttentionAudio(p, engine, failed => errors.push(failed));
  let state = start(p); audio.startFromGesture(state, true);
  const popupTimers = [], popup = { setInterval: () => 99, clearInterval: id => popupTimers.push(id) };
  audio.setMonitorWindow(popup); assert.deepEqual(cleared, [1]);
  const media = instances[0]; globalThis.document.hidden = true;
  listeners.get('visibilitychange')?.(); assert.equal(media.paused, false);
  // PiP visibilityState may also report hidden during a tab switch. The
  // live host, rather than document.hidden, keeps this session audible.
  listeners.get('visibilitychange')?.(); assert.equal(media.paused, false);
  media.at(7); state = advance(p, state, 20); audio.observe(state);
  assert.equal(media.currentTime, 10); assert.equal(media.playCount, 1); assert.equal(media.sourceWrites.length, 1);
  media.at(17); assert.equal(media.currentTime, 60.25);
  audio.setMonitorWindow(globalThis.window); assert.deepEqual(popupTimers, [99]);
  listeners.get('visibilitychange')?.(); assert.equal(media.paused, false); assert.deepEqual(errors, [false]); audio.dispose();
}));

test('full view background preserves audio; actual media error stops; legacy sprite stays unchanged', () => withMedia(({ instances, listeners }) => {
  let failed = 0; const engine = new YasuragiSpriteCues(); engine.startSession(null, () => failed++);
  globalThis.document.hidden = true; listeners.get('visibilitychange')?.(); const a = instances[0]; assert.equal(a.paused, false); assert.equal(failed, 0);
  engine.playStageCue('chime', () => {}, () => failed++); a.at(21.578667); assert.equal(a.currentTime, 60.25); assert.equal(a.playCount, 1);
  globalThis.document.hidden = false; listeners.get('visibilitychange')?.(); assert.equal(failed, 0); a.onerror(); assert.equal(a.paused, true); assert.equal(failed, 1); engine.dispose();
  const legacy = new CustomMeditationCues(); legacy.playOpening(); assert.deepEqual(instances[1].sourceWrites, ['/audio/timer/meditation-sprite.mp3']); legacy.dispose();
}));

test('sprite design boundaries and mini player ownership', () => {
  const map = JSON.parse(readFileSync('scripts/audio/yasuragi/sprite-map.json', 'utf8'));
  assert.equal(createHash('sha256').update(readFileSync('public/audio/timer/yasuragi-sprite.mp3')).digest('hex'), map.sha256);
  assert.deepEqual(Object.entries(YASURAGI_SLOTS), map.slots.map(({ id, startSec, endSec }) => [id, [startSec, endSec]]));
  const player = readFileSync('src/features/yasuragi/components/YasuragiV2Player.tsx', 'utf8');
  assert.equal((player.match(/new YasuragiSpriteCues\(/g) ?? []).length, 1);
  assert.match(player, /createPortal\(player, miniWindow\.mount\)/);
  assert.match(player, /isTransition \? "ÁTVEZETÉS"/);
  assert.match(player, /isTransition \? "Átvezetés" : view\.phase === "decision"/);
  assert.match(player, /<span className=\{styles\.eyebrow\}>ÁTVEZETÉS<\/span>/);
  assert.doesNotMatch(player, /BIZTONSÁGOS ÁTVEZETÉS|VÁLTOZATVÁLTÁS|biztonságos átvezetés/);
  assert.doesNotMatch(player, /miniHostRef\.current\.window\.document\.hidden/);
  assert.match(player, /setMonitorWindow\(host\.window\)/);
  assert.match(player, /setMonitorWindow\(window\)/);
  assert.match(player, /if \(miniHostRef\.current\) attentionAudioRef\.current\.setMonitorWindow\(miniHostRef\.current\.window\)/);
});
