import type { PublicPracticeSummary } from "./practice-release-core";
import { orderPublicPractices, type DayPhase } from "./catalogue-ui";

/** Transitional catalogue: source failures remain visible while healthy rows stay reachable. */
export async function loadKclGradualYasuragiCatalogue(
  legacyRead: () => Promise<PublicPracticeSummary[]>,
  v2Read: () => Promise<PublicPracticeSummary[]>,
  phase: DayPhase,
) {
  const [legacyResult, v2Result] = await Promise.allSettled([legacyRead(), v2Read()]);
  const legacy = legacyResult.status === "fulfilled" ? legacyResult.value : [];
  const v2 = v2Result.status === "fulfilled" ? v2Result.value : [];
  const v2Ids = new Set(v2.map(item => item.practiceId));
  const practices = orderPublicPractices([...legacy.filter(item => !v2Ids.has(item.practiceId)), ...v2], phase);
  const partialUnavailable = legacyResult.status === "rejected" || v2Result.status === "rejected";
  return { practices, partialUnavailable, unavailable: partialUnavailable && practices.length === 0 };
}
