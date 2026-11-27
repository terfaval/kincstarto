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

/**
 * A stable visual variation for a release ID; never depends on search result position.
 * This is only a decorative colour family, not a pose/character assignment.
 */
export function visualVariant(practiceId: string): 0 | 1 | 2 | 3 {
  let hash = 0;
  for (const char of practiceId) hash = ((hash * 31) + char.codePointAt(0)!) >>> 0;
  return (hash % 4) as 0 | 1 | 2 | 3;
}

/** Counts for truthful duration shortcuts. Empty groups are never featured. */
export function durationCounts(practices: readonly PublicPracticeSummary[]): Record<Exclude<DurationFilter, "all">, number> {
  return {
    short: practices.filter((item) => durationMatches(item.durationSec, "short")).length,
    medium: practices.filter((item) => durationMatches(item.durationSec, "medium")).length,
    long: practices.filter((item) => durationMatches(item.durationSec, "long")).length,
  };
}
