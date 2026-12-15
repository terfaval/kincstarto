import { z } from "zod";
import { ATTENTION_VOCABULARY as V, TAMAYURA_LIMITS as L } from "./attention-vocabulary.ts";

export const MEDITATION_DEFINITION_SCHEMA = "tamayura.meditation.v1" as const;
const id = z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const key = z.string().max(80).regex(/^[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*$/);
// Plain text only; reject markup-like tags. Consumers must still render as text.
const plainText = /^(?![\s\S]*<[!?\/A-Za-z][^>]*>)[\s\S]*\S[\s\S]*$/;
const text = z.string().min(1).max(L.maxText).regex(plainText);
const label = z.string().min(1).max(200).regex(plainText);
const ids = z.array(id).max(L.nodes);
const notes = z.array(text).max(100);
const seconds = z.number().int().min(1).max(L.maxPracticeSeconds);
const positiveReadingSeconds = z.number().int().min(1).max(600);
const verification = z.enum(["pending", "verified"]);
const domain = z.enum(V.domains);
const operation = z.enum(V.operations);
const intention = z.enum(V.intentions);
const breadth = z.enum(V.breadth);
const resolution = z.enum(V.resolution);
const load = z.strictObject({ level: z.enum(V.loadLevels), note: text });
export const PHRASE_FORMS = ["self", "singular", "plural", "universal", "mantra"] as const;
const phraseForm = z.enum(PHRASE_FORMS);
const lines = z.array(z.string().min(1).max(L.maxPhrase).regex(plainText)).min(1).max(L.maxPhraseLines);
const phraseForms = z.partialRecord(phraseForm, lines);
const soundRole = z.enum(["practiceStart", "newAnchor", "reminder", "practiceEnd"]);
const cue = z.strictObject({ cueId: id, repeat: z.number().int().min(1).max(8) });
const intro = z.strictObject({
  full: text, short: text.optional(), independent: text.optional(),
  advance: z.enum(["confirm", "auto", "guided"]), visibilitySeconds: positiveReadingSeconds.optional(),
  essentialRefs: ids, soundRole: soundRole.optional(),
});
const event = z.strictObject({
  id, at: z.union([
    z.strictObject({ seconds }),
    z.strictObject({ fractionOfPractice: z.number().gt(0).lt(1) }),
  ]),
  required: z.boolean(), text: text.optional(), visibilitySeconds: positiveReadingSeconds.optional(),
  pausePracticeClock: z.boolean(), advance: z.enum(["auto", "confirm"]), soundRole: soundRole.optional(),
  essentialRefs: ids.optional(),
});
const practice = z.union([
  z.strictObject({ mode: z.literal("none") }),
  z.strictObject({ mode: z.literal("timed"), durationKey: id, allowEarlyAdvance: z.boolean().optional() }),
  z.strictObject({ mode: z.literal("timed"), durationSeconds: seconds, allowEarlyAdvance: z.boolean().optional() }),
  z.strictObject({ mode: z.literal("selfPaced"), estimatedSeconds: seconds.optional(), advanceLabel: label }),
  z.strictObject({ mode: z.literal("sequence"), items: z.array(z.strictObject({ text, seconds })).min(1).max(L.maxSequenceItems), repeatCount: z.number().int().min(1).max(L.maxSequenceRepeats) }),
]);
const attentionState = z.strictObject({
  anchors: z.array(z.strictObject({ anchorRef: id, role: z.enum(V.roles) })).max(L.anchors),
  maintainedConditions: ids, intentions: z.array(intention).max(V.intentions.length),
  operations: z.array(operation).max(V.operations.length), breadth, resolution,
  support: z.enum(V.support).optional(),
});
const persistentContent = z.union([
  z.strictObject({ type: z.literal("text"), lines }),
  z.strictObject({ type: z.literal("phraseSet"), form: phraseForm }),
]).nullable();
const choice = z.strictObject({ label, target: id, when: z.enum(["beforePractice", "duringPractice", "afterPractice"]) });
export const MeditationNodeSchema = z.strictObject({
  id, label, role: z.enum(["preparation", "practice", "closure"]), attentionState,
  intro: intro.nullable(), persistentContent, practice,
  events: z.array(event).max(L.totalEvents), next: id.nullable(), choices: z.array(choice).max(L.choicesPerNode),
});
const routePatch = { omitSections: ids, edgeOverrides: z.record(id, id) };
const durationProfile = z.strictObject({
  id, practiceSeconds: z.record(id, seconds), ...routePatch,
  expectedPracticeSeconds: z.number().int().min(0).max(L.maxPracticeSeconds).optional(),
});
const appliesWhen = z.record(key, z.array(id).min(1).max(L.optionsPerPreference));
const preference = z.strictObject({
  default: id, allowed: z.array(id).min(1).max(L.optionsPerPreference),
  appliesWhen: appliesWhen.optional(),
  defaultOverrides: z.record(z.string().max(161).regex(/^[A-Za-z][A-Za-z0-9-]*:[a-z0-9-]+$/), id).optional(),
  customPolicy: z.strictObject({ requiredForms: z.array(phraseForm).min(1).max(PHRASE_FORMS.length), purpose: id }).optional(),
});
// Every option names an explicitly authored, ordered subset of score nodes.
// Route overrides still carry the actual edges; no implicit skip or text generation.
const selectionGroup = z.strictObject({
  id, kind: z.enum(["subset", "resolution"]), preferenceKey: key,
  members: ids.min(1), minimumSelected: z.number().int().min(1).max(L.nodes),
  maximumSelected: z.number().int().min(1).max(L.nodes),
  options: z.array(z.strictObject({ id, label, selectedNodeIds: ids.min(1), integrationNodeId: id.optional() })).min(1).max(L.optionsPerPreference),
  integrationNodeId: id,
});
const source = z.strictObject({
  id, title: label, author: label.optional(), edition: label.optional(),
  url: z.string().max(2000).regex(/^https?:\/\/[^\s]+$/).optional(), locator: text, supports: text,
});

/** Single structural source of truth; the JSON Schema export is generated, not maintained separately. */
export const MeditationDefinitionSchema = z.strictObject({
  schema: z.literal(MEDITATION_DEFINITION_SCHEMA),
  identity: z.strictObject({ id, language: z.literal("hu"), title: label, origin: z.enum(["traditional", "modern"]),
    tradition: label, method: label, summary: text, accessibility: text, environment: text.optional() }),
  editorial: z.strictObject({ sourceVerification: verification, audioVerification: verification,
    sourceRefs: z.array(source).max(100), reviewNotes: notes, essentialElements: z.array(z.strictObject({ id, description: text })).min(1).max(L.nodes),
    adaptationNotes: notes, prerequisites: notes }),
  attention: z.strictObject({ domains: z.array(domain).min(1).max(V.domains.length), structures: z.array(z.enum(V.structures)).min(1).max(V.structures.length),
    operations: z.array(operation).min(1).max(V.operations.length), intentions: z.array(intention).min(1).max(V.intentions.length), breadth, resolution,
    load: z.strictObject({ attention: load, cognitive: load, imaginative: load, emotional: load }),
    coveragePairs: z.array(z.strictObject({ domain, operation })).max(150) }),
  anchors: z.array(z.strictObject({ id, label, domain, phraseForm: phraseForm.optional() })).max(L.anchors),
  score: z.strictObject({ entryNodeId: id, closureNodeId: id, earlyClosureNodeId: id, nodes: z.array(MeditationNodeSchema).min(3).max(L.nodes) }),
  variants: z.strictObject({ durationProfiles: z.array(durationProfile).min(1).max(L.variants),
    phraseSets: z.array(z.strictObject({ id, forms: phraseForms })).max(L.variants),
    selectionGroups: z.array(selectionGroup).max(L.preferenceKeys).optional(),
    routeOverrides: z.array(z.strictObject({ id, appliesWhen: z.record(key, id), ...routePatch })).max(L.variants) }),
  preferences: z.record(key, preference),
  audio: z.strictObject({ background: z.strictObject({ assetId: id }).nullable(), cueRoles: z.partialRecord(soundRole, cue), verification }),
});

export type MeditationDefinition = z.infer<typeof MeditationDefinitionSchema>;
export type MeditationNode = z.infer<typeof MeditationNodeSchema>;
export type PhraseForm = z.infer<typeof phraseForm>;
export function exportMeditationDefinitionSchema() {
  return z.toJSONSchema(MeditationDefinitionSchema, { target: "draft-7", io: "input" });
}
