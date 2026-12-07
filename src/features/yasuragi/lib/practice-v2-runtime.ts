/**
 * Y1b: a pure, in-memory v2 practice runtime. NO import, persistence, publication, or UI wiring.
 * Use ONLY with the exact, immutable draft accepted by inspectPracticeV2.
 * All tick deltas are monotonic milliseconds, capped at one second; do not catch up background time.
 */
import type { V2ChoiceOption, V2Cue, V2ExitStep, V2Node, V2Practice, V2Text } from "./practice-v2-types";
import { inspectPracticeV2 } from "./practice-v2-validator.ts";

export type V2PauseReason = "manual" | "pose_info" | "exit_confirm" | "background" | "pose_switch";
export type V2HoldSwitch = { nodeId: string; fromPoseId: string; toPoseId: string };
export type V2Phase = "prestart" | "active" | "exit" | "decision" | "completed" | "aborted";
export type V2Session = {
  phase: V2Phase;
  nodeId: string | null;
  /** Active, decision or exit-phase clock; resets on each phase boundary. */
  localMs: number;
  /** Active practice time, including decision and exit phases; never prestart or paused time. */
  elapsedMs: number;
  pauseReasons: V2PauseReason[];
  /** A pre-start choice is selected before the independent Start event. */
  entryOptionId: string | null;
  chosenOptions: Record<string, string>;
  /** Selected visible poses for the current hold/sequence only, in display order. */
  visiblePoseIds: string[];
  /** A shown cue is never restarted after a pose change or pause. */
  shownCueIds: string[];
  visibleCue: { id: string; startedAtMs: number } | null;
  pendingHoldSwitch: V2HoldSwitch | null;
  /** Index of the confirmed-progress exit step, not derived solely from elapsed time. */
  exitStepIndex: number | null;
};
export type V2Event =
  | { type: "pick_entry"; optionId: string }
  | { type: "start" }
  | { type: "tick"; deltaMs: number }
  | { type: "finish" }
  | { type: "advance_exit_step"; nodeId: string; stepId: string }
  | { type: "choose_option"; optionId: string }
  /** Sequence image-slot substitution only. Holds use an explicit paused transition. */
  | { type: "select_pose"; poseId: string; atIndex: number }
  | { type: "request_hold_switch"; transition: V2HoldSwitch }
  | { type: "confirm_hold_switch"; transition: V2HoldSwitch }
  | { type: "cancel_hold_switch"; transition: V2HoldSwitch }
  | { type: "pause"; reason: V2PauseReason }
  | { type: "resume"; reason: V2PauseReason }
  | { type: "confirm_exit" };
export type V2MainText = { kind: "T" | "M" | "D" | "exit"; text: V2Text; cueId?: string; followupId?: string };
export type V2ExitStepView = { id: string; index: number; count: number; ready: boolean; remainingSec: number };
export type V2View = {
  phase: V2Phase;
  nodeId: string | null;
  name: string | null;
  paused: boolean;
  localSec: number;
  elapsedSec: number;
  visiblePoseIds: string[];
  text: V2MainText | null;
  options: V2ChoiceOption[];
  entryOptionId: string | null;
  canStart: boolean;
  canFinish: boolean;
  exitStep: V2ExitStepView | null;
  canAdvanceExitStep: boolean;
};
const active = (option: V2ChoiceOption) => option.availability !== "blocked_missing_pose";

