import { CUSTOM_CUES, type CustomCueId, type CustomMeditationDraft, type CustomMeditationStage } from "../../meditations/lib/custom-meditation-types.ts";
import { FREE_SESSION_SCHEMA, freeSessionFromLegacyDraft, type FreeSession } from "./free-session-core.ts";
import type { PlaybackAudioCatalogue } from "./playback-plan-core.ts";

export type FreeEditorStage = CustomMeditationStage & { persistentText?: string };
export type FreeEditorDraft = { title: string; stages: FreeEditorStage[] };
export type FreeEditorOptions = Pick<FreeSession, "openingCue" | "backgroundAssetId" | "clock">;

/** Versioned, non-personal starting configuration. Admin publication is a separate
 * operation; a browser-local legacy default must never become the shared default. */
export function defaultFreeSession(): FreeSession {
  return {
    schema: FREE_SESSION_SCHEMA,
    title: "Szabad meditáció",
    stages: [{ title: "Csendes ülés", durationSec: 1200, cueId: "singing-bowl-hit", repeats: 1 }],
    openingCue: true, backgroundAssetId: null, clock: "hidden",
  };
}

/** Fixed assets present in the repository's audio inventory, not arbitrary URLs.
 * The player still handles missing media at playback time. */
export const FREE_BACKGROUND_ASSET_ID = "pad_deep_neutral_01";
export function freeSessionAudioCatalogue(): PlaybackAudioCatalogue {
  return {
    cueIds: CUSTOM_CUES.map((cue) => cue.id),
    openingAvailable: true,
    backgroundAssetIds: [FREE_BACKGROUND_ASSET_ID],
  };
}

/** Local editor IDs are UI-only; neither IDs nor the legacy preset identity
 * survive the session projection. All arrays/objects are fresh copies. */
export function editorFromFreeSession(config: FreeSession): { draft: FreeEditorDraft; options: FreeEditorOptions } {
  return {
    draft: {
      title: config.title,
      stages: config.stages.map((s, i) => ({
        ...s, id: `initial-stage-${i + 1}`, cueId: s.cueId as CustomCueId | null,
      })),
    },
    options: { openingCue: config.openingCue, backgroundAssetId: config.backgroundAssetId, clock: config.clock },
  };
}

/** Called only with a previously parsed legacy preset; no storage or writes. */
export function editorFromLegacyPreset(preset: CustomMeditationDraft) {
  return editorFromFreeSession(freeSessionFromLegacyDraft(preset));
}

/** Project the editor into the strict resolver input, never a persisted preset.
 * The native resolver owns validation and the audio dependency boundary. */
export function freeSessionFromEditor(draft: FreeEditorDraft, options: FreeEditorOptions): FreeSession {
  return {
    schema: FREE_SESSION_SCHEMA,
    title: draft.title.trim(),
    stages: draft.stages.map(({ title, durationSec, cueId, repeats, persistentText }) => ({
      title: title.trim(), durationSec, cueId, repeats: cueId === null ? 1 : repeats,
      ...(persistentText?.trim() ? { persistentText: persistentText.trim() } : {}),
    })),
    openingCue: options.openingCue, backgroundAssetId: options.backgroundAssetId, clock: options.clock,
  };
}

/** An ad-hoc session needs no identity. Keep order, time, cues and text, but
 * derive display labels from the final order rather than collecting names. */
export function anonymousFreeSessionFromEditor(draft: FreeEditorDraft, options: FreeEditorOptions): FreeSession {
  return freeSessionFromEditor({
    title: "Szabad meditáció",
    stages: draft.stages.map((stage, index) => ({ ...stage, title: `${index + 1}. szakasz` })),
  }, options);
}

/** Editor-only neutral starting point, never a playable or saved session.
 * The user explicitly adds at least one stage; nothing is inherited from the
 * administrator's preset or the prior temporary session. */
export function blankFreeSession(): FreeSession {
  return { schema: FREE_SESSION_SCHEMA, title: "", stages: [],
    openingCue: false, backgroundAssetId: null, clock: "hidden" };
}
