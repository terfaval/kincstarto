import type { MeditationDefinition, MeditationNode, PhraseForm } from "./meditation-definition.ts";
import { TAMAYURA_LIMITS as L } from "./attention-vocabulary.ts";
import { CUSTOM_CUES } from "../../meditations/lib/custom-meditation-types.ts";

export type DefinitionIssue = { code: string; path: string; message: string };
export type DefinitionRouteSummary = {
  durationProfileId: string;
  routeOverrideIds: string[];
  normalPathCount: number;
  minTimedSeconds: number;
  maxTimedSeconds: number;
  hasSelfPaced: boolean;
};
type Profile = MeditationDefinition["variants"]["durationProfiles"][number];
type Override = MeditationDefinition["variants"]["routeOverrides"][number];
type PreferenceValues = Record<string, string>;
const own = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);
const declaredCues = new Set<string>(CUSTOM_CUES.map((c) => c.id));
const builtInOptions: Readonly<Record<string, readonly string[]>> = {
  guidance: ["full", "short", "independent"], display: ["single", "dual"],
  reminders: ["all", "essential"], clock: ["hidden", "subtle", "exact"],
};

/** Internal second pass, called ONLY on structurally parsed native definitions.
 * Validates finite acyclic routes, including explicitly authored selection groups.
 * General bounded graph loops and in-practice time transfer remain fail-closed.
 */
