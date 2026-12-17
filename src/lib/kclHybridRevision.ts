import { createHash } from "node:crypto";

const SHA = /^[a-f0-9]{64}$/;
const MODULES = ["yasuragi", "shiori", "kaori"] as const;
const TYPES = ["practice-v2", "asana", "pose-family", "equipment", "image", "cover", "book", "tea", "profile"] as const;
const ALLOWED: Record<typeof MODULES[number], readonly typeof TYPES[number][]> = {
  yasuragi: ["practice-v2", "asana", "pose-family", "equipment", "image", "cover"],
  shiori: ["book", "cover", "image"], kaori: ["tea", "profile", "image"],
};
export const HYBRID_MAX_PAYLOAD_BYTES = 20 * 1024 * 1024;
export const HYBRID_MAX_ASSET_BYTES = 20 * 1024 * 1024;
export const HYBRID_MAX_GRAPH_NODES = 2048;
export const HYBRID_MAX_GRAPH_DEPTH = 128;
export const HYBRID_MAX_DEPENDENCY_NODES = 256;
const sha = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
const exact = (value: Record<string, unknown>, keys: readonly string[]) => Object.keys(value).sort().join("|") === [...keys].sort().join("|");
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const uniqueSorted = (items: readonly string[]) => items.every((item, index) => index === 0 || items[index - 1] < item);
const boundedId = (value: unknown) => typeof value === "string" && value.length > 0 && value === value.normalize("NFC") &&
  Buffer.byteLength(value, "utf8") <= 160 && !/[\x00-\x1f\x7f/\\]/u.test(value) && value.trim() === value;

export type HybridIdentity = { module: typeof MODULES[number]; contentType: typeof TYPES[number]; contentId: string };
export type HybridDependency = { target: HybridIdentity; source: "revision" | "published"; revisionId: string | null; releaseId: string | null };
export type HybridAsset = { assetId: string; sha256: string; byteLength: number };
export type HybridRevisionBody = HybridIdentity & {
  schema: "kcl.hybrid-revision.v1"; parentRevisionIds: string[]; baseReleaseId: string | null;
  operation: "upsert" | "delete"; payloadSchema: string | null; payloadSha256: string | null;
  payloadByteLength: number; dependencies: HybridDependency[]; assets: HybridAsset[]; createdAt: string;
};
export type HybridRevision = HybridRevisionBody & { revisionId: string };

export function validateHybridIdentity(value: unknown): asserts value is HybridIdentity {
  if (!record(value) || !exact(value, ["module", "contentType", "contentId"]) ||
    !MODULES.includes(value.module as HybridIdentity["module"]) || !TYPES.includes(value.contentType as HybridIdentity["contentType"]) ||
    !ALLOWED[value.module as HybridIdentity["module"]]?.includes(value.contentType as HybridIdentity["contentType"]) ||
    !boundedId(value.contentId)) throw new Error("Invalid hybrid identity");
}
export function hybridIdentityKey(identity: HybridIdentity): string {
  const stable = { module: identity.module, contentType: identity.contentType, contentId: identity.contentId };
  validateHybridIdentity(stable);
  return JSON.stringify([stable.module, stable.contentType, stable.contentId]);
}
export function hybridSha(bytes: Uint8Array | string): string { return sha(bytes); }

/** Fixed field order is the v1 serialization contract; UTF-8 bytes are hashed verbatim. */
export function canonicalRevisionBody(value: HybridRevisionBody): string {
  return JSON.stringify({ schema: value.schema, module: value.module, contentType: value.contentType,
    contentId: value.contentId, parentRevisionIds: value.parentRevisionIds, baseReleaseId: value.baseReleaseId,
    operation: value.operation, payloadSchema: value.payloadSchema, payloadSha256: value.payloadSha256,
    payloadByteLength: value.payloadByteLength, dependencies: value.dependencies.map(dep => ({
      target: { module: dep.target.module, contentType: dep.target.contentType, contentId: dep.target.contentId },
      source: dep.source, revisionId: dep.revisionId, releaseId: dep.releaseId,
    })), assets: value.assets.map(asset => ({ assetId: asset.assetId, sha256: asset.sha256, byteLength: asset.byteLength })),
    createdAt: value.createdAt });
}

