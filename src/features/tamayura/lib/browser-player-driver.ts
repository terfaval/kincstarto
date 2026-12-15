import type { PlaybackMachine, PlayerAction, PlayerEffect, PlayerView } from "./player-machine.ts";

type UiAction = { type: "start" | "restart" | "confirm" | "advance" | "resume"; token: number; nowMs: number }
  | { type: "pause" | "endEarly" | "exit"; run: number; nowMs: number }
  | Extract<PlayerAction, { type: "choose" }>;
// Distributive omit keeps the run/phase token union intact.
type WithoutTime<T> = T extends unknown ? Omit<T, "nowMs"> : never;
export type PlayerCommand = WithoutTime<UiAction>;
type InternalCommand = WithoutTime<PlayerAction>;
export type DriverAudio = {
  unlock: () => void;
  playCue: (effect: Extract<PlayerEffect, { type: "playCue" }>, done: (outcome: "complete" | "failed") => void) => void;
  stopCue: (token: number) => void;
  startBackground: (id: string, failed: () => void) => void;
  stopBackground: () => void;
  finish: (done: () => void) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  sample: () => void;
  dispose: () => void;
};
export type WakeLease = { release: () => Promise<void>; readonly released: boolean };
export type BrowserDriverEnvironment = {
  now: () => number;
  visible: () => boolean;
  schedule: (callback: () => void, delayMs: number) => () => void;
  onHidden: (callback: () => void) => () => void;
  acquireWakeLock?: () => Promise<WakeLease>;
};

/** Internal dependency-injected driver. The browser factory owns validated plan intake.
 * Commands carry the token/run of the rendered control. Never refresh a stale UI token.
 * Start/restart/resume must be invoked synchronously in a real user gesture. */
export function createBrowserPlayerDriver(machine: PlaybackMachine, audio: DriverAudio, env: BrowserDriverEnvironment) {
  let state = machine.initialState();
  let disposed = false, draining = false;
  let cancelTick: (() => void) | null = null;
  let lease: WakeLease | null = null, wakePending = false, wakeGeneration = 0;
  let wakeAttempted = false, tickGeneration = 0;
  const listeners = new Set<(view: PlayerView) => void>();
  const queue: { action: InternalCommand; nowMs: number; gesture: boolean }[] = [];
  const running = () => !state.paused && state.phase !== "idle" && state.phase !== "finished" && state.phase !== "exited";
  const wantsWake = () => !disposed && running() && env.visible();
  function releaseWake() {
    if (wakeAttempted || lease || wakePending) wakeGeneration++;
    wakeAttempted = false;
    if (lease) { void lease.release().catch(() => {}); lease = null; }
  }
  function syncWake() {
    if (!wantsWake()) { releaseWake(); return; }
    if (!env.acquireWakeLock || wakePending || wakeAttempted || (lease && !lease.released)) return;
    wakeAttempted = true;
    const generation = wakeGeneration;
    wakePending = true;
    void Promise.resolve().then(() => generation === wakeGeneration && wantsWake() ? env.acquireWakeLock!() : null).then((next) => {
      if (!next) return;
      if (generation !== wakeGeneration || !wantsWake()) void next.release().catch(() => {});
      else lease = next;
    }).catch(() => { /* wake lock is best effort, not a playback requirement */ }).finally(() => { wakePending = false; });
  }
  function scheduleTick() {
    cancelTick?.(); cancelTick = null;
    const generation = ++tickGeneration;
    if (!wantsWake()) return;
    const token = state.token, run = state.run;
    cancelTick = env.schedule(() => {
      if (generation !== tickGeneration) return;
      cancelTick = null;
      if (disposed || state.run !== run || state.token !== token) return;
      if (!env.visible()) { enqueue({ type: "hidden", run }); return; }
      // Process the observed time before media callbacks; stale cue tokens are harmless.
      enqueue({ type: "tick", token });
      if (!disposed && running() && env.visible()) audio.sample();
    }, 50);
  }
  function effects(items: PlayerEffect[], gesture: boolean, run: number) {
    let stopped = false;
    for (const effect of items) {
      if (disposed) return;
      switch (effect.type) {
        case "unlock": audio.unlock(); stopped = false; break;
        case "playCue":
          // Early authored closure can stop audio then request its own cue in the same click.
          if (stopped && gesture) { audio.unlock(); stopped = false; }
          audio.playCue(effect, (outcome) => enqueue({ type: "cueResult", cueToken: effect.cueToken, outcome })); break;
        case "stopCue": audio.stopCue(effect.cueToken); break;
        case "startBackground": audio.startBackground(effect.assetId, () => enqueue({ type: "backgroundFailed", run })); break;
        case "stopBackground": audio.stopBackground(); break;
        case "finishAudio": audio.finish(() => enqueue({ type: "audioFinished", run })); break;
        case "pauseAudio": audio.pause(); break;
        case "resumeAudio": audio.resume(); break;
        case "stopAudio": audio.stop(); stopped = true; break;
      }
    }
  }
  function enqueue(action: InternalCommand, gesture = false) {
    if (disposed) return;
    const nowMs = env.now();
    queue.push({ action, nowMs, gesture });
    if (draining) return;
    draining = true;
    try {
      while (queue.length && !disposed) {
        const item = queue.shift()!;
        const previous = state;
        if (!env.visible() && running() && item.action.type !== "hidden") {
          const hidden = machine.reduce(state, { type: "hidden", run: state.run, nowMs: item.nowMs });
          state = hidden.state; effects(hidden.effects, false, state.run);
        }
        // Hidden UI commands cannot initiate audio or skip a reading gate. Direct exit stays available.
        if (env.visible() || !item.gesture || item.action.type === "exit" || item.action.type === "pause") {
          const next = machine.reduce(state, { ...item.action, nowMs: item.nowMs } as PlayerAction);
          state = next.state;
          effects(next.effects, item.gesture, state.run);
        }
        if (previous !== state) for (const listener of [...listeners]) {
          if (disposed) break;
          listener(machine.view(state));
        }
      }
    } finally { draining = false; if (!disposed) { scheduleTick(); syncWake(); } }
  }
  const detach = env.onHidden(() => enqueue({ type: "hidden", run: state.run }));
  return {
    view: () => machine.view(state),
    subscribe(listener: (view: PlayerView) => void) { if (disposed) return () => {}; listeners.add(listener); return () => { listeners.delete(listener); }; },
    command(action: PlayerCommand) { if (!draining) enqueue(action, true); },
    dispose() {
      if (disposed) return;
      disposed = true; queue.length = 0; listeners.clear(); cancelTick?.(); cancelTick = null; detach(); releaseWake(); audio.dispose();
    },
  };
}
