import "server-only";
import { createHash } from "node:crypto";
import { fileWorkspace, kclLocalRoot } from "./kclWorkspace";
import { resolveKclEquipmentDependencies } from "./kclYasuragiEquipment";
import { readAcceptedV2 } from "./kclYasuragiAccepted";
import { readKclPoseCatalogue } from "./kclYasuragiCatalogue";
import { verifyKclLocalPoseImages } from "./kclYasuragiImages";
import { readPracticeV2Draft } from "@/features/yasuragi/lib/practice-v2-draft-store";
import { inspectKclV2Inventory } from "@/features/yasuragi/lib/kcl-v2-inventory";
import { readPrivateYasuragiCover } from "@/features/yasuragi/lib/practice-cover-store";
import { parseCoverAssetId } from "@/features/yasuragi/lib/practice-cover-id";

/** Read-only snapshot for one locally selected trial, using the shared external pose source. */
export async function readKclV2Inventory(practiceId: string, repo = process.cwd()) {
  const root = kclLocalRoot();
  if (!root) throw new Error("KCL local mode required");
  return fileWorkspace(root).withYasuragiLock(async () => {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(practiceId)) throw new Error("Invalid practice ID");
  const selection = await readAcceptedV2();
  const entry = selection?.entries[practiceId];
  if (!selection || !entry) throw new Error("No selected v2 trial");
  const snapshot = await readKclV2InventoryForSource(practiceId, entry.draftId, entry.sourceSha, repo);
  const selectionAfter = await readAcceptedV2();
  if (selectionAfter?.sha !== selection.sha) throw new Error("Yasuragi trial selection changed during inventory");
  const inventorySha = createHash("sha256").update(JSON.stringify({ ...snapshot, selectionSha: selection.sha })).digest("hex");
  return { ...snapshot, selectionSha: selection.sha, provenance: selection.source, inventorySha };
  });
}

/** Resolve the immutable source recorded by an earlier acceptance, independent of the current trial selection. */
export async function readKclV2InventoryForSource(practiceId: string, draftId: string, sourceSha: string, repo = process.cwd()) {
  const root = kclLocalRoot();
  if (!root) throw new Error("KCL local mode required");
  return fileWorkspace(root).withYasuragiLock(async () => {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(practiceId)) throw new Error("Invalid practice ID");
  const draft = await readPracticeV2Draft(draftId);
  if (!draft || draft.sha256 !== sourceSha || draft.script.practiceId !== practiceId) throw new Error("Selected v2 source changed");
  const catalogue = await readKclPoseCatalogue();
  if (!catalogue) throw new Error("Local canonical pose catalogue is missing");
  const preliminary = inspectKclV2Inventory(draft.script, catalogue.poses);
  const referenced = new Set([...preliminary.requiredPoseIds, ...preliminary.alternativePoseIds]);
  const evidence = await verifyKclLocalPoseImages(repo, catalogue.poses.filter(pose => referenced.has(pose.id)));
  const inventory = inspectKclV2Inventory(draft.script, catalogue.poses, evidence.verified);
  const equipment = await resolveKclEquipmentDependencies(inventory.equipmentKeys, repo);
  const coverId = draft.script.catalogue.coverAssetId;
  const cover = coverId ? await readPrivateYasuragiCover(coverId) : null;
  if (coverId && !cover) throw new Error("V2 cover asset missing");
  const coverHash = coverId ? parseCoverAssetId(coverId)!.hash : null;
  const dependentPoseHashes = Object.fromEntries(catalogue.poses.filter(pose => referenced.has(pose.id))
    .map(pose => [pose.id, createHash("sha256").update(JSON.stringify(pose)).digest("hex")]));
  // The native player uses pose text, safety and validated state; image slots and generation metadata are visual revisions.
  const dependentPoseSemanticHashes = Object.fromEntries(catalogue.poses.filter(pose => referenced.has(pose.id))
    .sort((a, b) => a.id.localeCompare(b.id)).map(pose => {
      const { mannequin_front, mannequin_angled, ai_generated, ai_confidence, validated_by, ...meaning } = pose;
      return [pose.id, createHash("sha256").update(JSON.stringify(meaning)).digest("hex")];
    }));
  const catalogueAfter = await readKclPoseCatalogue();
  if (catalogueAfter?.sha !== catalogue.sha) throw new Error("Yasuragi catalogue changed during inventory");
  return { practiceId, draftId: draft.draftId, draftSha: draft.sha256, catalogueSha: catalogue.sha,
    catalogueProvenance: catalogue.source, imageHashes: evidence.hashes, dependentPoseHashes, dependentPoseSemanticHashes,
    equipmentSemanticHashes: equipment.semanticHashes, equipmentImageHashes: equipment.imageHashes, coverHash, inventory };
  });
}
