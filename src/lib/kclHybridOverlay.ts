import { HYBRID_MAX_ASSET_BYTES, HYBRID_MAX_DEPENDENCY_NODES, HYBRID_MAX_GRAPH_DEPTH, HYBRID_MAX_GRAPH_NODES, HYBRID_MAX_PAYLOAD_BYTES, hybridIdentityKey, hybridSha,
  parseHybridRevision, type HybridAsset, type HybridIdentity, type HybridRevision } from "./kclHybridRevision";
import type { HybridWorkspace } from "./kclHybridWorkspace";

export type PublishedHybridRecord = { identity: HybridIdentity; releaseId: string; payloadSha256: string;
  payloadByteLength: number; assets: HybridAsset[]; snapshotSha256?: string };
export type HybridOverlayRow = { identity: HybridIdentity; source: "published" | "authoring" | "deleted";
  releaseId: string | null; revisionId: string | null };
export type HybridTransferNode = { revision: HybridRevision; payload: Uint8Array | null; assets: { meta: HybridAsset; bytes: Uint8Array }[];
  targetHasRevision: boolean; targetHeadRevisionId: string | null };
export const HYBRID_MAX_CLOSURE_BYTES = 64 * 1024 * 1024;
export const HYBRID_MAX_CLOSURE_NODES = HYBRID_MAX_DEPENDENCY_NODES;

function publishedIndex(records: readonly PublishedHybridRecord[]) {
  if (records.length > HYBRID_MAX_GRAPH_NODES) throw new Error("Published hybrid inventory too large");
  const index = new Map<string, PublishedHybridRecord>();
  const assetSizes = new Map<string, number>();
  for (const row of records) {
    const key = hybridIdentityKey(row.identity);
    if (index.has(key) || typeof row.releaseId !== "string" || row.releaseId.length < 1 || row.releaseId.length > 160 ||
      !/^[a-f0-9]{64}$/.test(row.payloadSha256) || !Number.isSafeInteger(row.payloadByteLength) ||
      row.payloadByteLength < 1 || row.payloadByteLength > HYBRID_MAX_PAYLOAD_BYTES ||
      !Array.isArray(row.assets) || row.assets.length > 256 || row.assets.some(asset =>
        !asset || typeof asset.assetId !== "string" || asset.assetId.length < 1 || asset.assetId.length > 160 ||
        !/^[a-f0-9]{64}$/.test(asset.sha256) || !Number.isSafeInteger(asset.byteLength) ||
        asset.byteLength < 1 || asset.byteLength > HYBRID_MAX_ASSET_BYTES) ||
      new Set(row.assets.map(asset => asset.assetId)).size !== row.assets.length)
      throw new Error("Invalid published hybrid inventory");
    for (const asset of row.assets) {
      const previous = assetSizes.get(asset.sha256);
      if (previous !== undefined && previous !== asset.byteLength) throw new Error("Published asset metadata collision");
      assetSizes.set(asset.sha256, asset.byteLength);
    }
    index.set(key, row);
  }
  return index;
}

/** Read-only projection. Callers must supply the published catalogue explicitly. */
export function buildHybridOverlay(published: readonly PublishedHybridRecord[], authoring: readonly HybridRevision[]): HybridOverlayRow[] {
  const rows = new Map<string, HybridOverlayRow>();
  const releases = publishedIndex(published);
  for (const row of releases.values()) rows.set(hybridIdentityKey(row.identity),
    { identity: row.identity, source: "published", releaseId: row.releaseId, revisionId: null });
  for (const revision of authoring) {
    parseHybridRevision(revision);
    const identity = { module: revision.module, contentType: revision.contentType, contentId: revision.contentId };
    const key = hybridIdentityKey(identity);
    if (rows.get(key)?.source === "authoring" || rows.get(key)?.source === "deleted")
      throw new Error("Duplicate authoring overlay head");
    rows.set(key, { identity, source: revision.operation === "delete" ? "deleted" : "authoring",
      releaseId: releases.get(key)?.releaseId ?? null, revisionId: revision.revisionId });
  }
  return [...rows.values()].sort((a, b) => hybridIdentityKey(a.identity).localeCompare(hybridIdentityKey(b.identity), "en"));
}