function validBody(value: unknown): asserts value is HybridRevisionBody {
  if (!record(value) || !exact(value, ["schema", "module", "contentType", "contentId", "parentRevisionIds",
    "baseReleaseId", "operation", "payloadSchema", "payloadSha256", "payloadByteLength", "dependencies", "assets", "createdAt"])) throw new Error("Invalid hybrid revision fields");
  validateHybridIdentity({ module: value.module, contentType: value.contentType, contentId: value.contentId });
  if (value.schema !== "kcl.hybrid-revision.v1" ||
    !Array.isArray(value.parentRevisionIds) || value.parentRevisionIds.length > 2 ||
    !value.parentRevisionIds.every((id: unknown) => typeof id === "string" && SHA.test(id)) || !uniqueSorted(value.parentRevisionIds) ||
    !(value.baseReleaseId === null || boundedId(value.baseReleaseId)) ||
    !["upsert", "delete"].includes(value.operation as string) ||
    !(value.payloadSchema === null || boundedId(value.payloadSchema)) ||
    !(value.payloadSha256 === null || typeof value.payloadSha256 === "string" && SHA.test(value.payloadSha256)) ||
    typeof value.payloadByteLength !== "number" || !Number.isSafeInteger(value.payloadByteLength) || value.payloadByteLength < 0 || value.payloadByteLength > HYBRID_MAX_PAYLOAD_BYTES ||
    typeof value.createdAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value.createdAt) ||
    !Number.isFinite(Date.parse(value.createdAt)) || new Date(value.createdAt).toISOString() !== value.createdAt) throw new Error("Invalid hybrid revision value");
  if (!Array.isArray(value.dependencies) || value.dependencies.length > 256 || !value.dependencies.every((dep: unknown) => {
    if (!record(dep) || !exact(dep, ["target", "source", "revisionId", "releaseId"])) return false;
    try { validateHybridIdentity(dep.target); } catch { return false; }
    return dep.source === "revision" ? typeof dep.revisionId === "string" && SHA.test(dep.revisionId) && dep.releaseId === null :
      dep.source === "published" && dep.revisionId === null && boundedId(dep.releaseId);
  })) throw new Error("Invalid hybrid dependencies");
  const dependencies = value.dependencies as HybridDependency[];
  const depKeys = dependencies.map(dep => hybridIdentityKey(dep.target));
  if (!uniqueSorted(depKeys) || depKeys.includes(hybridIdentityKey({ module: value.module as HybridIdentity["module"],
    contentType: value.contentType as HybridIdentity["contentType"], contentId: value.contentId as string })))
    throw new Error("Duplicate or self hybrid dependency");
  if (!Array.isArray(value.assets) || value.assets.length > 256 || !value.assets.every((asset: unknown) => record(asset) &&
      exact(asset, ["assetId", "sha256", "byteLength"]) && boundedId(asset.assetId) &&
      typeof asset.sha256 === "string" && SHA.test(asset.sha256) && typeof asset.byteLength === "number" &&
      Number.isSafeInteger(asset.byteLength) && asset.byteLength > 0 && asset.byteLength <= HYBRID_MAX_ASSET_BYTES))
    throw new Error("Invalid hybrid assets");
  const assets = value.assets as HybridAsset[];
  if (!uniqueSorted(assets.map(asset => asset.assetId)) || assets.reduce((sum, asset) => sum + asset.byteLength, 0) > 60 * 1024 * 1024)
    throw new Error("Duplicate or oversized hybrid assets");
  if (value.operation === "delete" ? value.payloadSchema !== null || value.payloadSha256 !== null || value.payloadByteLength !== 0 || assets.length !== 0 || dependencies.length !== 0 :
    value.payloadSchema === null || value.payloadSha256 === null || value.payloadByteLength < 1) throw new Error("Invalid hybrid operation payload");
}

