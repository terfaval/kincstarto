import type { YasuragiCueId, YasuragiSpriteCues } from "./yasuragi-sprite-cues";
import { viewV2Session, type V2Session } from "./practice-v2-runtime.ts";
import type { V2Practice } from "./practice-v2-types";

// A guided hold switch intentionally stops the practice clock. Its safety
// announcement is allowed, but every other independent pause silences audio.
export function allowsAttentionAudio(state: V2Session): boolean {
  return (state.phase === "active" || state.phase === "decision" || state.phase === "exit") &&
    state.pauseReasons.every(reason => reason === "pose_switch");
}

/** User-facing transition identity is independent of the runtime's clock and
 * confirmation mechanisms. */
export function isV2Transition(script: V2Practice, state: V2Session): boolean {
  if (state.pendingHoldSwitch || state.phase === "exit") return true;
  if (state.phase !== "active") return false;
  const node = script.nodes.find(item => item.id === state.nodeId);
  return node?.type === "sequence" && node.presentation === "transition";
}

/** Committed semantic boundaries and newly visible, explicitly marked M cues.
 * Exit button activation is handled separately by the session owner. */
export function attentionBoundaryCue(script: V2Practice, previous: V2Session | null, next: V2Session): YasuragiCueId | null {
  if (next.phase === "completed") return previous && previous.phase !== "completed" && previous.phase !== "aborted" ? "singing-bowl-hit" : null;
  if (!allowsAttentionAudio(next)) return null;
  if (next.pendingHoldSwitch) {
    const old = previous?.pendingHoldSwitch;
    return old?.nodeId === next.pendingHoldSwitch.nodeId && old.fromPoseId === next.pendingHoldSwitch.fromPoseId && old.toPoseId === next.pendingHoldSwitch.toPoseId
      ? null : "singing-bowl-strike";
  }
  if (previous?.nodeId === next.nodeId && previous.phase === next.phase) {
    if (next.phase === "exit" && next.exitStepIndex !== null && previous.exitStepIndex !== next.exitStepIndex) return "singing-bowl-strike";
    // The reducer owns cue scheduling. Never signal merely because a clock
    // crossed atLocalSec: the cue must actually have won visibility.
    const visibleId = next.visibleCue?.id;
    if (next.phase !== "active" || !visibleId || previous.shownCueIds.includes(visibleId)) return null;
    const node = script.nodes.find(item => item.id === next.nodeId);
    return node && node.type !== "choice" && node.guidance.cues.some(cue => cue.id === visibleId && cue.attentionSound === true)
      ? "chime" : null;
  }
  if (next.phase === "exit") return "singing-bowl-strike";
  if (next.phase === "decision") return "windchime";
  return isV2Transition(script, next) ? "singing-bowl-strike" : "bell-hit-root-chakra";
}

type SpriteEngine = Pick<YasuragiSpriteCues, "startSession" | "playStageCue" | "stopSources" | "dispose"> &
  Partial<Pick<YasuragiSpriteCues, "setMonitorWindow">>;
type Pending = { cue: YasuragiCueId; state: V2Session; generation: number; readyStepKey?: string };

function readyStepKey(script: V2Practice, state: V2Session): string | null {
  const step = viewV2Session(script, state).exitStep;
  return step && state.nodeId ? `${state.nodeId}/${step.id}/${step.index}` : null;
}

/** One owner per practice, outside the reducer. One current tail and at most one
 * relevant pending cue. Only explicit gestures can unlock/recover audio. */
export class V2AttentionAudio {
  private previous: V2Session | null = null;
  private running = false;
  private disposed = false;
  private generation = 0;
  private sounding = false;
  private pending: Pending | null = null;
  private current: V2Session | null = null;
  private confirmationReady = false;
  private readonly announcedReadySteps = new Set<string>();

  private readonly script: V2Practice;
  private readonly engine: SpriteEngine;
  private readonly reportError: (failed: boolean) => void;

  constructor(script: V2Practice, engine: SpriteEngine, reportError: (failed: boolean) => void) {
    this.script = script;
    this.engine = engine;
    this.reportError = reportError;
  }

  private fail(generation: number) {
    if (this.disposed || !this.running || generation !== this.generation) return;
    this.stop();
    this.reportError(true);
  }

