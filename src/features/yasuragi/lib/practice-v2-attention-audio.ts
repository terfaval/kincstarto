import type { CustomCueId } from "../../meditations/lib/custom-meditation-types";
import type { CustomMeditationCues } from "../../meditations/lib/custom-meditation-cues";
import type { V2Session } from "./practice-v2-runtime";
import type { V2Practice } from "./practice-v2-types";

// A guided hold switch intentionally stops the practice clock. Its safety
// announcement is allowed, but every other independent pause silences audio.
export function allowsAttentionAudio(state: V2Session): boolean {
  return (state.phase === "active" || state.phase === "decision" || state.phase === "exit") &&
    state.pauseReasons.every(reason => reason === "pose_switch");
}

/** Committed semantic boundaries and newly visible, explicitly marked M cues.
 * No audio on T changes, M expiry, repeated renders or skipped cues. */
export function attentionBoundaryCue(script: V2Practice, previous: V2Session | null, next: V2Session): CustomCueId | null {
  if (next.phase === "completed") return previous && previous.phase !== "completed" && previous.phase !== "aborted" ? "singing-bowl-hit" : null;
  if (!allowsAttentionAudio(next)) return null;
  if (next.pendingHoldSwitch) {
    const old = previous?.pendingHoldSwitch;
    return old?.nodeId === next.pendingHoldSwitch.nodeId && old.fromPoseId === next.pendingHoldSwitch.fromPoseId && old.toPoseId === next.pendingHoldSwitch.toPoseId
      ? null : "singing-bowl-hit";
  }
  if (previous?.nodeId === next.nodeId && previous.phase === next.phase) {
    if (next.phase === "exit" && next.exitStepIndex !== null && previous.exitStepIndex !== next.exitStepIndex) return "singing-bowl-hit";
    // The reducer owns cue scheduling. Never signal merely because a clock
    // crossed atLocalSec: the cue must actually have won visibility.
    const visibleId = next.visibleCue?.id;
    if (next.phase !== "active" || !visibleId || previous.shownCueIds.includes(visibleId)) return null;
    const node = script.nodes.find(item => item.id === next.nodeId);
    return node && node.type !== "choice" && node.guidance.cues.some(cue => cue.id === visibleId && cue.attentionSound === true)
      ? "bells" : null;
  }
  if (next.phase === "exit") return "singing-bowl-hit";
  if (next.phase === "decision") return "windchime";
  const node = script.nodes.find(item => item.id === next.nodeId);
  return node?.type === "sequence" && node.presentation === "transition" ? "singing-bowl-hit" : "bells";
}

type SpriteEngine = Pick<CustomMeditationCues, "startSession" | "playStageCue" | "stopSources" | "dispose">;

/** One owner per practice, outside the reducer. Never starts audio in an effect,
 * and never queues a missed cue. Only explicit gestures can unlock/recover it. */
export class V2AttentionAudio {
  private previous: V2Session | null = null;
  private running = false;
  private disposed = false;
  private generation = 0;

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

  startFromGesture(state: V2Session, announceStart = false) {
    if (this.disposed || !allowsAttentionAudio(state)) return;
    this.previous = state;
    if (this.running) return;
    const generation = ++this.generation;
    this.running = true;
    this.reportError(false);
    // Initial cue can be part of this one gesture-bound play() call. Resume
    // and late enable always start in silence, never repeat a past instruction.
    try {
      this.engine.startSession(announceStart ? attentionBoundaryCue(this.script, null, state) : null, () => this.fail(generation));
    } catch { this.fail(generation); }
  }

  observe(state: V2Session) {
    if (this.disposed) return;
    const previous = this.previous;
    this.previous = state;
    if (state.phase === "completed") {
      if (previous?.phase === "completed") return; // the ending tail can finish
      if (!this.running || !previous) { this.stop(); return; }
    } else if (!allowsAttentionAudio(state)) { this.stop(); return; }
    if (!this.running || !previous) return;
    const cue = attentionBoundaryCue(this.script, previous, state);
    if (!cue) return;
    const generation = this.generation;
    try {
      this.engine.playStageCue(cue, 1, () => {
        if (state.phase === "completed" && this.generation === generation) this.stop();
      }, () => this.fail(generation));
    } catch { this.fail(generation); }
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    ++this.generation;
    this.engine.stopSources();
  }

  dispose() {
    if (this.disposed) return;
    this.stop();
    this.disposed = true;
    this.engine.dispose();
  }
}
