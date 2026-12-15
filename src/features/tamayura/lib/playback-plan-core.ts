import type { AuthoredPlaybackPlan, PlaybackNode, DurationSummary } from "./session-resolution-core.ts";
import type { DefinitionIssue } from "./definition-semantics.ts";
import { TAMAYURA_LIMITS as L } from "./attention-vocabulary.ts";
import { CUSTOM_CUES, MIN_STAGE_SECONDS, MAX_STAGE_SECONDS, MAX_STAGES, MAX_REPEATS } from "../../meditations/lib/custom-meditation-types.ts";

export type PlaybackCue = { cueId: string; repeat: number };
export type PlaybackAudioCatalogue = { cueIds: string[]; openingAvailable: boolean; backgroundAssetIds: string[] };
export type FreePlaybackPlan = Omit<AuthoredPlaybackPlan, "source" | "audio"> & {
  source: { kind: "free" };
  audio: { background: { assetId: string } | null; openingCue: "opening-signature" | null };
};
export type PlaybackPlan = AuthoredPlaybackPlan | FreePlaybackPlan;
export const MAX_FREE_PRACTICE_SECONDS = MAX_STAGE_SECONDS * MAX_STAGES;
const declaredCues = new Set<string>(CUSTOM_CUES.map((c) => c.id));
const successors = (n: PlaybackNode) => n.choices.length ? n.choices.map((c) => c.target) : n.next ? [n.next] : [];

/** Only called after structural validation. Recompute summary with memoized DAG traversal.
 * No route enumeration, no clocks, no IO. Invalid graph returns null. */
export function summarizePlayback(nodes: readonly PlaybackNode[], entry: string): DurationSummary | null {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const memo = new Map<string, DurationSummary>();
  const active = new Set<string>();
  function visit(id: string): DurationSummary | null {
    if (memo.has(id)) return memo.get(id)!;
    const n = byId.get(id);
    if (!n || active.has(id)) return null;
    active.add(id);
    const tails: DurationSummary[] = [];
    for (const target of successors(n)) {
      const tail = visit(target);
      if (!tail) return null;
      tails.push(tail);
    }
    const timed = "durationSeconds" in n.practice ? n.practice.durationSeconds : 0;
    const guaranteed = n.practice.mode === "timed" && n.practice.allowEarlyAdvance ? 0 : timed;
    const self = n.practice.mode === "selfPaced";
    const estimate = n.practice.mode === "selfPaced" ? n.practice.estimatedSeconds ?? 0 : 0;
    const min = (f: keyof DurationSummary) => tails.length ? Math.min(...tails.map((t) => Number(t[f]))) : 0;
    const max = (f: keyof DurationSummary) => tails.length ? Math.max(...tails.map((t) => Number(t[f]))) : 0;
    const result = {
      minNominalTimedSeconds: timed + min("minNominalTimedSeconds"), maxNominalTimedSeconds: timed + max("maxNominalTimedSeconds"),
      minGuaranteedTimedSeconds: guaranteed + min("minGuaranteedTimedSeconds"), hasSelfPaced: self || tails.some((t) => t.hasSelfPaced),
      hasUnestimatedSelfPaced: (n.practice.mode === "selfPaced" && n.practice.estimatedSeconds === undefined) || tails.some((t) => t.hasUnestimatedSelfPaced),
      minKnownSelfPacedEstimateSeconds: estimate + min("minKnownSelfPacedEstimateSeconds"), maxKnownSelfPacedEstimateSeconds: estimate + max("maxKnownSelfPacedEstimateSeconds"),
    };
    active.delete(id); memo.set(id, result); return result;
  }
  return visit(entry);
}

/** Semantic pass for a structurally parsed plan. A runtime plan is not a publication receipt.
 * All branches are checked; a finite repeat is represented by distinct unrolled nodes.
 * Reject unresolved time transfer and actual graph cycles rather than guessing semantics. */
