import { resolveAudioPath } from "../../audio/lib/resolve-audio-path.ts";
import { CUSTOM_CUES, CUSTOM_OPENING_PATH } from "../../meditations/lib/custom-meditation-types.ts";
import type { DriverAudio } from "./browser-player-driver.ts";

// Full original files, never the truncated legacy sprite. AudioContext owns sample timing.
const PATHS = new Map<string, string>([["opening-signature", CUSTOM_OPENING_PATH], ...CUSTOM_CUES.map((c): [string, string] => [c.id, c.path])]);
export const TAMAYURA_FADE_SECONDS = 4;
const WATCHDOG_MS = 15_000, MAX_CONCURRENT_CUES = 32;
type Outcome = "complete" | "failed";
type Cue = { token: number; repeat: number; done: (outcome: Outcome) => void; buffer?: AudioBuffer; sources: AudioBufferSourceNode[]; remaining: number; requested: number; started: boolean; expectedEnd?: number };
type Bed = { failed: () => void; requested: number; buffer?: AudioBuffer; source?: AudioBufferSourceNode; gain?: GainNode; fadeEnd?: number };
type Session = { context: AudioContext; cueGain: GainNode; abort: AbortController; cache: Map<string, Promise<AudioBuffer>> };

/** One audio context per session; full overlapping tails, sequential complete repeats,
 * buffer-looped bed and audio-clock fade. No sound is needed to advance the practice clock. */