function nodeMap(script: V2Practice): Map<string, V2Node> {
  return new Map(script.nodes.map(node => [node.id, node]));
}
function currentNode(script: V2Practice, id: string | null): V2Node | null {
  return id === null ? null : nodeMap(script).get(id) ?? null;
}
function isRunning(s: V2Session) {
  return (s.phase === "active" || s.phase === "decision" || s.phase === "exit") && s.pauseReasons.length === 0;
}
function guidedExit(node: V2Node | null, s: V2Session): { step: V2ExitStep; index: number; count: number; endMs: number } | null {
  if (s.phase !== "exit" || s.exitStepIndex === null || !node || node.type === "choice" || node.timing.mode !== "self_paced") return null;
  const steps = node.timing.exit.steps;
  const index = s.exitStepIndex;
  if (!steps || !steps[index]) return null;
  return { step: steps[index], index, count: steps.length, endMs: steps.slice(0, index + 1).reduce((sum, item) => sum + item.durationSec * 1000, 0) };
}
/** The authored clock stops at a step's minimum until the user confirms. */
export function isV2ExitWaiting(script: V2Practice, s: V2Session): boolean {
  const current = guidedExit(currentNode(script, s.nodeId), s);
  return current !== null && s.localMs >= current.endMs;
}
function enterExit(state: V2Session, node: V2Node): V2Session {
  return { ...state, phase: "exit", localMs: 0, visibleCue: null,
    exitStepIndex: node.type !== "choice" && node.timing.mode === "self_paced" && node.timing.exit.steps ? 0 : null };
}
function initialPoses(node: V2Node): string[] {
  return node.type === "hold" ? [node.poseId] : node.type === "sequence" ? [...node.poseIds] : [];
}
function cueApplies(c: V2Cue, poseIds: readonly string[]) {
  return c.poseIds === undefined || c.poseIds.some(poseId => poseIds.includes(poseId));
}
/** Only a just-due cue may start; an expired start window cannot be replayed later. */
function refreshCue(s: V2Session, node: V2Node): V2Session {
  if (node.type === "choice" || s.phase !== "active") return s;
  const maxMs = node.timing.mode === "fixed" ? node.timing.durationSec * 1000 : node.timing.maxActiveSec * 1000;
  let cue = s.visibleCue;
  if (cue) {
    const original = node.guidance.cues.find(c => c.id === cue!.id);
    if (!original || !cueApplies(original, s.visiblePoseIds) || s.localMs >= cue.startedAtMs + original.maxVisibleSec * 1000) cue = null;
  }
  if (cue) {
    const previous = node.guidance.cues.find(c => c.id === cue!.id);
    if (previous && s.localMs < cue.startedAtMs + previous.minVisibleSec * 1000) {
      return cue === s.visibleCue ? s : { ...s, visibleCue: cue };
    }
  }
  // The last eligible authored cue wins, but never queue missed cues after a tab pause.
  const due = node.guidance.cues.filter(c => !s.shownCueIds.includes(c.id) &&
    s.localMs >= c.atLocalSec * 1000 && s.localMs <= c.latestStartLocalSec * 1000 &&
    s.localMs + c.minVisibleSec * 1000 <= maxMs && cueApplies(c, s.visiblePoseIds));
  if (due.length === 0) return cue === s.visibleCue ? s : { ...s, visibleCue: cue };
  const next = due[due.length - 1];
  return { ...s, visibleCue: { id: next.id, startedAtMs: s.localMs }, shownCueIds: [...s.shownCueIds, next.id] };
}
function enterNode(script: V2Practice, state: V2Session, nodeId: string): V2Session {
  if (nodeId === script.endNodeId) return { ...state, phase: "completed", nodeId: null, localMs: 0, visiblePoseIds: [], visibleCue: null, shownCueIds: [], pauseReasons: [], pendingHoldSwitch: null, exitStepIndex: null };
  const node = currentNode(script, nodeId);
  if (!node) throw new Error(`v2 runtime: missing node ${nodeId}`);
  const s: V2Session = { ...state, nodeId, phase: node.type === "choice" ? "decision" : "active", localMs: 0,
    visiblePoseIds: initialPoses(node), visibleCue: null, shownCueIds: [], pendingHoldSwitch: null, exitStepIndex: null };
  return refreshCue(s, node);
}
function takeOption(script: V2Practice, state: V2Session, node: V2Node, optionId: string): V2Session {
  if (node.type !== "choice") return state;
  const option = node.options.find(o => active(o) && o.id === optionId);
  if (!option) return state;
  return enterNode(script, { ...state, chosenOptions: { ...state.chosenOptions, [node.id]: optionId } }, option.nextNodeId);
}
/** Validates structure once. A structurally valid draft is NOT an authorization to play/publish. */
export function createV2Session(script: V2Practice): V2Session {
  const checked = inspectPracticeV2(script);
  if (!checked.report.ok) throw new Error(`v2 runtime requires a structurally valid draft: ${checked.report.errors[0]?.code ?? "invalid"}`);
  return { phase: "prestart", nodeId: null, localMs: 0, elapsedMs: 0, pauseReasons: [], entryOptionId: null,
    chosenOptions: {}, visiblePoseIds: [], visibleCue: null, shownCueIds: [], pendingHoldSwitch: null, exitStepIndex: null };
}
/** Pure transition: ignores invalid user actions and does not mutate input. */
export function reduceV2Session(script: V2Practice, state: V2Session, event: V2Event): V2Session {
  if (state.phase === "completed" || state.phase === "aborted") return state;
  if (event.type === "pause") {
    if (event.reason === "pose_switch") return state; // only an explicit transition may acquire this pause
    return state.pauseReasons.includes(event.reason) ? state : { ...state, pauseReasons: [...state.pauseReasons, event.reason] };
  }
  if (event.type === "resume") {
    if (event.reason === "exit_confirm" || event.reason === "pose_switch") return state; // explicit completion/cancellation only
    return state.pauseReasons.includes(event.reason) ? { ...state, pauseReasons: state.pauseReasons.filter(r => r !== event.reason) } : state;
  }
  if (event.type === "confirm_exit") {
    if (!state.pauseReasons.includes("exit_confirm")) return state;
    return { ...state, phase: "aborted", nodeId: null, localMs: 0, pauseReasons: [], visiblePoseIds: [], visibleCue: null, shownCueIds: [], pendingHoldSwitch: null, exitStepIndex: null };
  }
  if (state.pauseReasons.includes("exit_confirm")) return state;
  if (event.type === "pick_entry") {
    if (state.phase !== "prestart" || script.entry.type !== "prestart_choice") return state;
    return script.entry.options.some(o => o.id === event.optionId && active(o)) ? { ...state, entryOptionId: event.optionId } : state;
  }
  if (event.type === "start") {
    if (state.phase !== "prestart" || state.pauseReasons.length) return state;
    if (script.entry.type === "direct") return enterNode(script, state, script.entry.nextNodeId);
    const option = script.entry.options.find(o => o.id === state.entryOptionId && active(o));
    return option ? enterNode(script, state, option.nextNodeId) : state;
  }
  if (event.type === "request_hold_switch") {
    const node = currentNode(script, state.nodeId);
    const t = event.transition;
    if (!isRunning(state) || state.phase !== "active" || state.pendingHoldSwitch || node?.type !== "hold" ||
      t.nodeId !== node.id || t.fromPoseId !== state.visiblePoseIds[0] || t.fromPoseId === t.toPoseId ||
      ![node.poseId, ...(node.alternatives ?? [])].includes(t.toPoseId)) return state;
    return { ...state, pendingHoldSwitch: { ...t }, pauseReasons: [...state.pauseReasons, "pose_switch"] };
  }
  if (event.type === "confirm_hold_switch" || event.type === "cancel_hold_switch") {
    const pending = state.pendingHoldSwitch;
    const node = currentNode(script, state.nodeId);
    const t = event.transition;
    if (!pending || state.phase !== "active" || node?.type !== "hold" || !state.pauseReasons.includes("pose_switch") ||
      state.pauseReasons.includes("pose_info") || pending.nodeId !== node.id || pending.fromPoseId !== state.visiblePoseIds[0] ||
      pending.nodeId !== t.nodeId || pending.fromPoseId !== t.fromPoseId || pending.toPoseId !== t.toPoseId ||
      ![node.poseId, ...(node.alternatives ?? [])].includes(pending.toPoseId)) return state;
    const next: V2Session = { ...state, pendingHoldSwitch: null, pauseReasons: state.pauseReasons.filter(r => r !== "pose_switch") };
    // Cancellation does not start any cue. Confirmation never resets the active clock or shown history.
    return event.type === "cancel_hold_switch" ? next : refreshCue({ ...next, visiblePoseIds: [pending.toPoseId] }, node);
  }
  if (!isRunning(state)) return state;
  const node = currentNode(script, state.nodeId);
  if (!node) throw new Error("v2 runtime: active node missing");
  if (event.type === "select_pose") {
    if (state.phase !== "active" || !Number.isSafeInteger(event.atIndex)) return state;
    if (node.type !== "sequence" || event.atIndex < 0 || event.atIndex >= node.poseIds.length) return state;
    const allowed = [node.poseIds[event.atIndex], ...(node.substitutions?.find(s => s.atIndex === event.atIndex)?.poseIds ?? [])];
    if (!allowed.includes(event.poseId) || state.visiblePoseIds[event.atIndex] === event.poseId) return state;
    const visiblePoseIds = [...state.visiblePoseIds]; visiblePoseIds[event.atIndex] = event.poseId;
    return refreshCue({ ...state, visiblePoseIds }, node);
  }
  if (event.type === "choose_option") return state.phase === "decision" ? takeOption(script, state, node, event.optionId) : state;
  if (event.type === "finish") {
    if (state.phase !== "active" || node.type === "choice" || node.timing.mode !== "self_paced") return state;
    return enterExit(state, node);
  }
  const currentExit = guidedExit(node, state);
  if (event.type === "advance_exit_step") {
    if (!currentExit || node.type === "choice" || event.nodeId !== node.id || event.stepId !== currentExit.step.id || state.localMs < currentExit.endMs) return state;
    return currentExit.index + 1 < currentExit.count ? { ...state, exitStepIndex: currentExit.index + 1 } : enterNode(script, state, node.nextNodeId);
  }
  if (event.type !== "tick") return state;
  if (!Number.isSafeInteger(event.deltaMs) || event.deltaMs < 1 || event.deltaMs > 1000) {
    throw new RangeError("v2 runtime: tick delta must be 1..1000 ms; never replay background elapsed time");
  }
  if (currentExit) {
    const consumed = Math.min(event.deltaMs, Math.max(0, currentExit.endMs - state.localMs));
    // Never auto-advance, including when a browser callback crosses the minimum.
    return consumed === 0 ? state : { ...state, localMs: state.localMs + consumed, elapsedMs: state.elapsedMs + consumed };
  }
  const durationMs = state.phase === "decision" ? (node.type === "choice" ? node.durationSec * 1000 : 0)
    : state.phase === "exit" ? (node.type !== "choice" && node.timing.mode === "self_paced" ? node.timing.exit.durationSec * 1000 : 0)
    : node.type !== "choice" ? (node.timing.mode === "fixed" ? node.timing.durationSec * 1000 : node.timing.maxActiveSec * 1000) : 0;
  if (durationMs < 1) throw new Error("v2 runtime: invalid phase duration");
  const consumed = Math.min(event.deltaMs, Math.max(0, durationMs - state.localMs));
  const next: V2Session = { ...state, localMs: state.localMs + consumed, elapsedMs: state.elapsedMs + consumed };
  if (next.localMs < durationMs) return refreshCue(next, node);
  // Deliberately discard any overshoot: never skip the start of a new node/exit instruction.
  if (state.phase === "decision") {
    if (node.type !== "choice") throw new Error("v2 runtime: invalid decision");
    return takeOption(script, next, node, node.defaultOptionId);
  }
  if (state.phase === "active" && node.type !== "choice" && node.timing.mode === "self_paced") {
    return enterExit(next, node);
  }
  if (node.type === "choice") throw new Error("v2 runtime: invalid node");
  return enterNode(script, next, node.nextNodeId);
}
/** Exit-dialog cancellation is not a generic resume: preserve all prior independent pause reasons. */
export function cancelV2Exit(state: V2Session): V2Session {
  return state.pauseReasons.includes("exit_confirm") ? { ...state, pauseReasons: state.pauseReasons.filter(r => r !== "exit_confirm") } : state;
}
/** UI-facing read-only projection; never resolves public image URLs or authorizes preview. */
export function viewV2Session(script: V2Practice, s: V2Session): V2View {
  const node = currentNode(script, s.nodeId);
  const currentExit = guidedExit(node, s);
  let text: V2MainText | null = null;
  if (s.phase === "prestart" && script.entry.type === "prestart_choice") text = { kind: "D", text: script.entry.question };
  else if (node?.type === "choice" && s.phase === "decision") text = { kind: "D", text: node.question };
  else if (node && node.type !== "choice" && s.phase === "exit" && node.timing.mode === "self_paced") text = { kind: "exit", text: currentExit?.step.text ?? node.timing.exit.text };
  else if (node && node.type !== "choice" && s.phase === "active" && !s.pendingHoldSwitch) {
    const cue = node.guidance.cues.find(c => c.id === s.visibleCue?.id);
    // M is an overlay, not a reset of the persistent T timeline. If an M
    // is skipped, late or pose-scoped, the shared T still follows active time.
    if (cue) text = { kind: "M", text: cue.text, cueId: cue.id };
    else {
      let followup: NonNullable<typeof node.guidance.tFollowups>[number] | undefined;
      for (const candidate of node.guidance.tFollowups ?? []) {
        if (candidate.atLocalSec * 1000 > s.localMs) break;
        followup = candidate;
      }
      text = followup ? { kind: "T", text: followup.text, followupId: followup.id } : { kind: "T", text: node.guidance.t };
    }
  }
  const options = s.phase === "prestart" && script.entry.type === "prestart_choice" ? script.entry.options.filter(active)
    : s.phase === "decision" && node?.type === "choice" ? node.options.filter(active) : [];
  return { phase: s.phase, nodeId: s.nodeId, name: node?.name ?? null, paused: s.pauseReasons.length > 0,
    localSec: s.localMs / 1000, elapsedSec: s.elapsedMs / 1000, visiblePoseIds: [...(currentExit?.step.poseIds ?? s.visiblePoseIds)],
    text, options, entryOptionId: s.entryOptionId,
    exitStep: currentExit ? { id: currentExit.step.id, index: currentExit.index, count: currentExit.count,
      ready: s.localMs >= currentExit.endMs, remainingSec: Math.max(0, Math.ceil((currentExit.endMs - s.localMs) / 1000)) } : null,
    canAdvanceExitStep: currentExit !== null && isRunning(s) && s.localMs >= currentExit.endMs,
    canStart: s.phase === "prestart" && s.pauseReasons.length === 0 && (script.entry.type === "direct" || s.entryOptionId !== null),
    canFinish: isRunning(s) && s.phase === "active" && node !== null && node.type !== "choice" && node.timing.mode === "self_paced" };
}
