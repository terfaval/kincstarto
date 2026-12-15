import { CUSTOM_CUES } from "../../meditations/lib/custom-meditation-types.ts";
import type { FreeSession } from "./free-session-core.ts";
import type { PlaybackAudioCatalogue } from "./playback-plan-core.ts";

type AuthoredCase = { id: string; label: string; fixture: string; preferences: Record<string, string> };
const authored: AuthoredCase[] = [
  { id: "breath-count", label: "Egytől tízig · kísért", fixture: "breath-count", preferences: {} },
  { id: "breath-initiation", label: "Egytől tízig · indítási támasz", fixture: "breath-count", preferences: { countSupport: "initiation" } },
  { id: "breath-independent", label: "Egytől tízig · önálló", fixture: "breath-count", preferences: { countSupport: "independent" } },
  { id: "wang", label: "A fény visszatükröződése", fixture: "wang", preferences: {} },
  { id: "shikantaza", label: "Csak ülni", fixture: "shikantaza", preferences: { reminders: "essential" } },
  { id: "zuowang", label: "A dolgok elengedése", fixture: "zuowang", preferences: {} },
  { id: "metta", label: "Határok nélkül · kettős felület", fixture: "metta", preferences: { display: "dual" } },
  { id: "metta-single", label: "Határok nélkül · egyfelületes, rövid", fixture: "metta", preferences: { display: "single", durationProfile: "short" } },
  { id: "metta-clock", label: "Határok nélkül · finom időjelzés", fixture: "metta", preferences: { clock: "subtle", display: "dual" } },
  { id: "japa", label: "A név csendje · kettős felület", fixture: "japa", preferences: {} },
  { id: "japa-single", label: "A név csendje · egyfelületes", fixture: "japa", preferences: { display: "single", phraseSet: "hari" } },
  { id: "analytical", label: "Semmi sem marad ugyanaz · két kérdés", fixture: "analytical", preferences: { questions: "both" } },
  { id: "body-scan", label: "Testközelben · átfogó", fixture: "body-scan", preferences: {} },
  { id: "body-accessible", label: "Testközelben · hozzáférhető", fixture: "body-scan", preferences: { resolution: "accessible" } },
  { id: "defusion", label: "Ami továbbúszik", fixture: "defusion", preferences: {} },
  { id: "defusion-verbal", label: "Ami továbbúszik · verbális", fixture: "defusion", preferences: { approach: "verbal" } },
  { id: "sensory", label: "Ami körülvesz · minden horgony", fixture: "sensory", preferences: {} },
  { id: "sensory-sound", label: "Ami körülvesz · csak hangok", fixture: "sensory", preferences: { senses: "sound" } },
];
const free: { id: string; label: string; config: FreeSession }[] = [
  { id: "free-cues", label: "Hangpróba · nyitóhang és ismétlés (45 mp)", config: { schema: "tamayura.free-session.v1", title: "Hangpróba", openingCue: true, backgroundAssetId: null, clock: "exact", stages: [
    { title: "Első szakasz", durationSec: 15, cueId: "bells", repeats: 1 },
    { title: "Csendes váltás", durationSec: 15, cueId: null, repeats: 1, persistentText: "Maradj a természetes légzésnél." },
    { title: "Ismételt záróhang", durationSec: 15, cueId: "singing-bowl-hit", repeats: 2 },
  ] } },
  { id: "free-silent", label: "Csendes próba (30 mp)", config: { schema: "tamayura.free-session.v1", title: "Csendes próba", openingCue: false, backgroundAssetId: null, clock: "hidden", stages: [
    { title: "Csend", durationSec: 15, cueId: null, repeats: 1 }, { title: "Szöveges horgony", durationSec: 15, cueId: null, repeats: 1, persistentText: "Érzékeld a tested támaszát." },
  ] } },
  { id: "free-background", label: "Hangalap és jelzőhang (30 mp)", config: { schema: "tamayura.free-session.v1", title: "Hangalap-próba", openingCue: true, backgroundAssetId: "pad_deep_neutral_01", clock: "subtle", stages: [
    { title: "Hangalap", durationSec: 15, cueId: "windchime", repeats: 1 }, { title: "Lezárás", durationSec: 15, cueId: "cymbal", repeats: 1 },
  ] } },
];
export const previewCases = [...authored.map(({ id, label }) => ({ id, label, kind: "authored" as const })), ...free.map(({ id, label }) => ({ id, label, kind: "free" as const }))];
/** Closed registry: no user paths, arbitrary URLs, or user-supplied configuration. */
export function getPreviewCase(id: unknown) {
  const a = authored.find((c) => c.id === id);
  if (a) return { kind: "authored" as const, ...structuredClone(a) };
  const f = free.find((c) => c.id === id);
  return f ? { kind: "free" as const, ...structuredClone(f) } : null;
}
/** Declared assets for device QA, not proof the media exists or is audible. */
export function previewAudioCatalogue(): PlaybackAudioCatalogue {
  return { cueIds: CUSTOM_CUES.map((c) => c.id), openingAvailable: true, backgroundAssetIds: ["pad_deep_neutral_01"] };
}
