import type { PracticeV2DraftSummary } from "./practice-v2-draft-store";

export type V2PracticeGroup = { practiceId: string; latest: PracticeV2DraftSummary; versions: PracticeV2DraftSummary[]; historyComplete: boolean };

/** Group only fetched pages. Until the cursor ends, history and latest status are provisional. */
export function groupV2PracticeDrafts(items: readonly PracticeV2DraftSummary[], hasMore: boolean, search = ""): V2PracticeGroup[] {
  const byPractice = new Map<string, Map<string, PracticeV2DraftSummary>>();
  for (const item of items) {
    let versions = byPractice.get(item.practiceId);
    if (!versions) { versions = new Map(); byPractice.set(item.practiceId, versions); }
    versions.set(item.draftId, item);
  }
  const compare = (a: PracticeV2DraftSummary, b: PracticeV2DraftSummary) =>
    Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.draftId.localeCompare(a.draftId);
  const query = search.trim().toLocaleLowerCase("hu-HU");
  return [...byPractice].map(([practiceId, map]) => {
    const versions = [...map.values()].sort(compare);
    return { practiceId, latest: versions[0], versions, historyComplete: !hasMore };
  }).filter(group => !query || group.practiceId.toLocaleLowerCase("hu-HU").includes(query) ||
    group.versions.some(item => `${item.title} ${item.version} ${item.draftId}`.toLocaleLowerCase("hu-HU").includes(query)))
    .sort((a, b) => compare(a.latest, b.latest) || a.practiceId.localeCompare(b.practiceId, "hu-HU"));
}