export function createBrowserPlayerAudio(options: {
  makeContext: () => AudioContext;
  loadBuffer: (context: AudioContext, path: string, signal: AbortSignal) => Promise<AudioBuffer>;
  now: () => number; cueIds: readonly string[]; backgroundIds: readonly string[];
}): DriverAudio {
  const allowedCues = new Set(options.cueIds), allowedBackground = new Set(options.backgroundIds);
  let session: Session | null = null, bed: Bed | null = null;
  const cues = new Map<number, Cue>();
  let disposed = false, paused = false, pausedAt = 0, attempt = 0;
  let finishDone: (() => void) | null = null, lastClock = 0, lastProgress = 0;
  const activeNow = () => paused ? pausedAt : options.now();
  function releaseSource(source: AudioBufferSourceNode) {
    source.onended = null;
    try { source.stop(); } catch { /* already stopped */ }
    try { source.disconnect(); } catch { /* already disconnected */ }
  }
  function releaseBed(current: Bed) {
    if (current.source) releaseSource(current.source);
    try { current.gain?.disconnect(); } catch { /* already disconnected */ }
  }
  function maybeFinish() {
    if (!finishDone || paused || cues.size || bed) return;
    const done = finishDone; finishDone = null; done();
  }
  function settleCue(current: Cue, outcome: Outcome) {
    if (cues.get(current.token) !== current) return;
    cues.delete(current.token);
    for (const source of current.sources) releaseSource(source);
    current.done(outcome); maybeFinish();
  }
  function stopCue(token: number) {
    const current = cues.get(token); if (!current) return;
    cues.delete(token); for (const source of current.sources) releaseSource(source); maybeFinish();
  }
  function stopBackground() { const current = bed; bed = null; if (current) releaseBed(current); maybeFinish(); }
  function failBed(current: Bed) { if (bed !== current) return; bed = null; releaseBed(current); current.failed(); maybeFinish(); }
  function closeSession(s: Session) {
    s.abort.abort();
    try { s.cueGain.disconnect(); } catch { /* already disconnected */ }
    try { void s.context.close().catch(() => {}); } catch { /* already closed */ }
  }
  function stop() {
    finishDone = null; attempt++; paused = false;
    for (const cue of cues.values()) for (const source of cue.sources) releaseSource(source);
    cues.clear(); stopBackground();
    const old = session; session = null;
    if (old) closeSession(old);
  }
  function bufferFor(s: Session, path: string) {
    let pending = s.cache.get(path);
    if (!pending) {
      pending = Promise.resolve().then(() => options.loadBuffer(s.context, path, s.abort.signal)).then((buffer) => {
        if (!Number.isFinite(buffer.duration) || buffer.duration <= 0) throw new Error("Invalid audio duration");
        return buffer;
      });
      s.cache.set(path, pending);
    }
    return pending;
  }
  function kick() {
    const s = session;
    if (!s || paused || disposed || s.context.state !== "running") return;
    const context = s.context;
    for (const current of [...cues.values()]) {
      if (!current.buffer || current.started) continue;
      try {
        current.started = true; current.remaining = current.repeat;
        const start = context.currentTime;
        current.expectedEnd = start + current.repeat * current.buffer.duration;
        for (let i = 0; i < current.repeat; i++) {
          const source = context.createBufferSource(); source.buffer = current.buffer;
          source.connect(s.cueGain); current.sources.push(source);
          source.onended = () => { if (cues.get(current.token) === current && --current.remaining === 0) settleCue(current, "complete"); };
          source.start(start + i * current.buffer.duration); // No fixed duration or tail clipping.
        }
      } catch { settleCue(current, "failed"); }
    }
    const current = bed;
    if (current?.buffer && !current.source && !finishDone) {
      try {
        const source = context.createBufferSource(), gain = context.createGain();
        current.source = source; current.gain = gain; source.buffer = current.buffer; source.loop = true;
        gain.gain.setValueAtTime(0.3, context.currentTime); source.connect(gain); gain.connect(context.destination);
        source.onended = () => { if (bed === current) { if (current.fadeEnd !== undefined) stopBackground(); else failBed(current); } };
        source.start();
      } catch { failBed(current); }
    }
  }
  function failSession(s: Session) {
    if (session !== s) return;
    session = null;
    for (const cue of [...cues.values()]) settleCue(cue, "failed");
    if (bed) failBed(bed);
    closeSession(s);
    maybeFinish();
  }
  function resumeContext(s: Session) {
    const epoch = ++attempt;
    try { void s.context.resume().then(() => { if (session === s && epoch === attempt && !paused) kick(); }, () => { if (session === s && epoch === attempt && !paused) failSession(s); }); }
    catch { if (session === s) failSession(s); }
  }
  function unlock() {
    if (disposed || (!allowedCues.size && !allowedBackground.size)) return;
    stop();
    let context: AudioContext | null = null;
    try {
      context = options.makeContext();
      const cueGain = context.createGain(); cueGain.gain.setValueAtTime(0.7, context.currentTime); cueGain.connect(context.destination);
      const s: Session = { context, cueGain, abort: new AbortController(), cache: new Map() };
      session = s; lastClock = context.currentTime; lastProgress = options.now();
      resumeContext(s); // synchronous gesture, before any fetch/decode awaits
      // Warm only the paths referenced by the validated plan. Failed preload is reported when used.
      for (const id of allowedCues) { const path = PATHS.get(id); if (path) void bufferFor(s, path).catch(() => {}); }
      for (const id of allowedBackground) { const path = resolveAudioPath(id); if (path) void bufferFor(s, path).catch(() => {}); }
    } catch {
      if (session) closeSession(session);
      else if (context) { try { void context.close().catch(() => {}); } catch { /* already closed */ } }
      session = null;
    }
  }
  function playCue(effect: Parameters<DriverAudio["playCue"]>[0], done: Cue["done"]) {
    const s = session, path = PATHS.get(effect.cueId);
    if (disposed || !s || finishDone || !path || !allowedCues.has(effect.cueId) || !Number.isInteger(effect.repeat) || effect.repeat < 1 || effect.repeat > 8 || cues.size >= MAX_CONCURRENT_CUES || cues.has(effect.cueToken)) { done("failed"); return; }
    const current: Cue = { token: effect.cueToken, repeat: effect.repeat, done, sources: [], remaining: 0, requested: activeNow(), started: false };
    cues.set(current.token, current);
    void bufferFor(s, path).then((buffer) => { if (session === s && cues.get(current.token) === current) { current.buffer = buffer; kick(); } }, () => settleCue(current, "failed"));
  }
  function startBackground(id: string, failed: () => void) {
    stopBackground();
    const s = session;
    if (!s || disposed || finishDone || !allowedBackground.has(id) || !/^[a-z0-9][a-z0-9_-]*$/.test(id)) { failed(); return; }
    const path = resolveAudioPath(id); if (!path) { failed(); return; }
    const current: Bed = { requested: activeNow(), failed }; bed = current;
    void bufferFor(s, path).then((buffer) => { if (session === s && bed === current) { current.buffer = buffer; kick(); } }, () => failBed(current));
  }
  function finish(done: () => void) {
    if (disposed) return;
    finishDone = done;
    const s = session, current = bed;
    if (s && current?.source && current.gain) {
      const now = s.context.currentTime;
      try {
        current.fadeEnd = now + TAMAYURA_FADE_SECONDS;
        current.gain.gain.cancelScheduledValues(now);
        current.gain.gain.setValueAtTime(current.gain.gain.value, now);
        current.gain.gain.linearRampToValueAtTime(0, current.fadeEnd);
        current.source.stop(current.fadeEnd);
      } catch { failBed(current); }
    } else stopBackground();
    maybeFinish();
  }
  function pause() {
    if (paused) return;
    pausedAt = options.now(); paused = true; attempt++;
    const s = session;
    if (s) { try { void s.context.suspend().catch(() => { if (session === s && paused) failSession(s); }); } catch { failSession(s); } }
  }
  function resume() {
    if (disposed) return;
    if (paused) {
      const delta = Math.max(0, options.now() - pausedAt);
      for (const cue of cues.values()) cue.requested += delta;
      if (bed) bed.requested += delta;
    }
    paused = false; lastProgress = options.now();
    if (session) resumeContext(session);
    maybeFinish();
  }
  function sample() {
    if (disposed || paused) return;
    const s = session, now = options.now();
    if (s) {
      if (s.context.currentTime > lastClock) { lastClock = s.context.currentTime; lastProgress = now; }
      if (now - lastProgress >= WATCHDOG_MS && (cues.size || bed)) { failSession(s); return; }
      for (const cue of [...cues.values()]) {
        if ((!cue.started && now - cue.requested >= WATCHDOG_MS) || (cue.expectedEnd !== undefined && s.context.currentTime > cue.expectedEnd + 2)) settleCue(cue, "failed");
      }
      const current = bed;
      if (current && !current.source && now - current.requested >= WATCHDOG_MS) failBed(current);
      // A late onended event must not keep the fade screen indefinitely.
      if (bed?.fadeEnd !== undefined && s.context.currentTime >= bed.fadeEnd) stopBackground();
      kick();
    }
    maybeFinish();
  }
  return { unlock, playCue, stopCue, startBackground, stopBackground, finish, pause, resume, stop, sample,
    dispose() { if (disposed) return; stop(); disposed = true; } };
}
