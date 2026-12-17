import { randomUUID } from "node:crypto";
import { HYBRID_MAX_ASSET_BYTES, HYBRID_MAX_PAYLOAD_BYTES, canonicalRevisionRecord, hybridIdentityKey, hybridSha,
  parseHybridRevision, type HybridIdentity, type HybridRevision } from "./kclHybridRevision";
import type { HybridHead, HybridWorkspace } from "./kclHybridWorkspace";
import { assertHybridRevisionReady, type PublishedHybridVerifier } from "./kclHybridReady";

const SHA = /^[a-f0-9]{64}$/;
const copy = (bytes: Uint8Array) => Uint8Array.from(bytes);

/** Isolated fake with the same immutable and CAS contract as the local adapter. */
export function memoryHybridWorkspace(verifyPublished: PublishedHybridVerifier = async () => false): HybridWorkspace {
  const revisions = new Map<string, HybridRevision>();
  const payloads = new Map<string, Uint8Array>();
  const assets = new Map<string, Uint8Array>();
  const heads = new Map<string, HybridHead>();
  const identities = new Map<string, HybridIdentity>();
  const receipts = new Map<string, Uint8Array>();
  const api: HybridWorkspace = {
    async inventory() {
      return [...heads.entries()].map(([key, head]) => ({ identity: identities.get(key)!, head: { ...head } }))
        .sort((a, b) => hybridIdentityKey(a.identity).localeCompare(hybridIdentityKey(b.identity), "en"));
    },
    async readRevision(identity, revisionId) {
      hybridIdentityKey(identity);
      if (!SHA.test(revisionId)) throw new Error("Invalid hybrid revision ID");
      const revision = revisions.get(revisionId);
      if (!revision) return null;
      if (hybridIdentityKey(revision) !== hybridIdentityKey(identity)) throw new Error("Hybrid revision identity mismatch");
      return structuredClone(revision);
    },
    async createRevision(revision) {
      parseHybridRevision(revision);
      const current = revisions.get(revision.revisionId);
      if (current && canonicalRevisionRecord(current) !== canonicalRevisionRecord(revision)) throw new Error("Hybrid immutable collision");
      revisions.set(revision.revisionId, JSON.parse(canonicalRevisionRecord(revision)) as HybridRevision);
      if (!await api.readRevision(revision, revision.revisionId)) throw new Error("Hybrid immutable readback uncertain");
    },
    async readPayload(revision) {
      parseHybridRevision(revision);
      if (revision.operation === "delete") return null;
      const bytes = payloads.get(revision.payloadSha256!);
      if (!bytes) return null;
      if (bytes.length !== revision.payloadByteLength || hybridSha(bytes) !== revision.payloadSha256)
        throw new Error("Hybrid payload integrity mismatch");
      return copy(bytes);
    },
    async createPayload(revision, bytes) {
      parseHybridRevision(revision, bytes);
      if (revision.operation !== "upsert" || bytes.length > HYBRID_MAX_PAYLOAD_BYTES) throw new Error("Invalid hybrid payload");
      const current = payloads.get(revision.payloadSha256!);
      if (current && !Buffer.from(current).equals(Buffer.from(bytes))) throw new Error("Hybrid immutable collision");
      payloads.set(revision.payloadSha256!, copy(bytes));
      if (!await api.readPayload(revision)) throw new Error("Hybrid immutable readback uncertain");
    },
    async readHead(identity) {
      const head = heads.get(hybridIdentityKey(identity));
      return head ? { ...head } : null;
    },
    async updateHead(identity, expected, revisionId) {
      const key = hybridIdentityKey(identity);
      const revision = await api.readRevision(identity, revisionId);
      if (!revision) throw new Error("Hybrid head target missing");
      await assertHybridRevisionReady(api, revision, verifyPublished);
      const current = heads.get(key);
      if ((current?.storageSha256 ?? null) !== (expected?.storageSha256 ?? null) ||
        (current?.revisionId ?? null) !== (expected?.revisionId ?? null)) throw new Error("Hybrid head conflict");
      const head = { revisionId, storageSha256: hybridSha(`${key}:${revisionId}:${randomUUID()}`) };
      heads.set(key, head); identities.set(key, { ...identity });
      return { ...head };
    },
    async readAsset(sha256) {
      if (!SHA.test(sha256)) throw new Error("Invalid hybrid asset hash");
      const bytes = assets.get(sha256);
      if (!bytes) return null;
      if (hybridSha(bytes) !== sha256) throw new Error("Hybrid asset integrity mismatch");
      return copy(bytes);
    },
    async createAsset(sha256, bytes) {
      if (!SHA.test(sha256) || bytes.length < 1 || bytes.length > HYBRID_MAX_ASSET_BYTES || hybridSha(bytes) !== sha256)
        throw new Error("Invalid hybrid asset bytes");
      const current = assets.get(sha256);
      if (current && !Buffer.from(current).equals(Buffer.from(bytes))) throw new Error("Hybrid immutable collision");
      assets.set(sha256, copy(bytes));
      if (!await api.readAsset(sha256)) throw new Error("Hybrid immutable readback uncertain");
    },
    async readReceipt(receiptId) {
      if (!SHA.test(receiptId)) throw new Error("Invalid hybrid receipt ID");
      const bytes = receipts.get(receiptId);
      if (!bytes) return null;
      if (hybridSha(bytes) !== receiptId) throw new Error("Hybrid receipt integrity mismatch");
      return copy(bytes);
    },
    async createReceipt(receiptId, bytes) {
      if (!SHA.test(receiptId) || bytes.length < 1 || bytes.length > 1_000_000 || hybridSha(bytes) !== receiptId)
        throw new Error("Invalid hybrid receipt bytes");
      const current = receipts.get(receiptId);
      if (current && !Buffer.from(current).equals(Buffer.from(bytes))) throw new Error("Hybrid immutable collision");
      receipts.set(receiptId, copy(bytes));
      if (!await api.readReceipt(receiptId)) throw new Error("Hybrid immutable readback uncertain");
    },
  };
  return api;
}
