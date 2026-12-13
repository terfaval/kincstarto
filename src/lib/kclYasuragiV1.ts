import "server-only";
import { createHash } from "node:crypto";
import { fileWorkspace, kclLocalRoot } from "./kclWorkspace";
import { readKclPoseImageAsset, saveKclPoseImageAsset } from "./kclYasuragiImages";
import { digestRelease, publicSummary, validRelease, type PublicRelease } from "@/features/yasuragi/lib/practice-release-core";
import { validatePrototypeScript } from "@/features/yasuragi/lib/practice-engine";
import { verifyKclMigrationEvidence, type KclSignedEvidence, type KclEvidenceBody } from "./kclMigrationEvidence";

const KEY = "yasuragi/v1-migration.json";
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const HASH = /^[a-f0-9]{64}$/;
const digest = (value: Uint8Array | string) => createHash("sha256").update(value).digest("hex");
const json = (value: unknown) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`, "utf8");
type Asset = { sha: string; format: "png" | "webp" };
type V1Migration = { format: "kcl.yasuragi.v1-migration.v1"; source: "fixture" | "verified-live";
  expectedActiveIds: string[]; sourceInventorySha: string; releases: PublicRelease[]; imageAssets: Record<string, Asset>; evidence?: KclSignedEvidence };

function workspace() {
  const root = kclLocalRoot();
  if (!root) throw new Error("KCL local mode required");
  return fileWorkspace(root);
}
function validateReleases(releases: PublicRelease[], expectedIds: string[]) {
  if (!Array.isArray(releases) || releases.length > 200 || !Array.isArray(expectedIds) || expectedIds.length > 200 ||
      expectedIds.some(id => typeof id !== "string" || !ID.test(id)) || new Set(expectedIds).size !== expectedIds.length)
    throw new Error("Invalid v1 active inventory");
  const ids = releases.map(release => release.practiceId);
  if (new Set(ids).size !== ids.length || ids.slice().sort().join("|") !== expectedIds.slice().sort().join("|"))
    throw new Error("V1 active inventory does not match releases");
  for (const release of releases) if (!validRelease(release, release.practiceId, release.releaseId)) throw new Error("Invalid native v1 release");
  return digest(JSON.stringify(releases.map(release => ({ id: release.practiceId, sha: digestRelease(release) })).sort((a, b) => a.id.localeCompare(b.id))));
}
export function yasuragiV1RecordInventory(releases: PublicRelease[], expectedActiveIds: string[]) {
  validateReleases(releases, expectedActiveIds);
  return { practices: releases.map(release => ({ id: release.practiceId, sha: digestRelease(release) }))
    .sort((a, b) => a.id.localeCompare(b.id)) };
}
function imageRefs(releases: PublicRelease[]) {
  return [...new Set(releases.flatMap(release => Object.values(release.poses).map(pose => pose.imageUrl)))].sort();
}
/** Read-only offline inventory export; no workspace or legacy Blob access. */
export async function deriveKclV1EvidenceBody(releases: PublicRelease[], expectedActiveIds: string[], imageBytes: Record<string, Buffer>,
  sourceKind: KclEvidenceBody["sourceKind"], sourceIdentity: string, sourceRevision: string): Promise<KclEvidenceBody> {
  const sharp = (await import("sharp")).default;
  const inventorySha = validateReleases(releases, expectedActiveIds);
  const refs = imageRefs(releases);
  if (refs.length > 2000 || Object.keys(imageBytes).sort().join("|") !== refs.join("|")) throw new Error("V1 image inventory incomplete");
  const assetHashes: Record<string, string> = {};
  for (const ref of refs) {
    const bytes = imageBytes[ref];
    if (!Buffer.isBuffer(bytes)) throw new Error(`Missing v1 image bytes: ${ref}`);
    const metadata = await sharp(bytes, { failOn: "error", limitInputPixels: 24_000_000 }).metadata();
    if (metadata.format !== "png" && metadata.format !== "webp") throw new Error("Unsupported v1 image format");
    assetHashes[ref] = digest(bytes);
  }
  return { module: "yasuragi", sourceKind, sourceIdentity, sourceRevision,
    exportSha: digest(JSON.stringify(releases)), inventorySha, activeIds: expectedActiveIds.slice().sort(), assetHashes };
}
function expectedEvidence(source: "fixture" | "verified-live", releases: PublicRelease[], ids: string[], inventorySha: string,
  assets: Record<string, Asset>, body: KclEvidenceBody): KclEvidenceBody {
  return { ...body, module: "yasuragi", sourceKind: source === "verified-live" ? "operator-live" : "fixture",
    exportSha: digest(JSON.stringify(releases)), inventorySha, activeIds: ids.slice().sort(),
    assetHashes: Object.fromEntries(Object.entries(assets).map(([ref, asset]) => [ref, asset.sha])) };
}
function checkEvidence(source: "fixture" | "verified-live", releases: PublicRelease[], ids: string[], inventorySha: string,
  assets: Record<string, Asset>, evidence?: KclSignedEvidence) {
  if (!evidence || !process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY) return { verified: false, receiptSha: null };
  const proof = verifyKclMigrationEvidence(evidence, expectedEvidence(source, releases, ids, inventorySha, assets, evidence.body), process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY);
  return { verified: true, receiptSha: proof.receiptSha };
}

/** Explicit, auditable v1 import snapshot. This function never fetches a live store or remote image URL. */
export async function initializeKclV1Migration(releases: PublicRelease[], expectedActiveIds: string[], imageBytes: Record<string, Buffer>, source: "fixture" | "verified-live", evidence?: KclSignedEvidence) {
  const sharp = (await import("sharp")).default;
  if (source !== "fixture" && source !== "verified-live") throw new Error("Invalid v1 migration source");
  const sourceInventorySha = validateReleases(releases, expectedActiveIds);
  const refs = imageRefs(releases);
  if (refs.length > 2000 || Object.keys(imageBytes).sort().join("|") !== refs.join("|")) throw new Error("V1 image inventory incomplete");
  const imageAssets: Record<string, Asset> = {};
  for (const ref of refs) {
    const bytes = imageBytes[ref];
    if (!Buffer.isBuffer(bytes)) throw new Error(`Missing v1 image bytes: ${ref}`);
    const metadata = await sharp(bytes, { failOn: "error", limitInputPixels: 24_000_000 }).metadata();
    if (metadata.format !== "png" && metadata.format !== "webp") throw new Error("Unsupported v1 image format");
    imageAssets[ref] = { sha: digest(bytes), format: metadata.format };
  }
  if (!checkEvidence(source, releases, expectedActiveIds, sourceInventorySha, imageAssets, evidence).verified && source === "verified-live")
    throw new Error("Verified v1 migration requires independent source evidence");
  for (const ref of refs) {
    const bytes = imageBytes[ref];
    const asset = imageAssets[ref];
    if (!asset) throw new Error("Missing v1 image asset");
    const saved = await saveKclPoseImageAsset(bytes, asset.format);
    if (saved.sha !== asset.sha) throw new Error("V1 image source changed during import");
  }
  const document: V1Migration = { format: "kcl.yasuragi.v1-migration.v1", source,
    expectedActiveIds: expectedActiveIds.slice().sort(), sourceInventorySha, releases, imageAssets, ...(evidence ? { evidence } : {}) };
  await workspace().create(KEY, json(document));
  return readKclV1Migration();
}

export async function readKclV1Migration() {
  const stored = await workspace().read(KEY, 10_000_000);
  if (!stored) return null;
  const raw: unknown = JSON.parse(stored.bytes.toString("utf8"));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid v1 migration snapshot");
  const doc = raw as V1Migration;
  if (Object.keys(doc).sort().join("|") !== (doc.evidence ? "evidence|expectedActiveIds|format|imageAssets|releases|source|sourceInventorySha" : "expectedActiveIds|format|imageAssets|releases|source|sourceInventorySha") ||
      doc.format !== "kcl.yasuragi.v1-migration.v1" || !["fixture", "verified-live"].includes(doc.source) ||
      !Array.isArray(doc.releases) || !Array.isArray(doc.expectedActiveIds) ||
      !doc.imageAssets || typeof doc.imageAssets !== "object" || Array.isArray(doc.imageAssets) ||
      typeof doc.sourceInventorySha !== "string" || !HASH.test(doc.sourceInventorySha) ||
      validateReleases(doc.releases, doc.expectedActiveIds) !== doc.sourceInventorySha)
    throw new Error("Invalid v1 migration snapshot");
  const refs = imageRefs(doc.releases);
  if (Object.keys(doc.imageAssets).sort().join("|") !== refs.join("|")) throw new Error("V1 image inventory incomplete");
  for (const ref of refs) {
    const asset = doc.imageAssets[ref];
    if (!asset || !HASH.test(asset.sha) || (asset.format !== "png" && asset.format !== "webp")) throw new Error("Invalid v1 image mapping");
    await readKclPoseImageAsset(asset.sha, asset.format);
  }
  const proof = checkEvidence(doc.source, doc.releases, doc.expectedActiveIds, doc.sourceInventorySha, doc.imageAssets, doc.evidence);
  return { ...doc, sha: stored.sha, evidenceVerified: proof.verified, evidenceReceiptSha: proof.receiptSha,
    sourceExportSha: proof.verified ? doc.evidence!.body.exportSha : null,
    liveProvenance: proof.verified && doc.source === "verified-live" };
}

/** Frozen v1 payload and images; no v1→v2 conversion, no public Blob dependency. */
export async function projectKclYasuragiV1() {
  const migration = await readKclV1Migration();
  if (!migration) throw new Error("V1 migration inventory missing");
  const files: Array<{ path: string; bytes: Buffer; sha256: string }> = [];
  const add = (path: string, bytes: Buffer) => files.push({ path, bytes, sha256: digest(bytes) });
  const assets = new Set<string>();
  for (const release of migration.releases) {
    const poses = Object.fromEntries(await Promise.all(Object.entries(release.poses).map(async ([id, pose]) => {
      const asset = migration.imageAssets[pose.imageUrl];
      if (!asset || pose.id !== id) throw new Error("V1 pose image mapping incomplete");
      const bytes = await readKclPoseImageAsset(asset.sha, asset.format);
      const path = `public/content/yasuragi/poses/${asset.sha}.${asset.format}`;
      if (!assets.has(path)) { add(path, bytes); assets.add(path); }
      return [id, { ...pose, imageUrl: `/content/yasuragi/poses/${asset.sha}.${asset.format}` }] as const;
    })));
    if (validatePrototypeScript(release.script, poses).length) throw new Error(`Invalid native v1 playback: ${release.practiceId}`);
    const projected = { ...release, poses };
    add(`data/content/yasuragi/v1/${release.practiceId}.json`, json({ format: "kcl.yasuragi.public-v1.v1", originReleaseSha: digestRelease(release), release: projected }));
  }
  add("data/content/yasuragi/v1/catalog.json", json({ format: "kcl.yasuragi.v1-catalog.v1", complete: true,
    sourceInventorySha: migration.sourceInventorySha, practices: migration.releases.map(publicSummary) }));
  const after = await readKclV1Migration();
  if (after?.sha !== migration.sha) throw new Error("V1 migration changed during projection");
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files, counts: { practices: migration.releases.length, images: assets.size },
    source: migration.source, evidenceVerified: migration.evidenceVerified, liveProvenance: migration.liveProvenance,
    readyForRelease: false as const, inventorySha: migration.sha };
}
