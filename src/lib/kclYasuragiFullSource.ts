import "server-only";
import { createHash } from "node:crypto";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";
import { inspectKclV2Inventory } from "@/features/yasuragi/lib/kcl-v2-inventory";
import { inspectCoverBytes, parseCoverAssetId } from "@/features/yasuragi/lib/practice-cover-core";
import { parseEquipmentCatalogue } from "./kclEquipmentCore";
import { PoseSchema } from "./yogiKnowledgeSchema";
import { deriveKclV1EvidenceBody, yasuragiV1RecordInventory } from "./kclYasuragiV1";
import type { KclEvidenceBody } from "./kclMigrationEvidence";

const sha = (value: Uint8Array | string) => createHash("sha256").update(value).digest("hex");
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const DRAFT_ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
const HASH = /^[a-f0-9]{64}$/;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const exact = (value: Record<string, unknown>, fields: string) => Object.keys(value).sort().join("|") === fields;
type Row = { id: string; sha: string };

/** Native, read-only v1/v2 source inventory. The source bundle is never a release authorization. */
export async function deriveKclYasuragiFullInventory(source: unknown, objects: Record<string, Buffer>,
  sourceKind: KclEvidenceBody["sourceKind"], sourceIdentity: string, sourceRevision: string) {
  const sharp = (await import("sharp")).default;
  if (!object(source) || !exact(source, "format|objectFiles|v1|v2") || source.format !== "kcl.yasuragi.full-source.v1" ||
      !object(source.v1) || !exact(source.v1, "expectedActiveIds|releases") ||
      !object(source.v2) || !exact(source.v2, "accepted|drafts|equipment|expectedActiveIds|poses") ||
      !Array.isArray(source.v2.drafts) || source.v2.drafts.length > 500 ||
      !Array.isArray(source.v2.accepted) || source.v2.accepted.length > 200 ||
      !Array.isArray(source.v2.expectedActiveIds) || source.v2.expectedActiveIds.length > 200 ||
      !Array.isArray(source.v2.poses) || source.v2.poses.length > 2000)
    throw new Error("Invalid complete Yasuragi source bundle");
  const v1 = source.v1;
  const v2 = source.v2 as { drafts: unknown[]; accepted: unknown[]; expectedActiveIds: unknown[];
    poses: unknown[]; equipment: unknown };
  const v1Refs = [...new Set((v1.releases as Array<{ poses: Record<string, { imageUrl: string }> }>).flatMap(release =>
    Object.values(release.poses).map(pose => pose.imageUrl)))].sort();
  const v1Images = Object.fromEntries(v1Refs.map(ref => [ref, objects[ref]]));
  const v1Body = await deriveKclV1EvidenceBody(v1.releases as never, v1.expectedActiveIds as never, v1Images,
    sourceKind, sourceIdentity, sourceRevision);
  const v1Records = yasuragiV1RecordInventory(v1.releases as never, v1.expectedActiveIds as never).practices;
  const drafts = new Map<string, { script: NonNullable<ReturnType<typeof inspectPracticeV2>["script"]>; sha: string }>();
  const draftRows: Row[] = [];
  for (const raw of v2.drafts) {
    if (!object(raw) || !exact(raw, "createdAt|draftId|script|sha256") ||
        typeof raw.draftId !== "string" || !DRAFT_ID.test(raw.draftId) || drafts.has(raw.draftId) ||
        typeof raw.createdAt !== "string" || !Number.isFinite(Date.parse(raw.createdAt)) ||
        typeof raw.sha256 !== "string" || !HASH.test(raw.sha256)) throw new Error("Invalid native v2 draft record");
    const checked = inspectPracticeV2(raw.script);
    if (!checked.report.ok || !checked.script || sha(JSON.stringify(checked.script)) !== raw.sha256)
      throw new Error("Invalid native v2 draft content");
    drafts.set(raw.draftId, { script: checked.script, sha: raw.sha256 });
    draftRows.push({ id: raw.draftId, sha: sha(JSON.stringify(raw)) });
  }
  const equipment = parseEquipmentCatalogue(v2.equipment);
  const poses = v2.poses as Array<{ id: string; mannequin_angled?: { asset_ref?: string } }>;
  const poseIds = poses.map(pose => pose?.id);
  if (poseIds.some(id => typeof id !== "string" || !ID.test(id)) || new Set(poseIds).size !== poseIds.length)
    throw new Error("Invalid canonical pose inventory");
  for (const pose of poses) if (!PoseSchema.strict().safeParse(pose).success)
    throw new Error("Invalid native canonical pose record");
  const inspectionPoses = poses.map(pose => {
    const bytes = objects[`v2:pose:${pose.id}`];
    if (!bytes) return pose;
    const format = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? "png" : "webp";
    return { ...pose, mannequin_angled: { ...pose.mannequin_angled,
      asset_ref: `/api/admin/kcl/yasuragi/image/${sha(bytes)}.${format}` } };
  });
  const acceptedRows: Row[] = [];
  const v2PracticeRows: Row[] = [];
  const v2Ids: string[] = [];
  const usedPoses = new Set<string>(), usedEquipment = new Set<string>(), usedCovers = new Set<string>();
  for (const raw of v2.accepted) {
    if (!object(raw) || !exact(raw, "acceptedAt|decision|draftId|practiceId|sourceSha") ||
        typeof raw.practiceId !== "string" || !ID.test(raw.practiceId) || v2Ids.includes(raw.practiceId) ||
        typeof raw.draftId !== "string" || typeof raw.sourceSha !== "string" ||
        typeof raw.acceptedAt !== "string" || !Number.isFinite(Date.parse(raw.acceptedAt)) ||
        !object(raw.decision) || !exact(raw.decision, "fullPreviewChecked|miniPreviewChecked|ownerAccepted") ||
        Object.values(raw.decision).some(value => value !== true)) throw new Error("Invalid v2 owner acceptance inventory");
    const draft = drafts.get(raw.draftId);
    if (!draft || draft.sha !== raw.sourceSha || draft.script.practiceId !== raw.practiceId)
      throw new Error("V2 acceptance source mismatch");
    const inspection = inspectKclV2Inventory(draft.script, inspectionPoses as never, new Set(poseIds.filter(id => !!objects[`v2:pose:${id}`])));
    if (!inspection.readyForOwnerReview) throw new Error("V2 native dependency inventory incomplete");
    for (const id of [...inspection.requiredPoseIds, ...inspection.alternativePoseIds]) usedPoses.add(id);
    for (const key of inspection.equipmentKeys) usedEquipment.add(key);
    if (draft.script.catalogue.coverAssetId) usedCovers.add(draft.script.catalogue.coverAssetId);
    v2Ids.push(raw.practiceId);
    acceptedRows.push({ id: raw.practiceId, sha: sha(JSON.stringify(raw)) });
    v2PracticeRows.push({ id: raw.practiceId, sha: sha(JSON.stringify({ draft: draft.sha, acceptance: raw })) });
  }
  const expected = v2.expectedActiveIds;
  if (expected.some(id => typeof id !== "string" || !ID.test(id)) || new Set(expected).size !== expected.length ||
      expected.slice().sort().join("|") !== v2Ids.slice().sort().join("|") ||
      v1Records.some(row => v2Ids.includes(row.id))) throw new Error("Yasuragi v1/v2 active ID inventory mismatch");
  const needed = new Set(v1Refs);
  for (const id of usedPoses) needed.add(`v2:pose:${id}`);
  for (const key of usedEquipment) needed.add(`v2:equipment:${sha(key)}`);
  for (const id of usedCovers) needed.add(`v2:cover:${id}`);
  if (Object.keys(objects).sort().join("|") !== [...needed].sort().join("|"))
    throw new Error("Yasuragi full source assets incomplete or unexpected");
  const assetHashes: Record<string, string> = { ...v1Body.assetHashes };
  for (const id of usedPoses) {
    const pose = poses.find(item => item.id === id)!;
    const ref = pose.mannequin_angled?.asset_ref;
    if (typeof ref !== "string" || !(/^(?:\/yogi-images\/[A-Za-z0-9_./-]+|\/api\/admin\/kcl\/yasuragi\/image\/[a-f0-9]{64})\.(?:png|webp)$/.test(ref) ||
        /^https:\/\/[A-Za-z0-9._/-]+\.(?:png|webp)$/.test(ref)))
      throw new Error("Invalid active v2 pose image reference");
    const bytes = objects[`v2:pose:${id}`];
    const meta = await sharp(bytes, { failOn: "error", limitInputPixels: 24_000_000 }).metadata();
    const privateHash = /\/image\/([a-f0-9]{64})\./.exec(ref)?.[1];
    if (!["png", "webp"].includes(meta.format ?? "") || !ref.endsWith(`.${meta.format}`) ||
        (privateHash && privateHash !== sha(bytes)))
      throw new Error("Invalid active v2 pose image bytes");
    await sharp(bytes, { failOn: "error", limitInputPixels: 24_000_000 }).stats();
    assetHashes[`v2:pose:${id}`] = sha(bytes);
  }
  for (const key of usedEquipment) {
    const record = equipment.records.find(item => item.key === key);
    if (!record) throw new Error("Missing native v2 equipment");
    const logical = `v2:equipment:${sha(key)}`;
    const bytes = objects[logical];
    const meta = await sharp(bytes, { failOn: "error", limitInputPixels: 24_000_000 }).metadata();
    if (meta.format !== "png" && meta.format !== "webp") throw new Error("Invalid active v2 equipment image");
    await sharp(bytes, { failOn: "error", limitInputPixels: 24_000_000 }).stats();
    if (record.imageRef && !record.imageRef.endsWith(`${sha(bytes)}.${meta.format}`))
      throw new Error("V2 equipment image identity mismatch");
    assetHashes[logical] = sha(bytes);
  }
  for (const id of usedCovers) {
    const parsed = parseCoverAssetId(id);
    if (!parsed) throw new Error("Invalid active v2 cover ID");
    const bytes = objects[`v2:cover:${id}`];
    if (inspectCoverBytes(bytes).assetId !== id) throw new Error("V2 cover byte identity mismatch");
    assetHashes[`v2:cover:${id}`] = sha(bytes);
  }
  const order = (rows: Row[]) => rows.sort((a, b) => a.id.localeCompare(b.id));
  const records = {
    practices: order([...v1Records, ...v2PracticeRows]),
    v2Drafts: order(draftRows), v2Accepted: order(acceptedRows),
    poses: order(poses.map(pose => ({ id: pose.id, sha: sha(JSON.stringify(pose)) }))),
    equipment: order(equipment.records.map(record => ({ id: record.key, sha: sha(JSON.stringify(record)) }))),
  };
  const body: KclEvidenceBody = { module: "yasuragi", sourceKind, sourceIdentity, sourceRevision,
    exportSha: sha(JSON.stringify(source)), inventorySha: sha(JSON.stringify(records)),
    activeIds: records.practices.map(row => row.id).sort(), assetHashes };
  return { body, records, v1Body };
}
