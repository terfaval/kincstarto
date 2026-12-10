import "server-only";
import { fileWorkspace, kclLocalRoot } from "./kclWorkspace";
import { readKclV2Acceptance } from "./kclYasuragiAcceptance";
import { readKclV2InventoryForSource } from "./kclYasuragiInventory";
import { readKclPoseCatalogue } from "./kclYasuragiCatalogue";
import { readPracticeV2Draft } from "@/features/yasuragi/lib/practice-v2-draft-store";
import { buildYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import { buildKclV2HoldSwitchGuides } from "@/features/yasuragi/lib/kcl-v2-inventory";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";
import { coverPrivatePreviewUrl } from "@/features/yasuragi/lib/practice-cover-id";
import type { PublicPracticeSummary } from "@/features/yasuragi/lib/practice-release-core";
import { ALLOWED_PROPS } from "./yogiPropCatalog";
import { resolveKclEquipmentDependencies } from "./kclYasuragiEquipment";

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;

/** Local accepted content is visible only to authenticated callers of the public routes. */
export async function readLocalKclAcceptedV2(practiceId: string, repo = process.cwd(), beforeFinalCheck?: () => Promise<void>) {
  if (!ID.test(practiceId)) throw new Error("Invalid practice ID");
  const root = kclLocalRoot();
  if (!root) throw new Error("KCL local mode required");
  return fileWorkspace(root).withYasuragiLock(async () => {
  const accepted = await readKclV2Acceptance(practiceId, repo);
  if (!accepted?.current) return null;
  const [draft, catalogue, snapshot] = await Promise.all([
    readPracticeV2Draft(accepted.draftId), readKclPoseCatalogue(),
    readKclV2InventoryForSource(practiceId, accepted.draftId, accepted.sourceSha, repo),
  ]);
  if (!draft || !catalogue || draft.sha256 !== accepted.sourceSha || catalogue.sha !== snapshot.catalogueSha || !snapshot.inventory.readyForOwnerReview)
    throw new Error("Accepted local v2 source changed");
  const all = buildYasuragiPosePreviews(catalogue.poses);
  const report = inspectPracticeV2(draft.script, { poses: all, equipmentKeys: ALLOWED_PROPS });
  if (!report.report.ok || !report.script || !report.report.previewImagesAvailable || !report.report.durationEstimate)
    throw new Error("Accepted local v2 playback unavailable");
  const ids = new Set([...snapshot.inventory.requiredPoseIds, ...snapshot.inventory.alternativePoseIds]);
  const poses = Object.fromEntries(Object.entries(all).filter(([id]) => ids.has(id)));
  const guides = buildKclV2HoldSwitchGuides(report.script, catalogue.poses, poses, new Set(Object.keys(snapshot.imageHashes)));
  const equipment = await resolveKclEquipmentDependencies(snapshot.inventory.equipmentKeys, repo);
  if (JSON.stringify(equipment.semanticHashes) !== JSON.stringify(snapshot.equipmentSemanticHashes) ||
      JSON.stringify(equipment.imageHashes) !== JSON.stringify(snapshot.equipmentImageHashes)) throw new Error("Accepted local equipment changed");
  const coverUrl = coverPrivatePreviewUrl(draft.script.catalogue.coverAssetId);
  const summary: PublicPracticeSummary = { practiceId, title: draft.script.title, version: draft.script.version,
    durationSec: report.report.durationEstimate.typicalSec, publishedAt: accepted.acceptedAt, releaseId: accepted.sha, coverUrl };
  if (beforeFinalCheck) await beforeFinalCheck();
  const [acceptanceAfter, snapshotAfter] = await Promise.all([
    readKclV2Acceptance(practiceId, repo),
    readKclV2InventoryForSource(practiceId, accepted.draftId, accepted.sourceSha, repo),
  ]);
  if (!acceptanceAfter?.current || acceptanceAfter.sha !== accepted.sha ||
      JSON.stringify(snapshotAfter) !== JSON.stringify(snapshot)) throw new Error("Accepted local v2 source changed during playback read");
  return { summary, script: report.script, report: report.report, poses, switchGuides: guides, coverUrl, equipment: equipment.localRecords };
  });
}

export async function listLocalKclAcceptedV2(repo = process.cwd()): Promise<PublicPracticeSummary[]> {
  const root = kclLocalRoot();
  if (!root) throw new Error("KCL local mode required");
  return fileWorkspace(root).withYasuragiLock(async () => {
  const names = await fileWorkspace(root).list("yasuragi/accepted-practices");
  const results: PublicPracticeSummary[] = [];
  for (const name of names.sort()) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}\.json$/.test(name)) throw new Error("Invalid accepted local practice filename");
    const item = await readLocalKclAcceptedV2(name.slice(0, -5), repo);
    if (item) results.push(item.summary);
  }
  return results;
  });
}
