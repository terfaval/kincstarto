import type { MeditationDefinition, MeditationNode, PhraseForm } from "./meditation-definition.ts";
import type { DefinitionIssue } from "./definition-semantics.ts";
import { TAMAYURA_LIMITS as L } from "./attention-vocabulary.ts";
import { summarizePlayback } from "./playback-plan-core.ts";
import { CUSTOM_CUES } from "../../meditations/lib/custom-meditation-types.ts";

export const SESSION_SCHEMA = "tamayura.session.v1" as const;
export const PLAYBACK_SCHEMA = "tamayura.playback.v1" as const;
export type DefinitionRevision = { revision: number; definitionSha256: string };
export type SessionConfiguration = {
  schema: typeof SESSION_SCHEMA; meditationId: string; meditationRevision: number; definitionSha256: string;
  preferences: Record<string, string>; customPhraseForms?: Partial<Record<PhraseForm, string[]>>;
};
type Cue = { cueId: string; repeat: number };
type ResolvedIntro = { text: string; advance: "confirm" | "auto" | "guided"; visibilitySeconds?: number; cue?: Cue };
type ResolvedEvent = { id: string; offsetSeconds: number; required: boolean; text?: string; visibilitySeconds?: number; pausePracticeClock: boolean; advance: "auto" | "confirm"; cue?: Cue };
type ResolvedPractice =
  | { mode: "none" }
  | { mode: "timed"; durationSeconds: number; allowEarlyAdvance: boolean }
  | { mode: "selfPaced"; estimatedSeconds?: number; advanceLabel: string }
  | { mode: "sequence"; items: { text: string; seconds: number }[]; repeatCount: number; durationSeconds: number };
export type PlaybackNode = {
  id: string; label: string; role: MeditationNode["role"]; intro: ResolvedIntro | null;
  persistentContent: { type: "text"; lines: string[] } | null; practice: ResolvedPractice;
  events: ResolvedEvent[]; endCue?: Cue; next: string | null; choices: MeditationNode["choices"];
};
export type DurationSummary = {
  minNominalTimedSeconds: number; maxNominalTimedSeconds: number; minGuaranteedTimedSeconds: number;
  hasSelfPaced: boolean; hasUnestimatedSelfPaced: boolean;
  minKnownSelfPacedEstimateSeconds: number; maxKnownSelfPacedEstimateSeconds: number;
};
export type AuthoredPlaybackPlan = {
  schema: typeof PLAYBACK_SCHEMA; source: { kind: "authored"; meditationId: string } & DefinitionRevision;
  title: string; entryNodeId: string; closureNodeId: string; earlyClosureNodeId: string; nodes: PlaybackNode[];
  presentation: { layout: "single" | "dual"; clock: "hidden" | "subtle" | "exact" };
  audio: { background: null }; durationSummary: DurationSummary;
};
export type SessionResolution = { ok: true; plan: AuthoredPlaybackPlan; effectivePreferences: Record<string, string>; inactivePreferenceKeys: string[] }
  | { ok: false; issues: DefinitionIssue[] };
const own = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);
const declaredCues = new Set<string>(CUSTOM_CUES.map((c) => c.id));
const plainText = /^(?![\s\S]*<[!?\/A-Za-z][^>]*>)[\s\S]*\S[\s\S]*$/;
const fail = (code: string, path: string, message: string): SessionResolution => ({ ok: false, issues: [{ code, path, message }] });

/** Stable canonical digest of a structurally and semantically validated definition.
 * This is a content binding, not a KCL acceptance or release digest. */
export async function definitionContentSha256(definition: MeditationDefinition): Promise<string> {
  function canonical(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
    if (value !== null && typeof value === "object") {
      const entries = Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
      return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
    }
    return JSON.stringify(value);
  }
  const bytes = new TextEncoder().encode(canonical(definition));
  const hash = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, "0")).join("");
}

/** Internal core: definition and session shapes must already have been validated.
 * Public boundary is resolveSession in resolve-session.ts. No storage, time or network IO. */