export function inspectDefinitionSemantics(d: MeditationDefinition): { issues: DefinitionIssue[]; routes: DefinitionRouteSummary[] } {
  const issues: DefinitionIssue[] = [];
  const routes: DefinitionRouteSummary[] = [];
  const issue = (code: string, path: string, message: string) => {
    if (issues.length < 200) issues.push({ code, path, message });
  };
  function unique(values: readonly string[], path: string) {
    if (new Set(values).size !== values.length) issue("duplicate", path, "Duplicate identifiers or values.");
  }
  function requireRefs(values: readonly string[], allowed: ReadonlySet<string>, path: string) {
    unique(values, path);
    for (const v of values) if (!allowed.has(v)) issue("unknown-ref", path, `Unknown reference: ${v}`);
  }
  const nodes = new Map(d.score.nodes.map((n) => [n.id, n]));
  const nodeIds = new Set(nodes.keys());
  const anchors = new Map(d.anchors.map((a) => [a.id, a]));
  const essential = new Set(d.editorial.essentialElements.map((e) => e.id));
  const profileIds = new Set(d.variants.durationProfiles.map((p) => p.id));
  const phraseIds = new Set(d.variants.phraseSets.map((p) => p.id));
  const { entryNodeId, closureNodeId, earlyClosureNodeId } = d.score;
  unique(d.score.nodes.map((n) => n.id), "score.nodes");
  unique(d.anchors.map((a) => a.id), "anchors");
  unique(d.editorial.essentialElements.map((e) => e.id), "editorial.essentialElements");
  unique(d.editorial.sourceRefs.map((s) => s.id), "editorial.sourceRefs");
  unique(d.variants.durationProfiles.map((p) => p.id), "variants.durationProfiles");
  unique(d.variants.phraseSets.map((p) => p.id), "variants.phraseSets");
  unique(d.variants.routeOverrides.map((r) => r.id), "variants.routeOverrides");
  requireRefs([entryNodeId, closureNodeId, earlyClosureNodeId], nodeIds, "score.boundaries");
  if (nodes.get(entryNodeId)?.role !== "preparation" || nodes.get(entryNodeId)?.intro?.advance !== "confirm") issue("entry", "score.entryNodeId", "Entry must be a confirmed preparation instruction.");
  for (const id of [closureNodeId, earlyClosureNodeId]) {
    if (nodes.get(id)?.role !== "closure") issue("closure", `score.${id}`, "Closure must have closure role.");
  }
  if (d.editorial.sourceVerification === "verified" && d.editorial.sourceRefs.length === 0) {
    issue("sources", "editorial.sourceRefs", "Verified source status needs at least one source.");
  }
  if (d.editorial.audioVerification !== d.audio.verification) issue("audio-status", "audio.verification", "Audio review states differ.");
  if (d.audio.background !== null) issue("unsupported-background", "audio.background", "Background asset catalogue not wired in this slice.");
  for (const [role, binding] of Object.entries(d.audio.cueRoles)) {
    if (!binding || !declaredCues.has(binding.cueId)) issue("cue-id", `audio.cueRoles.${role}`, "Cue ID is not in the existing declared timer catalogue.");
  }
  for (const k of ["domains", "structures", "operations", "intentions"] as const) unique(d.attention[k], `attention.${k}`);
  unique(d.attention.coveragePairs.map((p) => `${p.domain}:${p.operation}`), "attention.coveragePairs");
  for (const p of d.attention.coveragePairs) {
    if (!d.attention.domains.includes(p.domain) || !d.attention.operations.includes(p.operation)) issue("coverage-pair", "attention.coveragePairs", "Pair is not part of the authored profile.");
  }
  for (const a of d.anchors) if (!d.attention.domains.includes(a.domain)) issue("anchor-domain", `anchors.${a.id}`, "Anchor domain missing from profile.");
  const eventCount = d.score.nodes.reduce((n, node) => n + node.events.length, 0);
  if (eventCount > L.totalEvents) issue("limit", "score.nodes.events", "Too many events in definition.");
  const forms = new Set<PhraseForm>();
  const allDurationKeys = new Set<string>();
  const allEventIds: string[] = [];
  function checkCue(role: keyof typeof d.audio.cueRoles | undefined, path: string) {
    if (role && !own(d.audio.cueRoles, role)) issue("cue-role", path, "Missing cue binding.");
  }
  for (const n of d.score.nodes) {
    const path = `score.nodes.${n.id}`;
    requireRefs(n.attentionState.anchors.map((a) => a.anchorRef), new Set(anchors.keys()), `${path}.attentionState.anchors`);
    unique(n.attentionState.maintainedConditions, `${path}.attentionState.maintainedConditions`);
    requireRefs(n.attentionState.operations, new Set(d.attention.operations), `${path}.attentionState.operations`);
    requireRefs(n.attentionState.intentions, new Set(d.attention.intentions), `${path}.attentionState.intentions`);
    if (n.persistentContent?.type === "phraseSet") {
      forms.add(n.persistentContent.form);
      for (const a of n.attentionState.anchors) {
        const form = anchors.get(a.anchorRef)?.phraseForm;
        if (form && form !== n.persistentContent.form) issue("phrase-anchor", `${path}.persistentContent`, "Phrase form does not match the anchor.");
      }
    }
    if (n.practice.mode === "timed" && "durationKey" in n.practice) allDurationKeys.add(n.practice.durationKey);
    if (n.role === "closure") {
      if (![closureNodeId, earlyClosureNodeId].includes(n.id) || n.next !== null || n.choices.length || n.events.length || n.practice.mode !== "none" || n.persistentContent !== null || n.intro?.advance !== "confirm") {
        issue("closure-shape", path, "Closure must be a designated terminal confirmation instruction.");
      }
    } else {
      if (n.next === null) issue("missing-next", `${path}.next`, "Non-closure must have a next node.");
      else if (!nodes.has(n.next)) issue("unknown-ref", `${path}.next`, "Unknown next node.");
      if (n.practice.mode === "none" && n.persistentContent !== null) issue("empty-hold", path, "Persistent content needs a practice hold.");
      if (n.practice.mode === "none" && !n.intro) issue("empty-node", path, "Non-practice node must provide an instruction.");
    }
    if (n.intro) {
      requireRefs(n.intro.essentialRefs, essential, `${path}.intro.essentialRefs`);
      if (n.intro.advance === "auto" && (!n.intro.visibilitySeconds || n.intro.essentialRefs.length)) issue("intro-advance", `${path}.intro`, "Essential/new instructions require confirmation; automatic text needs reading time.");
      if (n.intro.advance === "confirm" && n.intro.visibilitySeconds !== undefined) issue("intro-advance", `${path}.intro`, "Confirmation has no automatic deadline.");
      if (n.intro.advance === "guided" && (n.role !== "practice" || n.practice.mode !== "timed" || n.practice.allowEarlyAdvance || !n.persistentContent || n.choices.length || (n.intro.visibilitySeconds ?? 0) < 15)) issue("guided-intro", `${path}.intro`, "Guided reading requires a fixed timed hold, persistent content, no choices or early advance, and at least 15 seconds of support.");
      checkCue(n.intro.soundRole, `${path}.intro.soundRole`);
    }
    if (n.choices.length) {
      requireRefs(n.choices.map((c) => c.target), nodeIds, `${path}.choices`);
      unique(n.choices.map((c) => c.label), `${path}.choices.labels`);
      const when = n.choices[0].when;
      if (n.choices.some((c) => c.when !== when)) issue("choice-phase", `${path}.choices`, "Use one explicit choice phase per node.");
      if (when === "duringPractice") issue("unsupported-choice", `${path}.choices`, "In-practice time transfer is not defined in this slice.");
      if (when === "beforePractice" && (n.practice.mode !== "none" || n.intro?.advance !== "confirm")) issue("choice-phase", `${path}.choices`, "Before-practice choice must be a separate confirmed decision node.");
      if (n.next !== null && !n.choices.some((c) => c.target === n.next)) issue("choice-default", `${path}.next`, "Next must be one of the explicit choices; timer must not invent a default route.");
    }
    if ((n.practice.mode === "none" || n.practice.mode === "sequence") && n.events.length) issue("event-mode", `${path}.events`, "Events require a timed/self-paced hold; sequence cues cannot overlap its items.");
    if ((n.practice.mode === "selfPaced" || (n.practice.mode === "timed" && n.practice.allowEarlyAdvance)) && n.events.some((e) => e.required)) issue("early-essential", `${path}.practice`, "Early advance could skip a required event.");
    for (const e of n.events) {
      allEventIds.push(e.id);
      const ep = `${path}.events.${e.id}`;
      requireRefs(e.essentialRefs ?? [], essential, `${ep}.essentialRefs`);
      if (!e.required && (e.essentialRefs?.length || e.advance === "confirm")) issue("optional-essential", ep, "Optional event cannot contain essential instructions or require confirmation.");
      if (!e.text && !e.soundRole) issue("empty-event", ep, "Event needs text or cue.");
      if (e.text && e.required && (!e.pausePracticeClock || e.advance !== "confirm")) issue("required-event", ep, "Required text needs confirmation and a paused practice clock.");
      if (e.text && e.advance === "auto" && !e.visibilitySeconds) issue("event-reading", ep, "Automatic text needs reading time.");
      if (e.advance === "confirm" && (!e.text || !e.pausePracticeClock || e.visibilitySeconds !== undefined)) issue("event-confirm", ep, "Confirmation needs text, paused practice and no automatic deadline.");
      if (!e.text && (e.visibilitySeconds !== undefined || e.pausePracticeClock || e.advance !== "auto")) issue("cue-only", ep, "Cue-only events do not pause or require reading time.");
      if (n.practice.mode === "selfPaced" && "fractionOfPractice" in e.at) issue("event-offset", ep, "Self-paced estimates cannot be used for fractional offsets.");
      checkCue(e.soundRole, `${ep}.soundRole`);
    }
  }
  unique(allEventIds, "score.events");
  function checkPatch(p: Profile | Override, path: string) {
    requireRefs(p.omitSections, nodeIds, `${path}.omitSections`);
    for (const id of [entryNodeId, closureNodeId, earlyClosureNodeId]) if (p.omitSections.includes(id)) issue("omit-boundary", path, "Cannot omit an entry or closure.");
    for (const [from, to] of Object.entries(p.edgeOverrides)) {
      if (!nodes.has(from) || !nodes.has(to)) issue("unknown-ref", `${path}.edgeOverrides.${from}`, "Edge references unknown node.");
      if (p.omitSections.includes(from) || p.omitSections.includes(to)) issue("edge-omitted", `${path}.edgeOverrides.${from}`, "Override references an omitted node.");
      if (nodes.get(from)?.role === "closure" || nodes.get(from)?.choices.length) issue("edge-override", `${path}.edgeOverrides.${from}`, "Cannot override a closure or an explicit choice node.");
    }
  }
  for (const p of d.variants.durationProfiles) {
    checkPatch(p, `variants.durationProfiles.${p.id}`);
    for (const k of Object.keys(p.practiceSeconds)) if (!allDurationKeys.has(k)) issue("duration-key", `variants.durationProfiles.${p.id}`, `Unknown duration key: ${k}`);
  }
  const preferences = d.preferences;
  const keys = Object.keys(preferences);
  if (keys.length > L.preferenceKeys) issue("limit", "preferences", "Too many preferences.");
  const durationPref = preferences.durationProfile;
  if (!durationPref || durationPref.appliesWhen || durationPref.allowed.some((id) => !profileIds.has(id)) || d.variants.durationProfiles.some((p) => !durationPref.allowed.includes(p.id))) issue("duration-preference", "preferences.durationProfile", "Every duration profile must be offered by an unconditional duration preference.");
  for (const [k, p] of Object.entries(preferences)) {
    const path = `preferences.${k}`;
    unique(p.allowed, `${path}.allowed`);
    if (!p.allowed.includes(p.default)) issue("preference-default", path, "Default is not allowed.");
    if (own(builtInOptions, k) && p.allowed.some((v) => !builtInOptions[k].includes(v))) issue("preference-value", path, "Unknown built-in preference option.");
    for (const [other, allowed] of Object.entries(p.appliesWhen ?? {})) {
      unique(allowed, `${path}.appliesWhen.${other}`);
      if (!own(preferences, other) || allowed.some((v) => !preferences[other].allowed.includes(v))) issue("preference-dependency", path, "Unknown dependency or option.");
    }
    for (const [condition, value] of Object.entries(p.defaultOverrides ?? {})) {
      const [other, option] = condition.split(":");
      if (other === k || !own(preferences, other) || !preferences[other].allowed.includes(option) || !p.allowed.includes(value)) issue("preference-default-override", path, "Invalid conditional default.");
    }
    if (p.customPolicy && k !== "phraseSet") issue("custom-policy", path, "Custom policy is only supported for phraseSet.");
  }
  const phrase = preferences.phraseSet;
  if (forms.size && !phrase) issue("phrase-preference", "preferences.phraseSet", "Phrase-based nodes need a phrase selection preference.");
  if (phrase) {
    if (phrase.appliesWhen || phrase.default === "custom" || Object.values(phrase.defaultOverrides ?? {}).includes("custom") || phraseIds.has("custom") || phrase.allowed.some((id) => id !== "custom" && !phraseIds.has(id)) || d.variants.phraseSets.some((p) => !phrase.allowed.includes(p.id))) issue("phrase-preference", "preferences.phraseSet", "Invalid phrase set options or custom default.");
    if (phrase.allowed.includes("custom") !== Boolean(phrase.customPolicy)) issue("custom-policy", "preferences.phraseSet", "Custom option and explicit custom policy must agree.");
    if (phrase.customPolicy) {
      unique(phrase.customPolicy.requiredForms, "preferences.phraseSet.customPolicy.requiredForms");
      for (const form of forms) if (!phrase.customPolicy.requiredForms.includes(form)) issue("phrase-form", "preferences.phraseSet.customPolicy", `Missing form: ${form}`);
    }
  } else if (d.variants.phraseSets.length) issue("phrase-preference", "variants.phraseSets", "Unused phrase sets.");
  for (const p of d.variants.phraseSets) for (const form of forms) if (!p.forms[form]) issue("phrase-form", `variants.phraseSets.${p.id}`, `Missing form: ${form}`);
  for (const o of d.variants.routeOverrides) {
    const path = `variants.routeOverrides.${o.id}`;
    checkPatch(o, path);
    if (!Object.keys(o.appliesWhen).length) issue("route-condition", path, "Route override needs an explicit condition.");
    for (const [k, v] of Object.entries(o.appliesWhen)) if (!own(preferences, k) || !preferences[k].allowed.includes(v)) issue("route-condition", path, "Unknown preference or option in route condition.");
  }
  const groups = d.variants.selectionGroups ?? [];
  unique(groups.map((g) => g.id), "variants.selectionGroups");
  unique(groups.map((g) => g.preferenceKey), "variants.selectionGroups.preferenceKey");
  unique(groups.flatMap((g) => g.members), "variants.selectionGroups.members");
  for (const g of groups) {
    const path = `variants.selectionGroups.${g.id}`;
    const pref = own(preferences, g.preferenceKey) ? preferences[g.preferenceKey] : undefined;
    const memberSet = new Set(g.members);
    requireRefs(g.members, nodeIds, `${path}.members`);
    if (!pref || pref.appliesWhen || own(builtInOptions, g.preferenceKey) || ["durationProfile", "phraseSet"].includes(g.preferenceKey)) issue("selection-preference", path, "Selection needs a dedicated unconditional preference.");
    unique(g.options.map((o) => o.id), `${path}.options`);
    if (pref && (pref.allowed.length !== g.options.length || g.options.some((o) => !pref.allowed.includes(o.id)))) issue("selection-options", path, "Every allowed selection must have exactly one authored option.");
    if (g.minimumSelected > g.maximumSelected || g.maximumSelected > g.members.length) issue("selection-count", path, "Invalid selection bounds.");
    if (!nodes.has(g.integrationNodeId) || memberSet.has(g.integrationNodeId) || [entryNodeId, earlyClosureNodeId].includes(g.integrationNodeId)) issue("selection-integration", path, "Integration must be a normal downstream node outside the group.");
    for (const id of g.members) if (nodes.get(id)?.role !== "practice" || nodes.get(id)?.practice.mode === "none") issue("selection-member", path, "Selection members must be actual practice nodes.");
    for (const o of g.options) {
      requireRefs(o.selectedNodeIds, memberSet, `${path}.options.${o.id}`);
      if (o.integrationNodeId && (!nodes.has(o.integrationNodeId) || memberSet.has(o.integrationNodeId) || [entryNodeId, earlyClosureNodeId].includes(o.integrationNodeId))) issue("selection-integration", path, "Option integration must be a normal downstream node outside the group.");
      if (o.selectedNodeIds.length < g.minimumSelected || o.selectedNodeIds.length > g.maximumSelected) issue("selection-count", path, "Option exceeds selection bounds.");
      if (JSON.stringify(o.selectedNodeIds) !== JSON.stringify(g.members.filter((id) => o.selectedNodeIds.includes(id)))) issue("selection-order", path, "Option must preserve authored member order.");
    }
    unique(g.options.map((o) => JSON.stringify(o.selectedNodeIds)), `${path}.options.subsets`);
    for (const id of g.members) if (!g.options.some((o) => o.selectedNodeIds.includes(id))) issue("selection-member", path, `Member is never selected: ${id}.`);
  }
  // Topological order for applicability only; a cycle is a definition error.
  const ordered: string[] = [];
  const visiting = new Set<string>();
  function order(k: string) {
    if (ordered.includes(k)) return;
    if (visiting.has(k)) { issue("preference-cycle", `preferences.${k}`, "Cyclic preference dependency."); return; }
    visiting.add(k);
    const dependencies = [...Object.keys(preferences[k].appliesWhen ?? {}), ...Object.keys(preferences[k].defaultOverrides ?? {}).map((c) => c.split(":")[0])];
    for (const dep of dependencies) if (own(preferences, dep)) order(dep);
    visiting.delete(k);
    ordered.push(k);
  }
  for (const k of keys) order(k);
  if (issues.length) return { issues, routes: [] };

  const variants = new Map<string, { profile: Profile; overrides: Override[]; selections: { group: (typeof groups)[number]; selected: string[]; integration: string }[] }>();
  const usedOverrides = new Set<string>();
  let configurations = 0;
  let preferenceVisits = 0;
  let combinationsExceeded = false;
  const values: PreferenceValues = Object.create(null) as PreferenceValues;
  function enumerate(i: number) {
    if (combinationsExceeded) return;
    if (++preferenceVisits > L.preferenceCombinations * (L.preferenceKeys + 1)) { combinationsExceeded = true; return; }
    if (i === ordered.length) {
      if (++configurations > L.preferenceCombinations) { combinationsExceeded = true; return; }
      for (const [k, p] of Object.entries(preferences)) if (own(values, k)) {
        const matching = Object.entries(p.defaultOverrides ?? {}).filter(([c]) => {
          const [dep, option] = c.split(":"); return values[dep] === option;
        }).map(([, v]) => v);
        if (new Set(matching).size > 1) issue("preference-default-conflict", `preferences.${k}`, "Conflicting conditional defaults.");
      }
      const profile = d.variants.durationProfiles.find((p) => p.id === values.durationProfile)!;
      const overrides = d.variants.routeOverrides.filter((o) => Object.entries(o.appliesWhen).every(([k, v]) => values[k] === v));
      overrides.forEach((o) => usedOverrides.add(o.id));
      const selections = groups.map((group) => {
        const option = group.options.find((o) => o.id === values[group.preferenceKey])!;
        return { group, selected: option.selectedNodeIds, integration: option.integrationNodeId ?? group.integrationNodeId };
      });
      variants.set(JSON.stringify([profile.id, overrides.map((o) => o.id), selections.map((s) => [s.selected, s.integration])]), { profile, overrides, selections });
      return;
    }
    const k = ordered[i], p = preferences[k];
    if (!Object.entries(p.appliesWhen ?? {}).every(([dep, allowed]) => allowed.includes(values[dep]))) { enumerate(i + 1); return; }
    for (const v of p.allowed) { values[k] = v; enumerate(i + 1); }
    delete values[k];
  }
  enumerate(0);
  if (combinationsExceeded) issue("limit", "preferences", "Too many finite preference combinations.");
  for (const o of d.variants.routeOverrides) if (!usedOverrides.has(o.id)) issue("unreachable-override", `variants.routeOverrides.${o.id}`, "No applicable preference combination.");
  if (issues.length) return { issues, routes: [] };

  let visits = 0;
  const globallyReached = new Set<string>([earlyClosureNodeId]);
  const usedKeysByProfile = new Map<string, Set<string>>();
  for (const { profile, overrides, selections } of variants.values()) {
    const routePath = `routes.${[profile.id, ...overrides.map((o) => o.id)].join("+")}`;
    const omitted = new Set([profile, ...overrides].flatMap((p) => p.omitSections));
    const edges = new Map<string, string>();
    for (const patch of [profile, ...overrides]) for (const [from, to] of Object.entries(patch.edgeOverrides)) {
      if (edges.has(from) && edges.get(from) !== to) issue("edge-conflict", routePath, `Conflicting override for ${from}.`);
      if (omitted.has(from) || omitted.has(to)) issue("edge-omitted", routePath, `Override refers to omitted node: ${from}.`);
      edges.set(from, to);
    }
    for (const { group, selected, integration } of selections) {
      if (JSON.stringify(group.members.filter((id) => !omitted.has(id))) !== JSON.stringify(selected)) issue("selection-route", routePath, `Active nodes do not match selection group ${group.id}.`);
      if (omitted.has(integration)) issue("selection-integration", routePath, `Integration omitted for ${group.id}.`);
    }
    const reached = new Set<string>();
    const onPath = new Set<string>();
    const durations = new Map<string, number>();
    const usedDurationKeys = usedKeysByProfile.get(profile.id) ?? new Set<string>();
    usedKeysByProfile.set(profile.id, usedDurationKeys);
    let pathCount = 0, minTimed = Infinity, maxTimed = 0, hasSelfPaced = false;
    function duration(n: MeditationNode): number {
      if (durations.has(n.id)) return durations.get(n.id)!;
      const p = n.practice;
      let seconds = 0;
      if (p.mode === "timed") {
        if ("durationSeconds" in p) seconds = p.durationSeconds;
        else {
          usedDurationKeys.add(p.durationKey);
          if (!own(profile.practiceSeconds, p.durationKey)) issue("duration-missing", routePath, `Missing duration key: ${p.durationKey}.`);
          seconds = profile.practiceSeconds[p.durationKey] ?? 0;
        }
      } else if (p.mode === "sequence") seconds = p.items.reduce((sum, item) => sum + item.seconds, 0) * p.repeatCount;
      if (seconds > L.maxPracticeSeconds) issue("duration-limit", routePath, `Node ${n.id} exceeds practice time limit.`);
      durations.set(n.id, seconds);
      // Offset/overlap in active-practice time; paused reading does not consume it.
      const timed = p.mode === "timed" || p.mode === "sequence";
      const resolved = n.events.map((e) => ({ e, at: "seconds" in e.at ? e.at.seconds : Math.floor(e.at.fractionOfPractice * seconds) })).sort((a, b) => a.at - b.at);
      const guidedUntil = n.intro?.advance === "guided" ? n.intro.visibilitySeconds ?? 0 : 0;
      if (guidedUntil && guidedUntil >= seconds) issue("guided-intro", `${routePath}.${n.id}`, "Guided reading must end before the hold ends.");
      let priorOffset = -1, occupiedUntil = guidedUntil;
      for (const { e, at } of resolved) {
        if (at <= 0 || (timed && at >= seconds)) issue("event-offset", `${routePath}.${n.id}.${e.id}`, "Event must be strictly inside practice time.");
        const activeLength = e.pausePracticeClock ? 0 : (e.visibilitySeconds ?? 0);
        if (at === priorOffset || at < occupiedUntil || (timed && at + activeLength > seconds)) issue("event-overlap", `${routePath}.${n.id}.${e.id}`, "Event overlaps another or crosses practice end.");
        priorOffset = at;
        occupiedUntil = at + activeLength;
      }
      return seconds;
    }
    function walk(id: string, elapsed: number, covered: ReadonlySet<string>, selfPaced: boolean, practiced: boolean) {
      if (++visits > L.routeVisits) { if (visits === L.routeVisits + 1) issue("limit", routePath, "Route exploration budget exceeded."); return; }
      if (omitted.has(id) || !nodes.has(id) || id === earlyClosureNodeId) { issue("route-target", routePath, `Invalid normal target: ${id}.`); return; }
      if (onPath.has(id)) { issue("cycle", routePath, `Unbounded route cycle at ${id}.`); return; }
      const n = nodes.get(id)!;
      reached.add(id); globallyReached.add(id); onPath.add(id);
      const essentialHere = new Set(covered);
      for (const ref of n.intro?.essentialRefs ?? []) essentialHere.add(ref);
      for (const e of n.events) if (e.required) for (const ref of e.essentialRefs ?? []) essentialHere.add(ref);
      const sum = elapsed + duration(n);
      const hasSelf = selfPaced || n.practice.mode === "selfPaced";
      const hasPractice = practiced || n.practice.mode !== "none";
      if (sum > L.maxPracticeSeconds) issue("duration-limit", routePath, "Total practice duration exceeds limit.");
      if (id === closureNodeId) {
        pathCount++; minTimed = Math.min(minTimed, sum); maxTimed = Math.max(maxTimed, sum); hasSelfPaced ||= hasSelf;
        if (!hasPractice) issue("empty-route", routePath, "Normal route has no practice.");
        for (const { group, selected, integration } of selections) {
          const visited = [...onPath];
          const integrationIndex = visited.indexOf(integration);
          const encountered = visited.filter((v) => group.members.includes(v));
          if (JSON.stringify(encountered) !== JSON.stringify(selected) || integrationIndex < 0 || selected.some((v) => visited.indexOf(v) >= integrationIndex)) issue("selection-path", routePath, `A complete path must visit selected members in order before integration: ${group.id}.`);
        }
        for (const e of essential) if (!essentialHere.has(e)) issue("essential-omission", routePath, `Normal route misses essential element: ${e}.`);
        if (profile.expectedPracticeSeconds !== undefined && sum !== profile.expectedPracticeSeconds) issue("duration-total", routePath, `Nominal timed seconds ${sum} differ from ${profile.expectedPracticeSeconds}.`);
      } else {
        const next = edges.get(id) ?? n.next;
        const targets = n.choices.length ? n.choices.map((c) => c.target) : next === null ? [] : [next];
        if (!targets.length) issue("dead-end", routePath, `No closure route from ${id}.`);
        for (const target of targets) { if (visits > L.routeVisits) break; walk(target, sum, essentialHere, hasSelf, hasPractice); }
      }
      onPath.delete(id);
    }
    walk(entryNodeId, 0, new Set(), false, false);
    for (const id of nodeIds) if (!omitted.has(id) && id !== earlyClosureNodeId && !reached.has(id)) issue("unreachable-node", routePath, `Unreachable active node: ${id}.`);
    if (pathCount) routes.push({ durationProfileId: profile.id, routeOverrideIds: overrides.map((o) => o.id), normalPathCount: pathCount, minTimedSeconds: minTimed, maxTimedSeconds: maxTimed, hasSelfPaced });
    else issue("no-closure", routePath, "No normal path reaches closure.");
    if (visits > L.routeVisits) break;
  }
  for (const profile of d.variants.durationProfiles) for (const key of Object.keys(profile.practiceSeconds)) if (!usedKeysByProfile.get(profile.id)?.has(key)) issue("duration-unused", `variants.durationProfiles.${profile.id}`, `Unused duration key: ${key}.`);
  for (const id of nodeIds) if (!globallyReached.has(id)) issue("unreachable-node", "score.nodes", `Node never reachable: ${id}.`);
  return { issues, routes: issues.length ? [] : routes };
}
