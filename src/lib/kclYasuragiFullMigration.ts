import "server-only";
import { createHash } from "node:crypto";
import { fileWorkspace, kclLocalRoot } from "./kclWorkspace";
import { deriveKclYasuragiFullInventory } from "./kclYasuragiFullSource";
import { verifyKclMigrationEvidence, type KclSignedEvidence } from "./kclMigrationEvidence";
import { approvedKclMigrationImport } from "./kclMigrationApproval";
import { initializeKclV1Migration } from "./kclYasuragiV1";
import { initializeKclPoseCatalogue, readKclPoseCatalogue } from "./kclYasuragiCatalogue";
import { readEquipmentCatalogue, saveEquipmentCatalogue } from "./kclEquipmentStore";
import { saveKclPoseImageAsset } from "./kclYasuragiImages";
import { savePrivateYasuragiCover } from "@/features/yasuragi/lib/practice-cover-store";
import { readPracticeV2Draft } from "@/features/yasuragi/lib/practice-v2-draft-store";

const PREFIX = "yasuragi/migration-base/";
const sha = (value: Uint8Array | string) => createHash("sha256").update(value).digest("hex");
const json = (value: unknown) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`, "utf8");
type Source = { format: "kcl.yasuragi.full-source.v1";
  v1: { releases: Parameters<typeof initializeKclV1Migration>[0]; expectedActiveIds: string[] };
  v2: { drafts: Array<{ draftId: string; createdAt: string; sha256: string; script: unknown }>;
    accepted: Array<{ practiceId: string; draftId: string; sourceSha: string; acceptedAt: string;
      decision: { fullPreviewChecked: true; miniPreviewChecked: true; ownerAccepted: true } }>;
    expectedActiveIds: string[]; poses: Array<{ id: string; mannequin_angled: { asset_ref: string | null }; [key: string]: unknown }>;
    equipment: Awaited<ReturnType<typeof readEquipmentCatalogue>>["catalogue"] };
  objectFiles: Record<string, string> };

function workspace() {
  const root = kclLocalRoot();
  if (!root) throw new Error("KCL local mode required");
  return { root, store: fileWorkspace(root) };
}

/** Signed source remains immutable; imported accepted status is only a trial until a fresh owner decision. */
export async function initializeKclFullYasuragiMigration(raw: unknown, objects: Record<string, Buffer>, evidence: KclSignedEvidence) {
  const key = process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY;
  if (!key || evidence?.body?.sourceKind !== "operator-live" || evidence.body.module !== "yasuragi")
    throw new Error("Independent full Yasuragi migration evidence required");
  const { body } = await deriveKclYasuragiFullInventory(raw, objects, "operator-live",
    evidence.body.sourceIdentity, evidence.body.sourceRevision);
  const proof = verifyKclMigrationEvidence(evidence, body, key);
  const source = raw as Source;
  const { root, store } = workspace();
  const usedImageKeys = Object.keys(objects).filter(name => name.startsWith("v2:pose:") || name.startsWith("v2:equipment:"));
  const localImages: Record<string, string> = {};
  for (const logical of usedImageKeys) {
    const bytes = objects[logical];
    const format = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? "png" : "webp";
    localImages[logical] = (await saveKclPoseImageAsset(bytes, format)).url;
  }
  for (const logical of Object.keys(objects).filter(name => name.startsWith("v2:cover:"))) {
    const saved = await savePrivateYasuragiCover(objects[logical]);
    if (`v2:cover:${saved.assetId}` !== logical) throw new Error("Imported cover identity changed");
  }
  const poses = source.v2.poses.map(pose => {
    const image = localImages[`v2:pose:${pose.id}`];
    return image ? { ...pose, mannequin_angled: { ...pose.mannequin_angled, asset_ref: image } } : pose;
  });
  await initializeKclPoseCatalogue(poses, "verified-live");
  const catalogue = { ...source.v2.equipment, records: source.v2.equipment.records.map(record => {
    const image = localImages[`v2:equipment:${sha(record.key)}`];
    return image ? { ...record, imageRef: image } : record;
  }) };
  await saveEquipmentCatalogue(root, await readEquipmentCatalogue(root), catalogue);
  for (const draft of source.v2.drafts) {
    await store.create(`yasuragi/practice-v2-drafts/${draft.draftId}`, json(draft));
    const confirmed = await readPracticeV2Draft(draft.draftId);
    if (!confirmed || confirmed.sha256 !== draft.sha256) throw new Error("Imported v2 draft readback mismatch");
  }
  if (source.v2.accepted.length) {
    const entries = Object.fromEntries(source.v2.accepted.map(row => [row.practiceId, { draftId: row.draftId, sourceSha: row.sourceSha }]));
    await store.create("yasuragi/accepted-v2.json", json({ format: "kcl.yasuragi.accepted-v2.v1", source: "fixture", entries }));
  }
  const v1Images = Object.fromEntries(Object.keys(objects).filter(key => !key.startsWith("v2:")).map(ref => [ref, objects[ref]]));
  await initializeKclV1Migration(source.v1.releases, source.v1.expectedActiveIds, v1Images, "fixture");
  await store.create(`${PREFIX}source.json`, json(source));
  await store.create(`${PREFIX}evidence.json`, json(evidence));
  for (const [logical, bytes] of Object.entries(objects))
    await store.create(`${PREFIX}objects/${sha(logical)}.bin`, bytes);
  const imported = await readKclFullYasuragiMigration();
  if (!imported || imported.body.exportSha !== body.exportSha || imported.receiptSha !== proof.receiptSha ||
      (await readKclPoseCatalogue())?.source !== "verified-live") throw new Error("Full Yasuragi source readback mismatch");
  return { evidenceVerified: true as const, liveProvenance: true as const, receiptSha: proof.receiptSha,
    sourceExportSha: body.exportSha, activeIds: body.activeIds };
}

/** Revalidates immutable source, object bytes and independent signature after restart. */
export async function readKclFullYasuragiMigration() {
  const { root, store } = workspace();
  const sourceFile = await store.read(`${PREFIX}source.json`, 10_000_000);
  if (!sourceFile) return null;
  const evidenceFile = await store.read(`${PREFIX}evidence.json`, 20_000);
  if (!evidenceFile) throw new Error("Yasuragi full source evidence missing");
  const source = JSON.parse(sourceFile.bytes.toString("utf8")) as Source;
  const evidence = JSON.parse(evidenceFile.bytes.toString("utf8")) as KclSignedEvidence;
  if (!source.objectFiles || typeof source.objectFiles !== "object" || Array.isArray(source.objectFiles) ||
      Object.keys(source.objectFiles).length > 20_000 || evidence?.body?.sourceKind !== "operator-live")
    throw new Error("Invalid Yasuragi full source baseline");
  const objects: Record<string, Buffer> = {};
  for (const logical of Object.keys(source.objectFiles)) {
    const stored = await store.read(`${PREFIX}objects/${sha(logical)}.bin`, 20_000_000);
    if (!stored) throw new Error("Yasuragi full source object missing");
    objects[logical] = stored.bytes;
  }
  const { body, v1Body } = await deriveKclYasuragiFullInventory(source, objects, "operator-live",
    evidence.body.sourceIdentity, evidence.body.sourceRevision);
  const key = process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY;
  if (!key) throw new Error("Independent full Yasuragi migration key missing");
  const proof = verifyKclMigrationEvidence(evidence, body, key);
  const approved = await approvedKclMigrationImport(root, "yasuragi", proof.receiptSha, body.exportSha);
  return { source, body, v1Body, receiptSha: proof.receiptSha, approved, sourceExportSha: body.exportSha };
}
