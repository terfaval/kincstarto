import { z } from "zod";
import { TAMAYURA_LIMITS as L } from "./attention-vocabulary.ts";
import { definitionJsonGuard } from "./definition-json-boundary.ts";
import { PLAYBACK_SCHEMA } from "./session-resolution-core.ts";
import { inspectPlaybackSemantics, MAX_FREE_PRACTICE_SECONDS, type PlaybackPlan, type PlaybackAudioCatalogue } from "./playback-plan-core.ts";
import type { DefinitionIssue } from "./definition-semantics.ts";
import { CUSTOM_CUES, MAX_REPEATS } from "../../meditations/lib/custom-meditation-types.ts";

const slug = z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const assetId = z.string().max(120).regex(/^[a-z0-9][a-z0-9_-]*$/);
const plain = /^(?![\s\S]*<[!?\/A-Za-z][^>]*>)[\s\S]*\S[\s\S]*$/;
const text = z.string().min(1).max(L.maxText).regex(plain);
const label = z.string().min(1).max(200).regex(plain);
const seconds = z.number().int().min(1).max(L.maxPracticeSeconds);
const readSeconds = z.number().int().min(1).max(600);
const cue = z.strictObject({ cueId: slug, repeat: z.number().int().min(1).max(MAX_REPEATS) });
const intro = z.strictObject({ text, advance: z.enum(["confirm", "auto", "guided"]), visibilitySeconds: readSeconds.optional(), cue: cue.optional() });
const event = z.strictObject({ id: slug, offsetSeconds: seconds, required: z.boolean(), text: text.optional(), visibilitySeconds: readSeconds.optional(), pausePracticeClock: z.boolean(), advance: z.enum(["auto", "confirm"]), cue: cue.optional() });
const practice = z.union([
  z.strictObject({ mode: z.literal("none") }),
  z.strictObject({ mode: z.literal("timed"), durationSeconds: seconds, allowEarlyAdvance: z.boolean() }),
  z.strictObject({ mode: z.literal("selfPaced"), estimatedSeconds: seconds.optional(), advanceLabel: label }),
  z.strictObject({ mode: z.literal("sequence"), items: z.array(z.strictObject({ text, seconds })).min(1).max(L.maxSequenceItems), repeatCount: z.number().int().min(1).max(L.maxSequenceRepeats), durationSeconds: seconds }),
]);
const node = z.strictObject({
  id: slug, label, role: z.enum(["preparation", "practice", "closure"]), intro: intro.nullable(),
  persistentContent: z.strictObject({ type: z.literal("text"), lines: z.array(text).min(1).max(L.maxPhraseLines) }).nullable(),
  practice, events: z.array(event).max(L.totalEvents), endCue: cue.optional(), next: slug.nullable(),
  choices: z.array(z.strictObject({ label, target: slug, when: z.enum(["beforePractice", "duringPractice", "afterPractice"]) })).max(L.choicesPerNode),
});
const summarySeconds = z.number().int().min(0).max(MAX_FREE_PRACTICE_SECONDS);
// Self-paced estimates can be additive across up to 100 nodes and are not time limits.
const estimateSeconds = z.number().int().min(0).max(L.nodes * L.maxPracticeSeconds);
const common = {
  schema: z.literal(PLAYBACK_SCHEMA), title: label, entryNodeId: slug, closureNodeId: slug, earlyClosureNodeId: slug, nodes: z.array(node).min(3).max(L.nodes),
  presentation: z.strictObject({ layout: z.enum(["single", "dual"]), clock: z.enum(["hidden", "subtle", "exact"]) }),
  durationSummary: z.strictObject({ minNominalTimedSeconds: summarySeconds, maxNominalTimedSeconds: summarySeconds, minGuaranteedTimedSeconds: summarySeconds,
    hasSelfPaced: z.boolean(), hasUnestimatedSelfPaced: z.boolean(), minKnownSelfPacedEstimateSeconds: estimateSeconds, maxKnownSelfPacedEstimateSeconds: estimateSeconds }),
};
export const PlaybackPlanSchema = z.union([
  z.strictObject({ ...common, source: z.strictObject({ kind: z.literal("authored"), meditationId: slug, revision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER), definitionSha256: z.string().regex(/^[a-f0-9]{64}$/) }), audio: z.strictObject({ background: z.null() }) }),
  z.strictObject({ ...common, source: z.strictObject({ kind: z.literal("free") }), audio: z.strictObject({ background: z.strictObject({ assetId }).nullable(), openingCue: z.literal("opening-signature").nullable() }) }),
]);
export const PlaybackAudioCatalogueSchema = z.strictObject({ cueIds: z.array(slug).max(CUSTOM_CUES.length), openingAvailable: z.boolean(), backgroundAssetIds: z.array(assetId).max(256) });
const known = new Set<string>(CUSTOM_CUES.map((c) => c.id));
export function parsePlaybackAudioCatalogue(input: unknown): PlaybackAudioCatalogue | null {
  if (definitionJsonGuard(input)) return null;
  const parsed = PlaybackAudioCatalogueSchema.safeParse(input);
  if (!parsed.success) return null;
  const c = parsed.data;
  return new Set(c.cueIds).size !== c.cueIds.length || c.cueIds.some((id) => !known.has(id)) || new Set(c.backgroundAssetIds).size !== c.backgroundAssetIds.length || c.backgroundAssetIds.some((id) => known.has(id) || id === "opening-signature") ? null : c;
}
export function exportPlaybackPlanSchema() { return z.toJSONSchema(PlaybackPlanSchema, { target: "draft-7", io: "input" }); }
export type PlaybackValidation = { ok: true; plan: PlaybackPlan } | { ok: false; issues: DefinitionIssue[] };
export function validatePlaybackPlan(input: unknown, trustedAudioCatalogue: unknown): PlaybackValidation {
  const guard = definitionJsonGuard(input);
  if (guard) return { ok: false, issues: [{ code: "json-boundary", path: "plan", message: guard }] };
  const parsed = PlaybackPlanSchema.safeParse(input);
  if (!parsed.success) return { ok: false, issues: parsed.error.issues.slice(0, 200).map((i) => ({ code: "playback-schema", path: i.path.map(String).join("."), message: `Invalid playback plan (${i.code}).` })) };
  const catalogue = parsePlaybackAudioCatalogue(trustedAudioCatalogue);
  if (!catalogue) return { ok: false, issues: [{ code: "audio-catalogue", path: "audioCatalogue", message: "Invalid trusted audio catalogue." }] };
  // Keep the parsed native shape assignable to the execution contract.
  const plan: PlaybackPlan = parsed.data;
  const issues = inspectPlaybackSemantics(plan, catalogue);
  return issues.length ? { ok: false, issues } : { ok: true, plan };
}