export function inspectPlaybackSemantics(plan: PlaybackPlan, catalogue: PlaybackAudioCatalogue): DefinitionIssue[] {
  const issues: DefinitionIssue[] = [];
  function issue(code: string, path: string, message: string) { if (issues.length < 200) issues.push({ code, path, message }); }
  const free = plan.source.kind === "free";
  const available = new Set(catalogue.cueIds);
  const nodes = new Map(plan.nodes.map((n) => [n.id, n]));
  const { entryNodeId, closureNodeId, earlyClosureNodeId } = plan;
  const boundaries = [entryNodeId, closureNodeId, earlyClosureNodeId];
  if (new Set(boundaries).size !== 3 || boundaries.some((id) => !nodes.has(id))) issue("playback-boundary", "nodes", "Entry and distinct closures must exist.");
  if (nodes.size !== plan.nodes.length) issue("playback-duplicate", "nodes", "Duplicate node IDs.");
  if (!free && (nodes.get(entryNodeId)?.role !== "preparation" || nodes.get(entryNodeId)?.intro?.advance !== "confirm")) issue("playback-entry", "entryNodeId", "Authored entry must be confirmed preparation.");
  if (free && nodes.get(entryNodeId)?.role !== "practice") issue("playback-entry", "entryNodeId", "Free entry must be a practice stage.");
  for (const id of [closureNodeId, earlyClosureNodeId]) if (nodes.get(id)?.role !== "closure") issue("playback-closure", "nodes", "Designated closures need closure role.");
  if (plan.presentation.layout === "dual" && (free || !plan.nodes.some((n) => n.persistentContent))) issue("playback-layout", "presentation", "Dual layout requires authored persistent content.");
  if (plan.audio.background && (!free || !catalogue.backgroundAssetIds.includes(plan.audio.background.assetId))) issue("playback-background", "audio.background", "Background asset is not available for this plan.");
  if ("openingCue" in plan.audio && plan.audio.openingCue && (!free || !catalogue.openingAvailable)) issue("playback-opening", "audio.openingCue", "Reserved opening cue is unavailable.");
  function checkCue(c: PlaybackCue | undefined, path: string) {
    if (c && (!declaredCues.has(c.cueId) || !available.has(c.cueId) || !Number.isInteger(c.repeat) || c.repeat < 1 || c.repeat > MAX_REPEATS)) issue("playback-cue", path, "Invalid or unavailable cue.");
  }
  const eventIds = new Set<string>();
  let eventCount = 0, stageCount = 0;
  for (const n of plan.nodes) {
    const p = `nodes.${n.id}`;
    const practice = n.practice;
    const duration = "durationSeconds" in practice ? practice.durationSeconds : null;
    checkCue(n.intro?.cue, `${p}.intro.cue`); checkCue(n.endCue, `${p}.endCue`);
    if (n.intro && (n.intro.advance !== "confirm" ? n.intro.visibilitySeconds === undefined : n.intro.visibilitySeconds !== undefined)) issue("playback-intro", p, "Automatic reading needs a time; confirmation has no deadline.");
    if (n.intro?.advance === "guided" && (n.role !== "practice" || practice.mode !== "timed" || practice.allowEarlyAdvance || !n.persistentContent || n.choices.length || (n.intro.visibilitySeconds ?? 0) < 15 || (n.intro.visibilitySeconds ?? 0) >= practice.durationSeconds)) issue("playback-guided-intro", p, "Guided reading requires a bounded non-skippable timed hold and persistent content.");
    if (n.role === "closure") {
      if (![closureNodeId, earlyClosureNodeId].includes(n.id) || n.next !== null || n.choices.length || n.events.length || practice.mode !== "none" || n.persistentContent || n.endCue || (free ? n.intro !== null : n.intro?.advance !== "confirm")) issue("playback-closure", p, "Invalid terminal closure.");
      continue;
    }
    if (free) {
      stageCount++;
      if (n.role !== "practice" || practice.mode !== "timed" || practice.allowEarlyAdvance || practice.durationSeconds < MIN_STAGE_SECONDS || practice.durationSeconds > MAX_STAGE_SECONDS || n.intro || n.events.length || n.choices.length) issue("playback-free-stage", p, "Free stage must be a bounded linear timed hold.");
    } else if (n.endCue) issue("playback-end-cue", p, "Stage end cues are reserved for free stages in this version.");
    if (practice.mode === "none" && (!n.intro || n.persistentContent)) issue("playback-empty", p, "An instruction-only node must have an intro and no persistent hold.");
    if (practice.mode === "sequence" && (practice.items.reduce((s, item) => s + item.seconds, 0) * practice.repeatCount !== duration || practice.durationSeconds > L.maxPracticeSeconds)) issue("playback-sequence", p, "Sequence duration does not match its bounded items.");
    if (n.choices.length) {
      const phase = n.choices[0].when;
      if (n.next !== null || new Set(n.choices.map((c) => c.target)).size !== n.choices.length || new Set(n.choices.map((c) => c.label)).size !== n.choices.length || n.choices.some((c) => c.when !== phase) || phase === "duringPractice" || (phase === "beforePractice" && (practice.mode !== "none" || n.intro?.advance !== "confirm"))) issue("playback-choice", p, "Choices must have explicit, unique targets and a supported common phase.");
    } else if (!n.next) issue("playback-target", p, "A nonterminal node needs a target.");
    if (successors(n).some((id) => !nodes.has(id) || id === earlyClosureNodeId)) issue("playback-target", p, "Unknown or early-closure normal target.");
    if ((practice.mode === "none" || practice.mode === "sequence") && n.events.length) issue("playback-event-mode", p, "Events require a timed or self-paced hold.");
    let lastOffset = 0, occupiedUntil = n.intro?.advance === "guided" ? n.intro.visibilitySeconds ?? 0 : 0;
    for (const e of n.events) {
      eventCount++;
      const ep = `${p}.events.${e.id}`;
      if (eventIds.has(e.id)) issue("playback-duplicate", ep, "Duplicate event ID.");
      eventIds.add(e.id);
      checkCue(e.cue, ep);
      if ((!e.text && !e.cue) || (!e.required && e.advance === "confirm") || (e.required && e.text && (e.advance !== "confirm" || !e.pausePracticeClock)) || (e.advance === "confirm" && (!e.text || !e.pausePracticeClock || e.visibilitySeconds !== undefined)) || (e.text && e.advance === "auto" && e.visibilitySeconds === undefined) || (!e.text && (e.visibilitySeconds !== undefined || e.pausePracticeClock || e.advance !== "auto"))) issue("playback-event", ep, "Invalid event reading or confirmation semantics.");
      if (e.required && (practice.mode === "selfPaced" || (practice.mode === "timed" && practice.allowEarlyAdvance))) issue("playback-essential", ep, "Early advance could skip a required event.");
      const occupied = e.pausePracticeClock ? 0 : e.visibilitySeconds ?? 0;
      if (e.offsetSeconds <= lastOffset || e.offsetSeconds < occupiedUntil || (duration !== null && (e.offsetSeconds >= duration || e.offsetSeconds + occupied > duration))) issue("playback-event-offset", ep, "Event order, overlap or practice boundary is invalid.");
      lastOffset = e.offsetSeconds; occupiedUntil = e.offsetSeconds + occupied;
    }
  }
  if (eventCount > L.totalEvents || (free && (stageCount < 1 || stageCount > MAX_STAGES))) issue("playback-limit", "nodes", "Event or stage limit exceeded.");
  if (issues.length) return issues;
  // Check normal reachability and all paths, not merely the existence of one route.
  const active = new Set<string>(), reached = new Set<string>(), hasPracticeOnEveryPath = new Map<string, boolean>();
  function walk(id: string): boolean {
    if (active.has(id)) { issue("playback-cycle", "nodes", "Normal graph must be acyclic."); return false; }
    if (hasPracticeOnEveryPath.has(id)) return hasPracticeOnEveryPath.get(id)!;
    const n = nodes.get(id)!;
    active.add(id); reached.add(id);
    const next = successors(n);
    if (!next.length && id !== closureNodeId) issue("playback-closure", "nodes", "Normal path must end at designated closure.");
    const tails = next.map(walk); // Visit every branch even if one has failed.
    const every = n.practice.mode !== "none" || (tails.length > 0 && tails.every(Boolean));
    active.delete(id); hasPracticeOnEveryPath.set(id, every); return every;
  }
  if (!walk(entryNodeId)) issue("playback-empty-route", "nodes", "Every normal path must contain practice.");
  if (!reached.has(closureNodeId) || plan.nodes.some((n) => n.id !== earlyClosureNodeId && !reached.has(n.id))) issue("playback-unreachable", "nodes", "Unreachable active node or closure.");
  if (issues.length) return issues;
  const summary = summarizePlayback(plan.nodes, entryNodeId);
  if (!summary || summary.maxNominalTimedSeconds > (free ? MAX_FREE_PRACTICE_SECONDS : L.maxPracticeSeconds)) issue("playback-duration", "durationSummary", "Invalid route duration.");
  else if (Object.entries(summary).some(([key, value]) => plan.durationSummary[key as keyof DurationSummary] !== value)) issue("playback-summary", "durationSummary", "Duration summary does not match the graph.");
  return issues;
}
