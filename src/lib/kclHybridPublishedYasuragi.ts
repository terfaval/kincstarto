import "server-only";
import { lstat, readFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { PoseSchema } from "./yogiKnowledgeSchema";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";
import { parseCoverAssetId } from "@/features/yasuragi/lib/practice-cover-id";
import { transferDependencies } from "@/features/yasuragi/lib/kcl02-transfer-core";
import { hybridIdentityKey, hybridSha, type HybridAsset, type HybridDependency, type HybridIdentity } from "./kclHybridRevision";
import type { PublishedHybridRecord } from "./kclHybridOverlay";

const SHA = /^[a-f0-9]{64}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const MEDIA = /^\/content\/yasuragi\/(poses|equipment|covers)\/([a-f0-9]{64})\.(png|webp)$/;
const MAX_SOURCE = 20 * 1024 * 1024;
type Detailed = PublishedHybridRecord & { payload: Uint8Array; dependencies: HybridDependency[]; sourcePath: string };
export type KclPublishedYasuragiSnapshot = { snapshotSha256: string; sourceHashes: Record<string, string>;
  records: Detailed[]; assetHashes: Record<string, { byteLength: number; path: string }> };

async function safeRead(repo: string, relative: string, max = MAX_SOURCE) {
  const root = resolve(repo), path = resolve(root, ...relative.split("/"));
  if (!path.startsWith(root + sep)) throw new Error("Published path outside repository");
  let at = root;
  for (const part of relative.split("/")) {
    at = join(at, part);
    if ((await lstat(at)).isSymbolicLink()) throw new Error("Published symlink forbidden");
  }
  const bytes = await readFile(path);
  if (bytes.length < 1 || bytes.length > max) throw new Error("Published source size invalid");
  return bytes;
}
const projection = (value: unknown) => Buffer.from(JSON.stringify(value), "utf8");
const identity = (contentType: HybridIdentity["contentType"], contentId: string): HybridIdentity =>
  ({ module: "yasuragi", contentType, contentId });
const ref = (target: HybridIdentity, releaseId: string): HybridDependency =>
  ({ target, source: "published", revisionId: null, releaseId });

/** Reads only the Git-published repo tree. No workspace, Blob or private draft lookup. */
export async function readKclPublishedYasuragiSnapshot(repo = process.cwd()): Promise<KclPublishedYasuragiSnapshot> {
  const sourceHashes: Record<string, string> = {}, assets: Record<string, { byteLength: number; path: string }> = {};
  async function source(path: string) {
    const bytes = await safeRead(repo, path);
    const digest = hybridSha(bytes);
    if (sourceHashes[path] && sourceHashes[path] !== digest) throw new Error("Published source changed during read");
    sourceHashes[path] = digest;
    return bytes;
  }
  async function media(url: string): Promise<HybridAsset> {
    const match = MEDIA.exec(url);
    if (!match) throw new Error("Invalid published media URL");
    const path = `public${url}`;
    const bytes = await source(path);
    if (hybridSha(bytes) !== match[2]) throw new Error("Published media hash mismatch");
    const previous = assets[match[2]];
    if (previous && previous.byteLength !== bytes.length) throw new Error("Published media identity collision");
    assets[match[2]] = { byteLength: bytes.length, path };
    return { assetId: url, sha256: match[2], byteLength: bytes.length };
  }
  const catalogRaw = await source("data/content/yasuragi/catalog.json");
  const posesRaw = await source("data/content/yasuragi/poses.json");
  const catalog: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(catalogRaw));
  const poseCatalog: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(posesRaw));
  if (!catalog || typeof catalog !== "object" || Array.isArray(catalog) ||
    (catalog as { format?: unknown }).format !== "kcl.yasuragi.catalog.v1" || !Array.isArray((catalog as { practices?: unknown }).practices) ||
    !poseCatalog || typeof poseCatalog !== "object" || Array.isArray(poseCatalog) ||
    (poseCatalog as { format?: unknown }).format !== "kcl.yasuragi.pose-catalog.v1" ||
    typeof (poseCatalog as { sourceSha?: unknown }).sourceSha !== "string" ||
    !SHA.test((poseCatalog as { sourceSha: string }).sourceSha) || !Array.isArray((poseCatalog as { poses?: unknown }).poses))
    throw new Error("Invalid published Yasuragi catalogue");
  const poseReleaseId = (poseCatalog as { sourceSha: string }).sourceSha;
  const records = new Map<string, Detailed>();
  const poses = (poseCatalog as { poses: unknown[] }).poses.map(value => ({ native: value, checked: PoseSchema.parse(value) }));
  if (poses.length > 2000) throw new Error("Published pose inventory too large");
  for (const { native, checked: pose } of poses) {
    const relatedAssets: HybridAsset[] = [];
    for (const slot of [pose.mannequin_front, pose.mannequin_angled])
      if (slot?.asset_ref?.startsWith("/content/yasuragi/")) relatedAssets.push(await media(slot.asset_ref));
    const payload = projection(native), row: Detailed = { identity: identity("asana", pose.id),
      releaseId: poseReleaseId, payloadSha256: hybridSha(payload), payloadByteLength: payload.length,
      payload, assets: relatedAssets.sort((a, b) => a.assetId < b.assetId ? -1 : 1), dependencies: [],
      sourcePath: "data/content/yasuragi/poses.json" };
    const key = hybridIdentityKey(row.identity);
    if (records.has(key)) throw new Error("Duplicate published pose identity");
    records.set(key, row);
  }
  const entries = (catalog as { practices: unknown[] }).practices;
  if (entries.length > 256) throw new Error("Published practice inventory too large");
  for (const entry of entries) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("Invalid published practice row");
    const summary = entry as Record<string, unknown>;
    if (typeof summary.practiceId !== "string" || !ID.test(summary.practiceId) ||
      typeof summary.releaseId !== "string" || !SHA.test(summary.releaseId)) throw new Error("Invalid published release identity");
    const path = `data/content/yasuragi/v2/${summary.practiceId}.json`;
    const wrapperRaw = await source(path);
    const wrapper: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(wrapperRaw));
    if (!wrapper || typeof wrapper !== "object" || Array.isArray(wrapper)) throw new Error("Invalid published v2 wrapper");
    const item = wrapper as Record<string, unknown>;
    if (item.format !== "kcl.yasuragi.public-v2.v2" || item.practiceId !== summary.practiceId ||
      !item.equipment || typeof item.equipment !== "object" || Array.isArray(item.equipment) ||
      !item.poses || typeof item.poses !== "object" || Array.isArray(item.poses)) throw new Error("Invalid published v2 wrapper");
    const native = inspectPracticeV2(item.script, { poses: item.poses as Record<string, { imageUrl?: string }> });
    if (!native.report.ok || !native.script || native.script.practiceId !== summary.practiceId ||
      native.script.title !== summary.title || native.script.version !== summary.version)
      throw new Error("Published native practice mismatch");
    const nativeDeps = transferDependencies(native.script);
    const deps: HybridDependency[] = [];
    for (const poseId of [...new Set([...nativeDeps.requiredPoseIds, ...nativeDeps.optionalPoseIds])]) {
      const target = identity("asana", poseId);
      if (!records.has(hybridIdentityKey(target))) {
        if (nativeDeps.requiredPoseIds.includes(poseId)) throw new Error("Published required pose missing");
        continue;
      }
      deps.push(ref(target, poseReleaseId));
    }
    const equipment = item.equipment as Record<string, unknown>;
    for (const key of nativeDeps.equipmentKeys) {
      const value = equipment[key];
      if (!value || typeof value !== "object" || Array.isArray(value) || (value as { key?: unknown }).key !== key)
        throw new Error("Published equipment dependency missing");
      const imageUrl = (value as { imageUrl?: unknown }).imageUrl;
      const rowAssets = imageUrl === null ? [] : typeof imageUrl === "string" ? [await media(imageUrl)] :
        (() => { throw new Error("Invalid published equipment media"); })();
      const payload = projection(value), target = identity("equipment", key);
      const row: Detailed = { identity: target, releaseId: hybridSha(wrapperRaw), payloadSha256: hybridSha(payload),
        payloadByteLength: payload.length, payload, assets: rowAssets, dependencies: [], sourcePath: path };
      const previous = records.get(hybridIdentityKey(target));
      if (previous && (previous.payloadSha256 !== row.payloadSha256 || previous.releaseId !== row.releaseId))
        throw new Error("Published equipment has ambiguous release identity");
      records.set(hybridIdentityKey(target), row);
      deps.push(ref(target, row.releaseId));
    }
    const coverId = native.script.catalogue.coverAssetId;
    const parsedCover = coverId ? parseCoverAssetId(coverId) : null;
    if (coverId && !parsedCover) throw new Error("Invalid published cover ID");
    const coverAssets = coverId ? [await media(String(item.coverUrl))] : [];
    if (coverId && (!coverAssets[0] || coverAssets[0].sha256 !== parsedCover!.hash ||
      item.coverUrl !== summary.coverUrl)) throw new Error("Published cover mismatch");
    if (coverId) {
      const target = identity("cover", coverId);
      const coverPayload = projection({ coverAssetId: coverId, coverUrl: item.coverUrl });
      const coverRow: Detailed = { identity: target, releaseId: hybridSha(wrapperRaw), payloadSha256: hybridSha(coverPayload),
        payloadByteLength: coverPayload.length, payload: coverPayload, assets: coverAssets, dependencies: [], sourcePath: path };
      if (records.has(hybridIdentityKey(target))) throw new Error("Duplicate published cover identity");
      records.set(hybridIdentityKey(target), coverRow);
      deps.push(ref(target, coverRow.releaseId));
    }
    const payload = projection(native.script), practiceRow: Detailed = { identity: identity("practice-v2", summary.practiceId),
      releaseId: summary.releaseId, payloadSha256: hybridSha(payload), payloadByteLength: payload.length,
      payload, assets: [], dependencies: deps.sort((a, b) => hybridIdentityKey(a.target) < hybridIdentityKey(b.target) ? -1 : 1),
      sourcePath: path };
    const practiceKey = hybridIdentityKey(practiceRow.identity);
    if (records.has(practiceKey)) throw new Error("Duplicate published practice identity");
    records.set(practiceKey, practiceRow);
  }
  for (const [path, expected] of Object.entries(sourceHashes))
    if (hybridSha(await safeRead(repo, path)) !== expected) throw new Error("Published snapshot changed during read");
  const sourceEntries = Object.entries(sourceHashes).sort(([a], [b]) => a < b ? -1 : 1);
  const ordered = [...records.values()].sort((a, b) => hybridIdentityKey(a.identity) < hybridIdentityKey(b.identity) ? -1 : 1);
  const snapshotSha256 = hybridSha(JSON.stringify({ sourceEntries, records: ordered.map(({ identity, releaseId, payloadSha256,
    payloadByteLength, assets, dependencies }) => ({ identity, releaseId, payloadSha256, payloadByteLength, assets, dependencies })) }));
  for (const row of ordered) row.snapshotSha256 = snapshotSha256;
  return { snapshotSha256, sourceHashes, records: ordered, assetHashes: assets };
}

/** Re-reads the exact published tree before accepting an authoring dependency. */
export function kclPublishedYasuragiVerifier(snapshot: KclPublishedYasuragiSnapshot, repo = process.cwd()) {
  return async (dependency: HybridDependency) => {
    if (dependency.source !== "published" || dependency.target.module !== "yasuragi") return false;
    const current = await readKclPublishedYasuragiSnapshot(repo);
    if (current.snapshotSha256 !== snapshot.snapshotSha256) return false;
    const row = current.records.find(item => hybridIdentityKey(item.identity) === hybridIdentityKey(dependency.target));
    return Boolean(row && row.releaseId === dependency.releaseId && row.payloadSha256 ===
      snapshot.records.find(item => hybridIdentityKey(item.identity) === hybridIdentityKey(dependency.target))?.payloadSha256);
  };
}