export function parseHybridRevision(value: unknown, payload?: Uint8Array): HybridRevision {
  if (!record(value) || !exact(value, ["schema", "module", "contentType", "contentId", "parentRevisionIds", "baseReleaseId",
    "operation", "payloadSchema", "payloadSha256", "payloadByteLength", "dependencies", "assets", "createdAt", "revisionId"]))
    throw new Error("Invalid hybrid revision");
  const { revisionId, ...body } = value;
  validBody(body);
  if (typeof revisionId !== "string" || !SHA.test(revisionId) || sha(canonicalRevisionBody(body)) !== revisionId) throw new Error("Hybrid revision hash mismatch");
  if (payload && (payload.length !== body.payloadByteLength || sha(payload) !== body.payloadSha256)) throw new Error("Hybrid payload hash mismatch");
  if (body.operation === "delete" && payload?.length) throw new Error("Delete revision cannot carry payload");
  return value as HybridRevision;
}

export function createHybridRevision(body: HybridRevisionBody, payload?: Uint8Array): HybridRevision {
  validBody(body);
  if (body.operation === "upsert" && !payload) throw new Error("Hybrid payload bytes required");
  return parseHybridRevision({ ...body, revisionId: sha(canonicalRevisionBody(body)) }, payload);
}
export function canonicalRevisionRecord(revision: HybridRevision): string {
  parseHybridRevision(revision);
  return JSON.stringify({ ...JSON.parse(canonicalRevisionBody(revision)), revisionId: revision.revisionId });
}

export type HybridComparison = "same" | "local-descendant" | "online-descendant" | "diverged" |
  "unknown-base" | "missing-history" | "cycle" | "deletion-conflict" | "identity-conflict" | "depth-limit";

/** A missing parent is never inferred from an old transfer receipt or timestamp. */
export function compareHybridHeads(localId: string, onlineId: string, revisions: readonly HybridRevision[]): HybridComparison {
  if (revisions.length > HYBRID_MAX_GRAPH_NODES) throw new Error("Hybrid graph too large");
  const nodes = new Map<string, HybridRevision>();
  for (const raw of revisions) {
    const node = parseHybridRevision(raw);
    const previous = nodes.get(node.revisionId);
    if (previous && canonicalRevisionBody(previous) !== canonicalRevisionBody(node)) throw new Error("Hybrid revision ID collision");
    nodes.set(node.revisionId, node);
  }
  if (!SHA.test(localId) || !SHA.test(onlineId) || !nodes.has(localId) || !nodes.has(onlineId)) return "missing-history";
  const local = nodes.get(localId)!; const online = nodes.get(onlineId)!;
  const identity = hybridIdentityKey(local);
  if (hybridIdentityKey(online) !== identity) return "identity-conflict";
  const ancestry = (start: string) => {
    const seen = new Set<string>(); const active = new Set<string>();
    const stack: { id: string; depth: number; done: boolean }[] = [{ id: start, depth: 0, done: false }];
    let problem: HybridComparison | null = null;
    while (stack.length) {
      const step = stack.pop()!;
      if (step.done) { active.delete(step.id); seen.add(step.id); continue; }
      if (active.has(step.id)) { problem = "cycle"; break; }
      if (seen.has(step.id)) continue;
      if (step.depth > HYBRID_MAX_GRAPH_DEPTH) { problem = "depth-limit"; break; }
      const node = nodes.get(step.id);
      if (!node) { problem = "missing-history"; break; }
      if (hybridIdentityKey(node) !== identity) { problem = "identity-conflict"; break; }
      active.add(step.id); stack.push({ ...step, done: true });
      for (let i = node.parentRevisionIds.length - 1; i >= 0; i--) stack.push({ id: node.parentRevisionIds[i], depth: step.depth + 1, done: false });
    }
    return { seen, problem };
  };
  const localResult = ancestry(localId), onlineResult = ancestry(onlineId);
  if (localResult.problem || onlineResult.problem) return localResult.problem ?? onlineResult.problem!;
  const localAncestors = localResult.seen, onlineAncestors = onlineResult.seen;
  if (localId === onlineId) return "same";
  if (localAncestors.has(onlineId)) return "local-descendant";
  if (onlineAncestors.has(localId)) return "online-descendant";
  if (![...localAncestors].some(id => onlineAncestors.has(id))) return "unknown-base";
  if (local.operation !== online.operation) return "deletion-conflict";
  return "diverged";
}
