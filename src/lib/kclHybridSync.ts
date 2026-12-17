import { HYBRID_MAX_GRAPH_DEPTH, HYBRID_MAX_GRAPH_NODES, compareHybridHeads, hybridIdentityKey, hybridSha,
  type HybridIdentity, type HybridRevision } from "./kclHybridRevision";
import { planHybridClosure, type HybridTransferNode, type PublishedHybridRecord } from "./kclHybridOverlay";
import type { HybridHead, HybridWorkspace } from "./kclHybridWorkspace";

export type HybridSyncDirection = "local-to-online" | "online-to-local";
export type HybridSyncStatus = "source-only" | "same" | "source-descendant" | "target-descendant" |
  "conflict" | "unknown-base" | "missing-history" | "target-only";
export type HybridSyncRow = { identity: HybridIdentity; status: HybridSyncStatus; sourceHead: HybridHead | null;
  targetHead: HybridHead | null; closureRevisionIds: string[]; assetSha256: string[]; bytesToCopy: number };
export type HybridSyncPreview = { schema: "kcl.hybrid-sync-preview.v1"; direction: HybridSyncDirection;
  publishedSha256: string; rows: HybridSyncRow[]; previewSha256: string };
export type HybridSyncOutcome = { identity: HybridIdentity; state: "skipped" | "committed" | "blocked" | "partial";
  reason: string | null; receiptId: string | null };
export type HybridSyncResult = { state: "complete" | "partial" | "blocked"; outcomes: HybridSyncOutcome[] };
type NativeValidator = (revision: HybridRevision, payload: Uint8Array) => void | Promise<void>;
type PublishedInput = readonly PublishedHybridRecord[] | (() => Promise<readonly PublishedHybridRecord[]>);
const resolvePublished = async (input: PublishedInput) => typeof input === "function" ? await input() : input;

const identityOf = (revision: HybridRevision): HybridIdentity => ({ module: revision.module, contentType: revision.contentType, contentId: revision.contentId });
const equalHead = (a: HybridHead | null, b: HybridHead | null) => a?.revisionId === b?.revisionId && a?.storageSha256 === b?.storageSha256;
const transferStatus = (status: HybridSyncStatus) => status === "source-only" || status === "source-descendant";
const sortedUnique = (identities: readonly HybridIdentity[]) => {
  if (identities.length < 1 || identities.length > 64) throw new Error("Invalid hybrid selection count");
  const keys = identities.map(hybridIdentityKey);
  if (new Set(keys).size !== keys.length) throw new Error("Duplicate hybrid selection");
  return [...identities].sort((a, b) => hybridIdentityKey(a).localeCompare(hybridIdentityKey(b), "en"));
};

async function history(identity: HybridIdentity, ids: readonly string[], a: HybridWorkspace, b: HybridWorkspace) {
  const found = new Map<string, HybridRevision>(), queue = ids.map(id => ({ id, depth: 0 }));
  while (queue.length) {
    const { id, depth } = queue.shift()!;
    if (found.has(id)) continue;
    if (found.size > HYBRID_MAX_GRAPH_NODES || depth > HYBRID_MAX_GRAPH_DEPTH) throw new Error("Hybrid history limit");
    const revision = await a.readRevision(identity, id) ?? await b.readRevision(identity, id);
    if (!revision) return null;
    found.set(id, revision);
    queue.push(...revision.parentRevisionIds.map(parent => ({ id: parent, depth: depth + 1 })));
  }
  return [...found.values()];
}

