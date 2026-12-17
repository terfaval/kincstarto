import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { fileWorkspace } from "./kclWorkspace";
import { assertHybridRevisionReady, type PublishedHybridVerifier } from "./kclHybridReady";
import { HYBRID_MAX_ASSET_BYTES, HYBRID_MAX_PAYLOAD_BYTES, canonicalRevisionRecord, hybridIdentityKey, hybridSha,
  parseHybridRevision, validateHybridIdentity, type HybridIdentity, type HybridRevision } from "./kclHybridRevision";

const SHA = /^[a-f0-9]{64}$/;
const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const identityDigest = (identity: HybridIdentity) => hybridSha(hybridIdentityKey(identity));
const revisionKey = (identity: HybridIdentity, revisionId: string) => {
  validateHybridIdentity(identity);
  if (!SHA.test(revisionId)) throw new Error("Invalid hybrid revision ID");
  return `hybrid/v1/revisions/${revisionId}.json`;
};
const headKey = (identity: HybridIdentity) => `hybrid/v1/heads/${identityDigest(identity)}.json`;
const payloadKey = (sha256: string) => {
  if (!SHA.test(sha256)) throw new Error("Invalid hybrid payload hash");
  return `hybrid/v1/payloads/${sha256}.bin`;
};
const assetKey = (sha256: string) => {
  if (!SHA.test(sha256)) throw new Error("Invalid hybrid asset hash");
  return `hybrid/v1/assets/${sha256}.bin`;
};
export type HybridHead = { revisionId: string; storageSha256: string; storageEtag?: string };
export type HybridInventoryEntry = { identity: HybridIdentity; head: HybridHead };

/** Storage contract: create is immutable; updateHead compares a storage revision. */
export interface HybridWorkspace {
  inventory(): Promise<HybridInventoryEntry[]>;
  readRevision(identity: HybridIdentity, revisionId: string): Promise<HybridRevision | null>;
  createRevision(revision: HybridRevision): Promise<void>;
  readPayload(revision: HybridRevision): Promise<Uint8Array | null>;
  createPayload(revision: HybridRevision, bytes: Uint8Array): Promise<void>;
  readHead(identity: HybridIdentity): Promise<HybridHead | null>;
  updateHead(identity: HybridIdentity, expected: HybridHead | null, revisionId: string): Promise<HybridHead>;
  readAsset(sha256: string): Promise<Uint8Array | null>;
  createAsset(sha256: string, bytes: Uint8Array): Promise<void>;
  readReceipt(receiptId: string): Promise<Uint8Array | null>;
  createReceipt(receiptId: string, bytes: Uint8Array): Promise<void>;
}

