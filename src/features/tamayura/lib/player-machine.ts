import type { PlaybackPlan, PlaybackCue } from "./playback-plan-core.ts";
import type { PlaybackNode } from "./session-resolution-core.ts";

// Pure runtime for a previously validated plan. All times are caller-supplied monotonic ms.
// A token identifies a visible control/timer generation; cue tokens survive visible transitions.
export type PlayerPhase = "idle" | "intro" | "practice" | "event" | "choice" | "closure" | "finishing" | "finished" | "exited";
type CueOutcome = "complete" | "failed";
export type PlayerState = {
  phase: PlayerPhase; token: number; run: number; cueSerial: number; lastNowMs: number | null;
  nodeId: string | null; paused: boolean; pauseReason: "manual" | "hidden" | null;
  sessionMs: number; totalPracticeMs: number; practiceMs: number; phaseMs: number;
  nextEvent: number; activeEvent: number | null; sequenceIndex: number;
  pendingCues: number[]; audioWarning: boolean; finishingReady: boolean;
  backgroundActive: boolean; completion: "normal" | "early" | null;
};
type Control = "start" | "tick" | "confirm" | "advance" | "resume" | "restart";
type RunControl = "pause" | "hidden" | "endEarly" | "exit";
export type PlayerAction = { type: Control; token: number; nowMs: number }
  | { type: RunControl; run: number; nowMs: number }
  | { type: "backgroundFailed" | "audioFinished"; run: number; nowMs: number }
  | { type: "choose"; target: string; token: number; nowMs: number }
  | { type: "cueResult"; cueToken: number; outcome: CueOutcome; nowMs: number };
export type PlayerEffect = { type: "unlock" } | { type: "playCue"; cueId: string; repeat: number; cueToken: number }
  | { type: "stopCue"; cueToken: number } | { type: "startBackground"; assetId: string }
  | { type: "stopBackground" } | { type: "finishAudio" } | { type: "pauseAudio" } | { type: "resumeAudio" } | { type: "stopAudio" };
export type PlayerTransition = { state: PlayerState; effects: PlayerEffect[] };
type Panel = { role: "guidance" | "anchor" | "sequence"; lines: string[] };
export type PlayerView = {
  phase: PlayerPhase; token: number; run: number; nodeId: string | null; label: string | null; paused: boolean;
  layout: "single" | "dual"; panels: Panel[]; choices: { label: string; target: string }[];
  confirm: boolean; advanceLabel: string | null; clock: { mode: "subtle" | "exact"; remainingMs: number; durationMs: number } | null;
  audioWarning: boolean; canStart: boolean; canPause: boolean; canResume: boolean;
  canEndEarly: boolean; canExit: boolean; canRestart: boolean; completion: PlayerState["completion"];
};
const ms = (seconds: number) => seconds * 1000;
const terminal = (phase: PlayerPhase) => phase === "finished" || phase === "exited";
const active = (phase: PlayerPhase) => phase !== "idle" && !terminal(phase);
const fresh = (): PlayerState => ({
  phase: "idle", token: 0, run: 0, cueSerial: 0, lastNowMs: null, nodeId: null,
  paused: false, pauseReason: null, sessionMs: 0, totalPracticeMs: 0, practiceMs: 0, phaseMs: 0,
  nextEvent: 0, activeEvent: null, sequenceIndex: 0, pendingCues: [], finishingReady: false,
  audioWarning: false, backgroundActive: false, completion: null,
});

/** Internal core: do not feed untrusted plans directly. Use createPlaybackRuntime at the boundary.
 * No timers, browser APIs, audio, storage or mutation of the caller's plan/state.
 * One clock update reaches at most the next visible boundary. Late surplus is not used to
 * skip unseen text, sequence items or cues. Session time still records active elapsed time.
 * The driver must send hidden before resuming timers, and report cue success/failure exactly once.
 */