/** Read-only preview bound to exact source and target head storage generations. */
export async function previewHybridSync(direction: HybridSyncDirection, selected: readonly HybridIdentity[],
  source: HybridWorkspace, target: HybridWorkspace, publishedInput: PublishedInput, validateNative: NativeValidator): Promise<HybridSyncPreview> {
  if (direction !== "local-to-online" && direction !== "online-to-local") throw new Error("Invalid hybrid direction");
  const published = await resolvePublished(publishedInput);
  const rows: HybridSyncRow[] = [];
  const countedAssets = new Map<string, number>();
  for (const identity of sortedUnique(selected)) {
    const sourceHead = await source.readHead(identity), targetHead = await target.readHead(identity);
    let status: HybridSyncStatus;
    if (!sourceHead) status = targetHead ? "target-only" : "missing-history";
    else if (!targetHead) status = "source-only";
    else if (sourceHead.revisionId === targetHead.revisionId) status = "same";
    else {
      const graph = await history(identity, [sourceHead.revisionId, targetHead.revisionId], source, target);
      const relation = graph ? compareHybridHeads(sourceHead.revisionId, targetHead.revisionId, graph) : "missing-history";
      status = relation === "local-descendant" ? "source-descendant" : relation === "online-descendant" ? "target-descendant" :
        relation === "missing-history" ? "missing-history" : relation === "unknown-base" ? "unknown-base" : "conflict";
    }
    let closureRevisionIds: string[] = [], assetSha256: string[] = [], bytesToCopy = 0;
    if (status === "same") {
      const exact = await target.readRevision(identity, targetHead!.revisionId);
      if (!exact || exact.operation === "upsert" && !await target.readPayload(exact))
        throw new Error("Hybrid same head readback incomplete");
      for (const asset of exact.assets) {
        const bytes = await target.readAsset(asset.sha256);
        if (!bytes || bytes.length !== asset.byteLength) throw new Error("Hybrid same head asset incomplete");
      }
    }
    if (transferStatus(status)) {
      const revision = await source.readRevision(identity, sourceHead!.revisionId);
      if (!revision) throw new Error("Hybrid source head revision missing");
      const closure = await planHybridClosure([revision], source, target, published, validateNative);
      for (const node of closure) {
        const key = hybridIdentityKey(node.revision);
        const isRoot = key === hybridIdentityKey(identity);
        if (!isRoot && node.targetHeadRevisionId !== null && node.targetHeadRevisionId !== node.revision.revisionId)
          throw new Error("Hybrid dependency head conflict");
        closureRevisionIds.push(node.revision.revisionId);
        if (!node.targetHasRevision) bytesToCopy += Buffer.byteLength(JSON.stringify(node.revision), "utf8");
        if (node.payload && !(await target.readPayload(node.revision))) bytesToCopy += node.payload.length;
        for (const asset of node.assets) {
          const previousSize = countedAssets.get(asset.meta.sha256);
          if (previousSize !== undefined && previousSize !== asset.meta.byteLength)
            throw new Error("Hybrid preview asset metadata collision");
          if (previousSize === undefined) {
            countedAssets.set(asset.meta.sha256, asset.meta.byteLength);
            assetSha256.push(asset.meta.sha256);
            bytesToCopy += asset.bytes.length;
          }
        }
      }
    }
    rows.push({ identity, status, sourceHead, targetHead, closureRevisionIds,
      assetSha256: [...new Set(assetSha256)].sort(), bytesToCopy });
  }
  const publishedSha256 = hybridSha(JSON.stringify([...published].sort((a, b) =>
    hybridIdentityKey(a.identity).localeCompare(hybridIdentityKey(b.identity), "en")).map(row => ({
      identity: { module: row.identity.module, contentType: row.identity.contentType, contentId: row.identity.contentId },
      releaseId: row.releaseId, payloadSha256: row.payloadSha256, payloadByteLength: row.payloadByteLength,
      snapshotSha256: row.snapshotSha256 ?? null,
      assets: row.assets.map(asset => ({ assetId: asset.assetId, sha256: asset.sha256, byteLength: asset.byteLength })),
    }))));
  const body = { schema: "kcl.hybrid-sync-preview.v1" as const, direction, publishedSha256, rows };
  return { ...body, previewSha256: hybridSha(JSON.stringify(body)) };
}

function receiptBytes(preview: HybridSyncPreview, row: HybridSyncRow, head: HybridHead) {
  return Buffer.from(JSON.stringify({ schema: "kcl.hybrid-sync-receipt.v1", previewSha256: preview.previewSha256,
    direction: preview.direction, identity: row.identity, sourceRevisionId: row.sourceHead!.revisionId,
    targetHead: head, closureRevisionIds: row.closureRevisionIds }), "utf8");
}
async function verifyTarget(row: HybridSyncRow, target: HybridWorkspace): Promise<HybridHead> {
  const head = await target.readHead(row.identity);
  if (!head || head.revisionId !== row.sourceHead?.revisionId) throw new Error("Hybrid target head readback uncertain");
  const revision = await target.readRevision(row.identity, head.revisionId);
  if (!revision) throw new Error("Hybrid target revision readback uncertain");
  if (revision.operation === "upsert" && !await target.readPayload(revision)) throw new Error("Hybrid target payload readback uncertain");
  for (const asset of revision.assets) {
    const bytes = await target.readAsset(asset.sha256);
    if (!bytes || bytes.length !== asset.byteLength) throw new Error("Hybrid target asset readback uncertain");
  }
  return head;
}
async function writeReceipt(preview: HybridSyncPreview, row: HybridSyncRow, target: HybridWorkspace, head: HybridHead) {
  const bytes = receiptBytes(preview, row, head), id = hybridSha(bytes);
  await target.createReceipt(id, bytes);
  const after = await target.readReceipt(id);
  if (!after || hybridSha(after) !== id) throw new Error("Hybrid receipt readback uncertain");
  if (!equalHead(await target.readHead(row.identity), head)) throw new Error("Hybrid target changed after receipt");
  return id;
}