/** Uses the existing external workspace, per-object locks, backup CAS and readback. */
export function localHybridWorkspace(root: string, repo = process.cwd(),
  verifyPublished: PublishedHybridVerifier = async () => false): HybridWorkspace {
  const workspace = fileWorkspace(root, repo);
  async function immutableWrite(key: string, bytes: Uint8Array, limit: number) {
    const expected = hash(bytes);
    const current = await workspace.read(key, limit);
    if (current) { if (current.sha !== expected) throw new Error("Hybrid immutable collision"); return; }
    try { await workspace.create(key, bytes); }
    catch (error) {
      const after = await workspace.read(key, limit);
      if (!after || after.sha !== expected) throw error;
    }
    const after = await workspace.read(key, limit);
    if (!after || after.sha !== expected) throw new Error("Hybrid immutable readback uncertain");
  }
  const api: HybridWorkspace = {
    async inventory() {
      const names = await workspace.list("hybrid/v1/heads");
      if (names.length > 2048) throw new Error("Hybrid inventory too large");
      const result: HybridInventoryEntry[] = [];
      for (const name of names.sort()) {
        if (!/^[a-f0-9]{64}\.json$/.test(name)) throw new Error("Invalid hybrid inventory entry");
        const saved = await workspace.read(`hybrid/v1/heads/${name}`, 512);
        if (!saved) throw new Error("Hybrid inventory changed during read");
        const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(saved.bytes));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid hybrid inventory head");
        const identity = (parsed as { identity?: unknown }).identity;
        validateHybridIdentity(identity);
        if (`${identityDigest(identity)}.json` !== name) throw new Error("Hybrid inventory identity mismatch");
        const head = await api.readHead(identity);
        if (!head || head.storageSha256 !== saved.sha) throw new Error("Hybrid inventory changed during read");
        result.push({ identity, head });
      }
      return result.sort((a, b) => hybridIdentityKey(a.identity).localeCompare(hybridIdentityKey(b.identity), "en"));
    },
    async readRevision(identity, revisionId) {
      const saved = await workspace.read(revisionKey(identity, revisionId), 1_000_000);
      if (!saved) return null;
      const revision = parseHybridRevision(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(saved.bytes)));
      if (revision.revisionId !== revisionId || revision.module !== identity.module ||
        revision.contentType !== identity.contentType || revision.contentId !== identity.contentId) throw new Error("Hybrid revision identity mismatch");
      return revision;
    },
    async createRevision(revision) {
      parseHybridRevision(revision);
      const identity = { module: revision.module, contentType: revision.contentType, contentId: revision.contentId };
      const key = revisionKey(identity, revision.revisionId);
      const bytes = Buffer.from(canonicalRevisionRecord(revision), "utf8");
      await immutableWrite(key, bytes, 1_000_000);
    },
    async readPayload(revision) {
      parseHybridRevision(revision);
      if (revision.operation === "delete") return null;
      const saved = await workspace.read(payloadKey(revision.payloadSha256!), HYBRID_MAX_PAYLOAD_BYTES);
      if (!saved) return null;
      if (saved.sha !== revision.payloadSha256 || saved.bytes.length !== revision.payloadByteLength)
        throw new Error("Hybrid payload integrity mismatch");
      return saved.bytes;
    },
    async createPayload(revision, bytes) {
      parseHybridRevision(revision, bytes);
      if (revision.operation !== "upsert") throw new Error("Delete revision cannot carry payload");
      await immutableWrite(payloadKey(revision.payloadSha256!), bytes, HYBRID_MAX_PAYLOAD_BYTES);
    },
    async readHead(identity) {
      const saved = await workspace.read(headKey(identity), 512);
      if (!saved) return null;
      const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(saved.bytes));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
        Object.keys(parsed).sort().join("|") !== "identity|mutationId|revisionId|schema" ||
        (parsed as Record<string, unknown>).schema !== "kcl.hybrid-head.v1" ||
        typeof (parsed as Record<string, unknown>).mutationId !== "string" ||
        !/^[a-f0-9-]{36}$/.test((parsed as { mutationId: string }).mutationId) ||
        typeof (parsed as Record<string, unknown>).revisionId !== "string" ||
        !SHA.test((parsed as { revisionId: string }).revisionId)) throw new Error("Invalid hybrid head");
      const savedIdentity = (parsed as { identity: unknown }).identity;
      validateHybridIdentity(savedIdentity);
      if (hybridIdentityKey(savedIdentity) !== hybridIdentityKey(identity)) throw new Error("Hybrid head identity mismatch");
      return { revisionId: (parsed as { revisionId: string }).revisionId, storageSha256: saved.sha };
    },
    async updateHead(identity, expected, revisionId) {
      const revision = await api.readRevision(identity, revisionId);
      if (!revision) throw new Error("Hybrid head target missing");
      await assertHybridRevisionReady(api, revision, verifyPublished);
      const key = headKey(identity);
      const current = await api.readHead(identity);
      if (current?.storageSha256 !== (expected?.storageSha256 ?? undefined) || current?.revisionId !== (expected?.revisionId ?? undefined))
        throw new Error("Hybrid head conflict");
      const bytes = Buffer.from(JSON.stringify({ schema: "kcl.hybrid-head.v1", identity,
        revisionId, mutationId: randomUUID() }), "utf8");
      if (expected) await workspace.cas(key, expected.storageSha256, bytes);
      else await workspace.create(key, bytes);
      const after = await api.readHead(identity);
      if (!after || after.revisionId !== revisionId || after.storageSha256 !== hash(bytes)) throw new Error("Hybrid head readback uncertain");
      return after;
    },
    async readAsset(sha256) {
      const saved = await workspace.read(assetKey(sha256), HYBRID_MAX_ASSET_BYTES);
      if (!saved) return null;
      if (saved.sha !== sha256) throw new Error("Hybrid asset integrity mismatch");
      return saved.bytes;
    },
    async createAsset(sha256, bytes) {
      if (bytes.length < 1 || bytes.length > HYBRID_MAX_ASSET_BYTES || hash(bytes) !== sha256) throw new Error("Invalid hybrid asset bytes");
      const key = assetKey(sha256);
      await immutableWrite(key, bytes, HYBRID_MAX_ASSET_BYTES);
    },
    async readReceipt(receiptId) {
      if (!SHA.test(receiptId)) throw new Error("Invalid hybrid receipt ID");
      const saved = await workspace.read(`hybrid/v1/receipts/${receiptId}.json`, 1_000_000);
      if (!saved) return null;
      if (saved.sha !== receiptId) throw new Error("Hybrid receipt integrity mismatch");
      return saved.bytes;
    },
    async createReceipt(receiptId, bytes) {
      if (!SHA.test(receiptId) || bytes.length < 1 || bytes.length > 1_000_000 || hash(bytes) !== receiptId)
        throw new Error("Invalid hybrid receipt bytes");
      await immutableWrite(`hybrid/v1/receipts/${receiptId}.json`, bytes, 1_000_000);
    },
  };
  return api;
}
