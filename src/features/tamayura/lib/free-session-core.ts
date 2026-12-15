import { PLAYBACK_SCHEMA, type PlaybackNode } from "./session-resolution-core.ts";
import { summarizePlayback, type FreePlaybackPlan } from "./playback-plan-core.ts";
import type { CustomMeditationDraft } from "../../meditations/lib/custom-meditation-types.ts";

export const FREE_SESSION_SCHEMA = "tamayura.free-session.v1" as const;
export type FreeSession = {
  schema: typeof FREE_SESSION_SCHEMA; title: string;
  stages: { title: string; durationSec: number; cueId: string | null; repeats: number; persistentText?: string }[];
  openingCue: boolean; backgroundAssetId: string | null; clock: "hidden" | "subtle" | "exact";
};

/** Input has already passed the strict free session boundary. No persistence or personal ID. */
export function compileFreeSession(config: FreeSession): FreePlaybackPlan {
  const nodes: PlaybackNode[] = config.stages.map((s, i) => ({
    id: `stage-${i + 1}`, label: s.title.trim(), role: "practice", intro: null,
    persistentContent: s.persistentText === undefined ? null : { type: "text", lines: [s.persistentText.trim()] },
    practice: { mode: "timed", durationSeconds: s.durationSec, allowEarlyAdvance: false }, events: [],
    ...(s.cueId === null ? {} : { endCue: { cueId: s.cueId, repeat: s.repeats } }),
    next: i + 1 < config.stages.length ? `stage-${i + 2}` : "closure", choices: [],
  }));
  for (const id of ["closure", "early-closure"]) nodes.push({
    id, label: "Befejezés", role: "closure", intro: null, persistentContent: null, practice: { mode: "none" }, events: [], next: null, choices: [],
  });
  return {
    schema: PLAYBACK_SCHEMA, source: { kind: "free" }, title: config.title.trim(), entryNodeId: "stage-1", closureNodeId: "closure", earlyClosureNodeId: "early-closure", nodes,
    presentation: { layout: "single", clock: config.clock },
    audio: { background: config.backgroundAssetId === null ? null : { assetId: config.backgroundAssetId }, openingCue: config.openingCue ? "opening-signature" : null },
    durationSummary: summarizePlayback(nodes, "stage-1")!,
  };
}

/** Copy a previously parsed legacy preset; the legacy parser owns cue alias normalization.
 * Does not read/write localStorage, reuse IDs or claim the returned input has been validated. */
export function freeSessionFromLegacyDraft(draft: CustomMeditationDraft): FreeSession {
  return {
    schema: FREE_SESSION_SCHEMA, title: draft.title,
    stages: draft.stages.map((s) => ({ title: s.title, durationSec: s.durationSec, cueId: s.cueId, repeats: s.cueId === null ? 1 : s.repeats })),
    openingCue: true, backgroundAssetId: null, clock: "hidden",
  };
}