/** Each object is separately durable. Failures report the exact partial boundary. */
export async function commitHybridSync(preview: HybridSyncPreview, confirmed: boolean, source: HybridWorkspace,
  target: HybridWorkspace, publishedInput: PublishedInput, validateNative: NativeValidator): Promise<HybridSyncResult> {
  if (!confirmed) throw new Error("Hybrid sync confirmation required");
  const published = await resolvePublished(publishedInput);
  const current = await previewHybridSync(preview.direction, preview.rows.map(row => row.identity), source, target, published, validateNative);
  if (current.previewSha256 !== preview.previewSha256 || JSON.stringify(current) !== JSON.stringify(preview))
    throw new Error("Hybrid sync preview stale");
  const outcomes: HybridSyncOutcome[] = [];
  for (const row of current.rows) {
    if (!transferStatus(row.status)) {
      outcomes.push({ identity: row.identity, state: row.status === "same" ? "skipped" : "blocked", reason: row.status, receiptId: null });
      continue;
    }
    try {
      const root = await source.readRevision(row.identity, row.sourceHead!.revisionId);
      if (!root || !equalHead(await source.readHead(row.identity), row.sourceHead)) throw new Error("Hybrid source changed");
      const closure = await planHybridClosure([root], source, target, published, validateNative);
      if (JSON.stringify(closure.map(node => node.revision.revisionId)) !== JSON.stringify(row.closureRevisionIds))
        throw new Error("Hybrid dependency closure changed");
      for (const node of closure) {
        const identity = identityOf(node.revision);
        for (const asset of node.assets) await target.createAsset(asset.meta.sha256, asset.bytes);
        if (node.payload) await target.createPayload(node.revision, node.payload);
        await target.createRevision(node.revision);
        const verified = await target.readRevision(identity, node.revision.revisionId);
        if (!verified || (node.payload && !await target.readPayload(verified))) throw new Error("Hybrid revision readback uncertain");
        if (hybridIdentityKey(identity) !== hybridIdentityKey(row.identity) && node.targetHeadRevisionId === null)
          await target.updateHead(identity, null, node.revision.revisionId);
      }
      if (!equalHead(await source.readHead(row.identity), row.sourceHead)) throw new Error("Hybrid source changed");
      const currentHead = await target.readHead(row.identity);
      if (currentHead?.revisionId !== row.sourceHead!.revisionId)
        await target.updateHead(row.identity, row.targetHead, row.sourceHead!.revisionId);
      const head = await verifyTarget(row, target);
      const receiptId = await writeReceipt(current, row, target, head);
      outcomes.push({ identity: row.identity, state: "committed", reason: null, receiptId });
    } catch (error) {
      outcomes.push({ identity: row.identity, state: "partial", reason: error instanceof Error ? error.message : "Unknown hybrid error", receiptId: null });
      break;
    }
  }
  return { state: outcomes.some(row => row.state === "partial") || outcomes.some(row => row.state === "blocked" &&
    outcomes.some(other => other.state === "committed")) ? "partial" :
    outcomes.some(row => row.state === "blocked") ? "blocked" : "complete", outcomes };
}

/** Rebuilds the missing receipt only after exact target readback; never rewrites a head. */
export async function reconcileHybridSync(preview: HybridSyncPreview, source: HybridWorkspace, target: HybridWorkspace): Promise<HybridSyncResult> {
  const outcomes: HybridSyncOutcome[] = [];
  for (const row of preview.rows) {
    if (!transferStatus(row.status)) continue;
    try {
      if (!equalHead(await source.readHead(row.identity), row.sourceHead)) throw new Error("Hybrid source changed before reconciliation");
      // Resolve only the exact dependency graph, never the entire workspace inventory.
      const visited = new Set<string>(), active = new Set<string>(), ordered: string[] = [];
      async function visit(identity: HybridIdentity, id: string, depth: number): Promise<void> {
        const key = `${hybridIdentityKey(identity)}:${id}`;
        if (active.has(key)) throw new Error("Hybrid dependency cycle");
        if (visited.has(key)) return;
        if (depth > HYBRID_MAX_GRAPH_DEPTH || visited.size + active.size >= HYBRID_MAX_GRAPH_NODES)
          throw new Error("Hybrid reconciliation graph limit");
        active.add(key);
        const exactHead = await target.readHead(identity);
        if (exactHead?.revisionId !== id) throw new Error("Hybrid dependency head readback uncertain");
        const revision = await target.readRevision(identity, id);
        if (!revision || revision.revisionId !== id || hybridIdentityKey(revision) !== hybridIdentityKey(identity) ||
          (revision.operation === "upsert" && !await target.readPayload(revision)))
          throw new Error("Hybrid dependency readback uncertain");
        for (const dependency of revision.dependencies) {
          if (dependency.source === "revision") await visit(dependency.target, dependency.revisionId!, depth + 1);
        }
        for (const asset of revision.assets) {
          const bytes = await target.readAsset(asset.sha256);
          if (!bytes || bytes.length !== asset.byteLength) throw new Error("Hybrid dependency asset readback uncertain");
        }
        active.delete(key); visited.add(key); ordered.push(id);
      }
      await visit(row.identity, row.sourceHead!.revisionId, 0);
      if (JSON.stringify(ordered) !== JSON.stringify(row.closureRevisionIds))
        throw new Error("Hybrid reconciliation closure mismatch");
      const head = await verifyTarget(row, target);
      const receiptId = await writeReceipt(preview, row, target, head);
      outcomes.push({ identity: row.identity, state: "committed", reason: null, receiptId });
    } catch (error) {
      outcomes.push({ identity: row.identity, state: "partial", reason: error instanceof Error ? error.message : "Unknown hybrid error", receiptId: null });
    }
  }
  return { state: outcomes.some(row => row.state === "partial") ? "partial" : "complete", outcomes };
}
