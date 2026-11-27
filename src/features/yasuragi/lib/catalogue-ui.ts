import type { PublicPracticeSummary } from "./practice-release-core";

export type DurationFilter = "all" | "short" | "medium" | "long";
export type DayPhase = "morning" | "day" | "evening";

/** A Hungarian title search is accent-insensitive, but does not guess unpublished metadata. */
export function foldSearch(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("hu-HU").trim();
}

export function durationMatches(seconds: number, filter: DurationFilter): boolean {
  if (filter === "short") return seconds <= 15 * 60;
  if (filter === "medium") return seconds > 15 * 60 && seconds <= 30 * 60;
  if (filter === "long") return seconds > 30 * 60;
  return true;
}

export function filterPractices(
  practices: readonly PublicPracticeSummary[], query: string, duration: DurationFilter,
): PublicPracticeSummary[] {
  const folded = foldSearch(query);
  return practices.filter((practice) => durationMatches(practice.durationSec, duration) &&
    (!folded || foldSearch(practice.title).includes(folded)));
}

/** Europe/Budapest is a deliberate, documented v1 editorial timezone; no per-user tracking. */
export function phaseAt(date: Date): DayPhase {
  const hour = Number(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Budapest", hour: "2-digit", hourCycle: "h23",
  }).format(date));
  return hour < 11 && hour >= 5 ? "morning" : hour >= 18 || hour < 5 ? "evening" : "day";
}

/** Only approved publication fields are used; title is never treated as intensity/mood metadata. */
export function orderPublicPractices(practices: readonly PublicPracticeSummary[], phase: DayPhase): PublicPracticeSummary[] {
  const targetMinutes = phase === "morning" ? 16 : phase === "evening" ? 24 : 20;
  return [...practices].sort((a, b) => {
    const difference = Math.abs(a.durationSec / 60 - targetMinutes) - Math.abs(b.durationSec / 60 - targetMinutes);
    if (difference) return difference;
    return a.practiceId.localeCompare(b.practiceId, "hu-HU");
  });
}