  private relevant(item: Pending, state: V2Session): boolean {
    if (item.generation !== this.generation) return false;
    if (item.state.phase === "completed") return state.phase === "completed";
    if (!allowsAttentionAudio(state) || item.state.phase !== state.phase || item.state.nodeId !== state.nodeId || item.state.exitStepIndex !== state.exitStepIndex) return false;
    if (item.readyStepKey) return this.confirmationReady && readyStepKey(this.script, state) === item.readyStepKey;
    if (item.cue === "bell-hit-root-chakra" && viewV2Session(this.script, state).text?.kind !== "T") return false;
    if (viewV2Session(this.script, item.state).text?.followupId !== viewV2Session(this.script, state).text?.followupId) return false;
    if (item.cue === "chime") return Boolean(item.state.visibleCue?.id && state.visibleCue?.id === item.state.visibleCue.id);
    if (item.state.pendingHoldSwitch) return JSON.stringify(item.state.pendingHoldSwitch) === JSON.stringify(state.pendingHoldSwitch);
    return !state.pendingHoldSwitch;
  }

  private finished(generation: number, completion = false) {
    if (!this.running || generation !== this.generation) return;
    this.sounding = false;
    const pending = this.pending;
    this.pending = null;
    if (pending && this.current && this.relevant(pending, this.current)) {
      this.sound(pending.cue, pending.state);
    } else if (completion || this.current?.phase === "completed") this.stop();
  }

  private sound(cue: YasuragiCueId, state: V2Session) {
    const generation = this.generation;
    this.sounding = true;
    try { this.engine.playStageCue(cue, () => this.finished(generation, state.phase === "completed"), () => this.fail(generation)); }
    catch { this.fail(generation); }
  }

  startFromGesture(state: V2Session, announceStart = false, confirmationReady = viewV2Session(this.script, state).canAdvanceExitStep) {
    if (this.disposed || !allowsAttentionAudio(state)) return;
    if (announceStart) this.announcedReadySteps.clear();
    this.previous = state;
    this.current = state;
    this.confirmationReady = confirmationReady;
    if (this.running) return;
    const generation = ++this.generation;
    this.running = true;
    this.reportError(false);
    // Initial cue can be part of this one gesture-bound play() call. Resume
    // and late enable always start in silence, never repeat a past instruction.
    try {
      const cue = announceStart ? (state.phase === "decision" ? "windchime" : "opening-signature") : null;
      this.sounding = cue !== null;
      this.engine.startSession(cue, () => this.fail(generation), () => this.finished(generation));
    } catch { this.fail(generation); }
  }

  observe(state: V2Session, confirmationReady = viewV2Session(this.script, state).canAdvanceExitStep) {
    if (this.disposed) return;
    const previous = this.previous;
    const wasReady = this.confirmationReady;
    this.previous = state;
    this.current = state;
    this.confirmationReady = confirmationReady;
    if (state.phase === "completed") {
      if (previous?.phase === "completed") return; // the ending tail can finish
      if (!this.running || !previous) { this.stop(); return; }
    } else if (!allowsAttentionAudio(state)) { this.stop(); return; }
    if (!this.running || !previous) return;
    const boundary = attentionBoundaryCue(this.script, previous, state);
    const stepKey = readyStepKey(this.script, state);
    const activation = !boundary && stepKey && stepKey === readyStepKey(this.script, previous) &&
      !wasReady && confirmationReady && !this.announcedReadySteps.has(stepKey);
    const cue = boundary ?? (activation ? "chime" : null);
    if (!cue) return;
    if (activation && stepKey) this.announcedReadySteps.add(stepKey);
    if (this.sounding) this.pending = { cue, state, generation: this.generation, readyStepKey: activation ? stepKey ?? undefined : undefined };
    else this.sound(cue, state);
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    ++this.generation;
    this.sounding = false;
    this.pending = null;
    this.engine.stopSources();
  }

  setMonitorWindow(host: Window) {
    this.engine.setMonitorWindow?.(host);
  }

  dispose() {
    if (this.disposed) return;
    this.stop();
    this.disposed = true;
    this.engine.dispose();
  }
}