/** Exact, bounded, transitive closure. The returned order puts dependencies before parents. */
export async function planHybridClosure(roots: readonly HybridRevision[], source: HybridWorkspace, target: HybridWorkspace,
  published: readonly PublishedHybridRecord[], validateNative: (revision: HybridRevision, payload: Uint8Array) => void | Promise<void>): Promise<HybridTransferNode[]> {
  if (roots.length < 1 || roots.length > 64) throw new Error("Invalid hybrid root count");
  const releases = publishedIndex(published);
  const active = new Set<string>(), done = new Set<string>(), result: HybridTransferNode[] = [];
  const plannedAssets = new Map<string, number>();
  let totalBytes = 0;
  async function visit(input: HybridRevision, depth: number): Promise<void> {
    if (depth > HYBRID_MAX_GRAPH_DEPTH || done.size + active.size >= HYBRID_MAX_CLOSURE_NODES)
      throw new Error("Hybrid dependency graph limit");
    const revision = parseHybridRevision(input);
    const key = `${hybridIdentityKey(revision)}:${revision.revisionId}`;
    if (active.has(key)) throw new Error("Hybrid dependency cycle");
    if (done.has(key)) return;
    active.add(key);
    for (const dependency of revision.dependencies) {
      const depKey = hybridIdentityKey(dependency.target);
      if (dependency.source === "published") {
        if (releases.get(depKey)?.releaseId !== dependency.releaseId) throw new Error("Hybrid published dependency missing");
      } else {
        const found = await source.readRevision(dependency.target, dependency.revisionId!) ??
          await target.readRevision(dependency.target, dependency.revisionId!);
        if (!found) throw new Error("Hybrid revision dependency missing");
        if (found.revisionId !== dependency.revisionId || hybridIdentityKey(found) !== depKey)
          throw new Error("Hybrid revision dependency identity mismatch");
        await visit(found, depth + 1);
      }
    }
    let payload: Uint8Array | null = null;
    if (revision.operation === "upsert") {
      const identity = { module: revision.module, contentType: revision.contentType, contentId: revision.contentId };
      const inSource = await source.readRevision(identity, revision.revisionId);
      payload = inSource ? await source.readPayload(revision) : await target.readPayload(revision);
      if (!payload || payload.length !== revision.payloadByteLength || hybridSha(payload) !== revision.payloadSha256)
        throw new Error("Hybrid payload missing or corrupt");
      await validateNative(revision, payload);
    }
    const missingAssets: { meta: HybridAsset; bytes: Uint8Array }[] = [];
    for (const meta of revision.assets) {
      const previousSize = plannedAssets.get(meta.sha256);
      if (previousSize !== undefined && previousSize !== meta.byteLength) throw new Error("Hybrid asset hash metadata collision");
      const inTarget = await target.readAsset(meta.sha256);
      if (inTarget) {
        if (inTarget.length !== meta.byteLength || hybridSha(inTarget) !== meta.sha256)
          throw new Error("Hybrid target asset integrity mismatch");
        plannedAssets.set(meta.sha256, meta.byteLength);
        continue;
      }
      if (previousSize !== undefined) continue;
      const bytes = await source.readAsset(meta.sha256);
      if (!bytes || bytes.length !== meta.byteLength || hybridSha(bytes) !== meta.sha256)
        throw new Error("Hybrid asset missing or corrupt");
      missingAssets.push({ meta, bytes });
      plannedAssets.set(meta.sha256, meta.byteLength);
    }
    totalBytes += (payload?.length ?? 0) + missingAssets.reduce((sum, item) => sum + item.bytes.length, 0) +
      Buffer.byteLength(JSON.stringify(revision), "utf8");
    if (totalBytes > HYBRID_MAX_CLOSURE_BYTES) throw new Error("Hybrid dependency byte limit");
    const identity = { module: revision.module, contentType: revision.contentType, contentId: revision.contentId };
    const targetRevision = await target.readRevision(identity, revision.revisionId);
    const targetHead = await target.readHead(identity);
    result.push({ revision, payload, assets: missingAssets, targetHasRevision: Boolean(targetRevision),
      targetHeadRevisionId: targetHead?.revisionId ?? null });
    active.delete(key); done.add(key);
  }
  for (const root of roots) await visit(root, 0);
  return result;
}