export function resolveValidatedSession(d: MeditationDefinition, config: SessionConfiguration, revision: DefinitionRevision, availableCueIds: readonly string[]): SessionResolution {
  if (config.meditationId !== d.identity.id || config.meditationRevision !== revision.revision || config.definitionSha256 !== revision.definitionSha256) return fail("stale-session", "source", "Session does not match the current definition revision.");
  const prefs = d.preferences;
  for (const k of Object.keys(config.preferences)) if (!own(prefs, k)) return fail("unknown-preference", `preferences.${k}`, "Unknown session preference.");
  const order: string[] = [];
  const visited = new Set<string>();
  function add(k: string) {
    if (visited.has(k)) return;
    visited.add(k);
    for (const dep of [...Object.keys(prefs[k].appliesWhen ?? {}), ...Object.keys(prefs[k].defaultOverrides ?? {}).map((c) => c.split(":")[0])].sort()) add(dep);
    order.push(k);
  }
  Object.keys(prefs).sort().forEach(add);
  const values: Record<string, string> = Object.create(null) as Record<string, string>;
  const inactive: string[] = [];
  for (const k of order) {
    const p = prefs[k];
    const applicable = Object.entries(p.appliesWhen ?? {}).every(([dep, allowed]) => allowed.includes(values[dep]));
    if (!applicable) {
      if (own(config.preferences, k)) return fail("inactive-preference", `preferences.${k}`, "Omit this preference for the selected route.");
      inactive.push(k); continue;
    }
    const defaults = Object.entries(p.defaultOverrides ?? {}).filter(([condition]) => {
      const [dep, option] = condition.split(":"); return values[dep] === option;
    }).map(([, v]) => v);
    const selected = own(config.preferences, k) ? config.preferences[k] : defaults[0] ?? p.default;
    if (!p.allowed.includes(selected)) return fail("preference-value", `preferences.${k}`, "Option is not allowed.");
    values[k] = selected;
  }
  const profile = d.variants.durationProfiles.find((p) => p.id === values.durationProfile)!;
  const overrides = d.variants.routeOverrides.filter((o) => Object.entries(o.appliesWhen).every(([k, v]) => values[k] === v));
  const omitted = new Set([profile, ...overrides].flatMap((p) => p.omitSections));
  const edges = new Map<string, string>([profile, ...overrides].flatMap((p) => Object.entries(p.edgeOverrides)));
  const active = d.score.nodes.filter((n) => !omitted.has(n.id));
  const phraseForms = new Set<PhraseForm>(active.flatMap((n) => n.persistentContent?.type === "phraseSet" ? [n.persistentContent.form] : []));
  let forms: Partial<Record<PhraseForm, string[]>> | undefined;
  if (values.phraseSet === "custom") {
    const policy = prefs.phraseSet?.customPolicy;
    if (!policy || !config.customPhraseForms) return fail("custom-forms", "customPhraseForms", "Custom text requires the authored form policy and user-provided forms.");
    forms = {};
    for (const [k, lines] of Object.entries(config.customPhraseForms)) {
      const form = k as PhraseForm;
      if (!policy.requiredForms.includes(form) || !Array.isArray(lines) || !lines.length || lines.length > L.maxPhraseLines || lines.some((line) => typeof line !== "string" || line.length > L.maxPhrase || !plainText.test(line))) return fail("custom-form", `customPhraseForms.${k}`, "Invalid custom phrase form.");
      forms[form] = lines.map((line) => line.trim());
    }
    for (const form of phraseForms) if (!forms[form]) return fail("custom-form", `customPhraseForms.${form}`, "This route requires the missing grammatical form.");
  } else {
    if (config.customPhraseForms !== undefined) return fail("unexpected-custom", "customPhraseForms", "Custom text is only accepted for the custom phrase option.");
    forms = d.variants.phraseSets.find((p) => p.id === values.phraseSet)?.forms;
  }
  const available = new Set(availableCueIds.filter((id) => declaredCues.has(id)));
  const issues: DefinitionIssue[] = [];
  function resolveCue(role: keyof MeditationDefinition["audio"]["cueRoles"] | undefined, path: string): Cue | undefined {
    if (!role) return undefined;
    const cue = d.audio.cueRoles[role];
    if (!cue || !available.has(cue.cueId)) { issues.push({ code: "unavailable-cue", path, message: "Selected route needs a cue unavailable in the supplied catalogue." }); return undefined; }
    return { ...cue };
  }
  const guidance = values.guidance ?? "full";
  const reminders = values.reminders ?? (guidance === "independent" ? "essential" : "all");
  const nodes: PlaybackNode[] = active.map((n) => {
    const p = n.practice;
    const practice: ResolvedPractice = p.mode === "timed" ? {
      mode: "timed", durationSeconds: "durationKey" in p ? profile.practiceSeconds[p.durationKey] : p.durationSeconds, allowEarlyAdvance: p.allowEarlyAdvance ?? false,
    } : p.mode === "sequence" ? { ...p, items: p.items.map((item) => ({ ...item })), durationSeconds: p.items.reduce((s, item) => s + item.seconds, 0) * p.repeatCount } : { ...p };
    const authoredIntro = n.intro;
    const introCue = resolveCue(authoredIntro?.soundRole, `score.nodes.${n.id}.intro`);
    const intro = authoredIntro ? {
      text: guidance === "independent" ? authoredIntro.independent ?? authoredIntro.short ?? authoredIntro.full : guidance === "short" ? authoredIntro.short ?? authoredIntro.full : authoredIntro.full,
      advance: authoredIntro.advance, ...(authoredIntro.visibilitySeconds !== undefined ? { visibilitySeconds: authoredIntro.visibilitySeconds } : {}),
      ...(introCue ? { cue: introCue } : {}),
    } : null;
    let persistentContent: PlaybackNode["persistentContent"] = null;
    if (n.persistentContent) {
      const lines = n.persistentContent.type === "text" ? n.persistentContent.lines : forms?.[n.persistentContent.form];
      if (!lines) issues.push({ code: "phrase-form", path: `score.nodes.${n.id}.persistentContent`, message: "Selected phrase form could not be resolved." });
      else persistentContent = { type: "text", lines: [...lines] };
    }
    const events = n.events.filter((e) => e.required || reminders === "all").map((e) => {
      const cue = resolveCue(e.soundRole, `score.nodes.${n.id}.events.${e.id}`);
      const offsetSeconds = "seconds" in e.at ? e.at.seconds : Math.floor(e.at.fractionOfPractice * ("durationSeconds" in practice ? practice.durationSeconds : 0));
      return { id: e.id, offsetSeconds, required: e.required, ...(e.text !== undefined ? { text: e.text } : {}), ...(e.visibilitySeconds !== undefined ? { visibilitySeconds: e.visibilitySeconds } : {}), pausePracticeClock: e.pausePracticeClock, advance: e.advance, ...(cue ? { cue } : {}) };
    }).sort((a, b) => a.offsetSeconds - b.offsetSeconds);
    return { id: n.id, label: n.label, role: n.role, intro, persistentContent, practice, events, next: n.choices.length ? null : edges.get(n.id) ?? n.next, choices: n.choices.map((c) => ({ ...c })) };
  }).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  if (issues.length) return { ok: false, issues: issues.slice(0, 200) };
  const summary = summarizePlayback(nodes, d.score.entryNodeId);
  if (!summary) return fail("playback-graph", "nodes", "Resolved graph is invalid.");
  const plan: AuthoredPlaybackPlan = {
    schema: PLAYBACK_SCHEMA, source: { kind: "authored", meditationId: d.identity.id, revision: revision.revision, definitionSha256: revision.definitionSha256 },
    title: d.identity.title, entryNodeId: d.score.entryNodeId, closureNodeId: d.score.closureNodeId, earlyClosureNodeId: d.score.earlyClosureNodeId, nodes,
    presentation: { layout: values.display === "dual" && nodes.some((n) => n.persistentContent) ? "dual" : "single", clock: values.clock === "exact" ? "exact" : values.clock === "subtle" ? "subtle" : "hidden" },
    audio: { background: null }, durationSummary: summary,
  };
  return { ok: true, plan, effectivePreferences: { ...values }, inactivePreferenceKeys: inactive };
}