export function createValidatedPlaybackMachine(input: PlaybackPlan) {
  const plan = structuredClone(input);
  const nodes = new Map(plan.nodes.map((n) => [n.id, n]));
  // The setting and first confirmed hold instruction are read before the start gesture.
  // Only an instruction-only, unbranched preparation is eligible for this treatment.
  const entry = nodes.get(plan.entryNodeId)!;
  const setting = plan.source.kind === "authored" && entry.role === "preparation" && entry.intro?.advance === "confirm" && entry.practice.mode === "none" && !entry.choices.length && entry.next ? entry : null;
  const first = setting ? nodes.get(setting.next!)! : null;
  const firstConfirmed = first && first.practice.mode !== "none" && first.intro?.advance === "confirm" && first.choices[0]?.when !== "beforePractice" ? first : null;
  const initialState = () => ({ ...fresh(), nodeId: setting?.id ?? null });
  const node = (s: PlayerState): PlaybackNode => nodes.get(s.nodeId!)!;
  const event = (s: PlayerState) => node(s).events[s.activeEvent!];
  const duration = (s: PlayerState) => { const p = node(s).practice; return "durationSeconds" in p ? ms(p.durationSeconds) : Infinity; };
  const guidedEnd = (s: PlayerState) => node(s).intro?.advance === "guided" ? ms(node(s).intro!.visibilitySeconds!) : 0;
  const nextPracticeBoundary = (s: PlayerState) => Math.min(duration(s), node(s).events[s.nextEvent] ? ms(node(s).events[s.nextEvent].offsetSeconds) : Infinity, s.practiceMs < guidedEnd(s) ? guidedEnd(s) : Infinity);
  const sequenceItems = (s: PlayerState) => { const p = node(s).practice; return p.mode === "sequence" ? p.items : []; };
  function sequenceBoundary(s: PlayerState) {
    const items = sequenceItems(s);
    if (!items.length) return Infinity;
    const cycle = items.reduce((sum, i) => sum + ms(i.seconds), 0);
    return Math.floor(s.sequenceIndex / items.length) * cycle + items.slice(0, s.sequenceIndex % items.length + 1).reduce((sum, i) => sum + ms(i.seconds), 0);
  }
  function choicesNow(s: PlayerState): { label: string; target: string }[] {
    if (!s.nodeId || s.paused) return [];
    const n = node(s);
    if (s.phase === "intro" && n.choices[0]?.when === "beforePractice") return n.choices;
    if (s.phase === "choice") return n.choices;
    if ((s.phase === "practice" || (s.phase === "event" && !event(s).required)) && n.practice.mode === "selfPaced" && n.choices[0]?.when === "afterPractice") return n.choices;
    return [];
  }
  function canAdvance(s: PlayerState) {
    if (!s.nodeId || s.paused || !(s.phase === "practice" || (s.phase === "event" && !event(s).required))) return false;
    const n = node(s);
    return (n.practice.mode === "selfPaced" && !n.choices.length) || (n.practice.mode === "timed" && n.practice.allowEarlyAdvance);
  }
  function canConfirm(s: PlayerState) {
    if (s.paused) return false;
    if (s.phase === "intro" || s.phase === "closure") return node(s).intro?.advance === "confirm" && !choicesNow(s).length;
    return s.phase === "event" && event(s).advance === "confirm";
  }
  function view(s: PlayerState): PlayerView {
    const n = s.nodeId ? node(s) : null;
    const anchor: Panel | null = n?.persistentContent ? { role: "anchor", lines: [...n.persistentContent.lines] } : null;
    const guidance = (text: string): Panel => ({ role: "guidance", lines: [text] });
    let panels: Panel[] = [];
    if (s.phase === "idle" && setting) panels = [guidance(setting.intro!.text), ...(firstConfirmed ? [guidance(firstConfirmed.intro!.text)] : [])];
    else if ((s.phase === "intro" || s.phase === "closure" || (s.phase === "choice" && n?.choices[0]?.when === "beforePractice")) && n?.intro) panels = [guidance(n.intro.text), ...(plan.presentation.layout === "dual" && anchor ? [anchor] : [])];
    else if (s.phase === "event") {
      const e = event(s);
      if (e.text) panels = [...(plan.presentation.layout === "dual" && anchor ? [anchor] : []), guidance(e.text)];
      else if (anchor) panels = [anchor];
    } else if (s.phase === "practice" || s.phase === "choice") {
      if (s.phase === "practice" && n?.practice.mode === "sequence") panels = [{ role: "sequence", lines: [n.practice.items[s.sequenceIndex % n.practice.items.length].text] }, ...(anchor ? [anchor] : [])];
      else if (s.phase === "practice" && n?.intro?.advance === "guided" && s.practiceMs < guidedEnd(s)) panels = [guidance(n.intro.text), ...(plan.presentation.layout === "dual" && anchor ? [anchor] : [])];
      else if (anchor) panels = [anchor];
    }
    const timed = n && "durationSeconds" in n.practice && (s.phase === "practice" || s.phase === "event");
    return { phase: s.phase, token: s.token, run: s.run, nodeId: s.nodeId, label: n?.label ?? null, paused: s.paused,
      layout: s.phase !== "idle" && plan.presentation.layout === "dual" && panels.length > 1 ? "dual" : "single", panels,
      choices: choicesNow(s).map(({ label, target }) => ({ label, target })), confirm: canConfirm(s),
      advanceLabel: canAdvance(s) ? n?.practice.mode === "selfPaced" ? n.practice.advanceLabel : "Tovább" : null,
      clock: timed && plan.presentation.clock !== "hidden" ? { mode: plan.presentation.clock, durationMs: duration(s), remainingMs: Math.max(0, duration(s) - s.practiceMs) } : null,
      audioWarning: s.audioWarning, canStart: s.phase === "idle", canPause: active(s.phase) && !s.paused,
      canResume: active(s.phase) && s.paused, canEndEarly: active(s.phase) && s.phase !== "closure" && s.phase !== "finishing",
      canExit: s.phase !== "exited", canRestart: s.phase !== "idle", completion: s.completion };
  }
  function reduce(previous: PlayerState, action: PlayerAction): PlayerTransition {
    const ignored = { state: previous, effects: [] };
    if (!Number.isFinite(action.nowMs) || action.nowMs < 0 || action.nowMs > Number.MAX_SAFE_INTEGER || (previous.lastNowMs !== null && action.nowMs < previous.lastNowMs)) return ignored;
    if (action.type === "cueResult" ? !previous.pendingCues.includes(action.cueToken) : "run" in action ? action.run !== previous.run : action.token !== previous.token) return ignored;
    const s: PlayerState = { ...previous, pendingCues: [...previous.pendingCues] };
    const effects: PlayerEffect[] = [];
    const now = action.nowMs;
    const bump = () => { s.token++; };
    const phase = (p: PlayerPhase) => { s.phase = p; s.phaseMs = 0; bump(); };
    function playCue(cue: PlaybackCue) {
      const token = ++s.cueSerial;
      s.pendingCues.push(token);
      effects.push({ type: "playCue", cueId: cue.cueId, repeat: cue.repeat, cueToken: token });
    }
    function stopAudio() { s.pendingCues = []; s.backgroundActive = false; effects.push({ type: "stopAudio" }); }
    function complete() { stopAudio(); s.activeEvent = null; phase("finished"); }
    function finish() {
      s.activeEvent = null;
      if (s.pendingCues.length || s.backgroundActive) { phase("finishing"); effects.push({ type: "finishAudio" }); }
      else complete();
    }
    function enter(id: string, confirmedIntro = false) {
      s.nodeId = id; s.practiceMs = 0; s.nextEvent = 0; s.activeEvent = null; s.sequenceIndex = 0;
      const n = node(s);
      if (n.role === "closure") {
        s.completion = id === plan.earlyClosureNodeId ? "early" : "normal";
        phase("closure");
        if (!n.intro) finish(); else if (n.intro.cue) playCue(n.intro.cue);
      } else if (n.intro && n.intro.advance !== "guided" && !confirmedIntro) { phase("intro"); if (n.intro.cue) playCue(n.intro.cue); }
      else { phase("practice"); if (n.intro?.cue) playCue(n.intro.cue); }
    }
    function nextNode() { enter(node(s).next!); }
    function afterHold() {
      s.activeEvent = null;
      const n = node(s);
      if (n.endCue) playCue(n.endCue);
      if (n.choices.length) phase("choice");
      else nextNode();
    }
    function afterIntro() {
      if (s.phase === "closure") { finish(); return; }
      if (node(s).practice.mode === "none") { if (node(s).choices.length) phase("choice"); else nextNode(); }
      else phase("practice");
    }
    function startEvent() {
      s.activeEvent = s.nextEvent++; const e = event(s);
      if (e.text) phase("event");
      if (e.cue) playCue(e.cue);
      if (!e.text) { s.activeEvent = null; bump(); }
    }
    function settlePractice() {
      if (s.practiceMs >= duration(s)) { afterHold(); return; }
      const next = node(s).events[s.nextEvent];
      if (next && s.practiceMs >= ms(next.offsetSeconds)) { startEvent(); return; }
      if (s.practiceMs >= sequenceBoundary(s)) { s.sequenceIndex++; bump(); }
    }
    function finishEvent() {
      s.activeEvent = null; phase("practice"); settlePractice();
    }
    function addPractice(delta: number) { s.practiceMs += delta; s.totalPracticeMs += delta; }
    function advanceClock() {
      const delta = s.lastNowMs === null ? 0 : now - s.lastNowMs;
      s.lastNowMs = now;
      if (!active(s.phase) || s.paused) return;
      s.sessionMs += delta;
      if (s.phase === "intro") {
        const intro = node(s).intro!;
        if (intro.advance === "auto") { s.phaseMs = Math.min(ms(intro.visibilitySeconds!), s.phaseMs + delta); if (s.phaseMs >= ms(intro.visibilitySeconds!)) afterIntro(); }
      } else if (s.phase === "practice") {
        const boundary = Math.min(nextPracticeBoundary(s), sequenceBoundary(s));
        addPractice(Math.max(0, Math.min(delta, boundary - s.practiceMs))); settlePractice();
      } else if (s.phase === "event") {
        const e = event(s);
        if (e.advance === "confirm") return;
        const textLimit = e.text ? ms(e.visibilitySeconds!) : Infinity;
        const practiceLimit = e.pausePracticeClock ? Infinity : nextPracticeBoundary(s) - s.practiceMs;
        const used = Math.max(0, Math.min(delta, textLimit - s.phaseMs, practiceLimit));
        s.phaseMs += used;
        if (!e.pausePracticeClock) addPractice(used);
        if (s.phaseMs >= textLimit || (!e.pausePracticeClock && s.practiceMs >= nextPracticeBoundary(s))) {
          finishEvent();
        }
      }
    }
    function begin() {
      if (active(s.phase)) stopAudio();
      const token = s.token, run = s.run, cueSerial = s.cueSerial;
      Object.assign(s, fresh(), { token, run: run + 1, cueSerial, lastNowMs: now });
      effects.push({ type: "unlock" });
      if (plan.audio.background) { effects.push({ type: "startBackground", assetId: plan.audio.background.assetId }); s.backgroundActive = true; }
      if ("openingCue" in plan.audio && plan.audio.openingCue) playCue({ cueId: plan.audio.openingCue, repeat: 1 });
      if (setting) {
        if (setting.intro?.cue) playCue(setting.intro.cue);
        enter(setting.next!, Boolean(firstConfirmed));
      } else enter(plan.entryNodeId);
    }
    if (action.type === "start" || action.type === "restart") {
      if (action.type === "start" ? s.phase !== "idle" : s.phase === "idle") return ignored;
      begin(); return { state: s, effects };
    }
    if (action.type === "exit") {
      if (s.phase === "exited") return ignored;
      stopAudio(); s.paused = false; s.pauseReason = null; s.activeEvent = null; s.lastNowMs = now; phase("exited"); return { state: s, effects };
    }
    if (!active(s.phase)) return ignored;
    if (action.type === "hidden" || action.type === "pause") {
      if (s.paused) return ignored;
      // Hidden is fail-safe: discard an unobserved background gap. Manual pause accounts
      // for foreground time up to the next boundary; never silently traverses more than one.
      if (action.type === "pause") advanceClock();
      if (!active(s.phase)) return { state: s, effects };
      s.paused = true; s.pauseReason = action.type === "hidden" ? "hidden" : "manual"; s.lastNowMs = now; bump(); effects.push({ type: "pauseAudio" });
      return { state: s, effects };
    }
    if (action.type === "resume") {
      if (!s.paused) return ignored;
      s.paused = false; s.pauseReason = null; s.lastNowMs = now; bump(); effects.push({ type: "resumeAudio" });
      if (s.phase === "finishing" && s.finishingReady) complete();
      return { state: s, effects };
    }
    if (action.type === "endEarly") {
      if (!view(s).canEndEarly) return ignored;
      // Do not start an unseen cue just because the user decided to end now.
      if (!s.paused && s.lastNowMs !== null) s.sessionMs += now - s.lastNowMs;
      if (s.paused) effects.push({ type: "resumeAudio" });
      s.paused = false; s.pauseReason = null; s.lastNowMs = now; enter(plan.earlyClosureNodeId); return { state: s, effects };
    }
    if (action.type === "backgroundFailed") {
      if (!s.backgroundActive) return ignored;
      s.backgroundActive = false; s.audioWarning = true; effects.push({ type: "stopBackground" });
      return { state: s, effects };
    }
    if (action.type === "audioFinished") {
      if (s.phase !== "finishing") return ignored;
      if (s.paused) s.finishingReady = true; else complete();
      return { state: s, effects };
    }
    if (action.type === "cueResult") {
      s.pendingCues = s.pendingCues.filter((token) => token !== action.cueToken);
      if (action.outcome === "failed") s.audioWarning = true;
      return { state: s, effects };
    }
    if (s.paused) return ignored;
    const allowed = action.type === "tick" || (action.type === "confirm" && canConfirm(s)) || (action.type === "advance" && canAdvance(s)) || (action.type === "choose" && choicesNow(s).some((c) => c.target === action.target));
    if (!allowed) return ignored;
    advanceClock();
    if (action.type === "tick" || s.token !== previous.token) return { state: s, effects };
    if (action.type === "choose") { enter(action.target); }
    else if (action.type === "advance") afterHold();
    else if (action.type === "confirm") {
      if (s.phase === "event") finishEvent();
      else afterIntro();
    }
    return { state: s, effects };
  }
  return { initialState, reduce, view };
}
export type PlaybackMachine = ReturnType<typeof createValidatedPlaybackMachine>;
