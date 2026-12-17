import "server-only";
import { randomUUID } from "node:crypto";
import { get, list, put } from "@vercel/blob";
import { hybridBlobCasBoundary, type HybridBlobCasGateway } from "./kclHybridBlobCasBoundary";
import { assertHybridRevisionReady, type PublishedHybridVerifier } from "./kclHybridReady";
import { HYBRID_MAX_ASSET_BYTES, HYBRID_MAX_PAYLOAD_BYTES, canonicalRevisionRecord, hybridIdentityKey,
  hybridSha, parseHybridRevision, validateHybridIdentity, type HybridIdentity } from "./kclHybridRevision";
import type { HybridHead, HybridWorkspace } from "./kclHybridWorkspace";

const SHA = /^[a-f0-9]{64}$/;
const PREFIX = "hybrid/v1/";
const utf8 = new TextDecoder("utf-8", { fatal: true });
const digest = (identity: HybridIdentity) => hybridSha(hybridIdentityKey(identity));
const headPath = (identity: HybridIdentity) => `${PREFIX}heads/${digest(identity)}.json`;
const revisionPath = (id: string) => `${PREFIX}revisions/${id}.json`;
const payloadPath = (sha: string) => `${PREFIX}payloads/${sha}.bin`;
const assetPath = (sha: string) => `${PREFIX}assets/${sha}.bin`;
const receiptPath = (sha: string) => `${PREFIX}receipts/${sha}.json`;
function validSha(value: string) { if (!SHA.test(value)) throw new Error("Invalid hybrid hash"); }

/** Server SDK gateway; constructing it does not contact Blob. Keep the token out of clients. */
export function kclHybridVercelBlobGateway(token: string): HybridBlobCasGateway {
  if (!token || token.length < 20) throw new Error("Hybrid Blob token missing");
  return {
    async get(pathname, options) {
      const result = await get(pathname, { ...options, token });
      if (!result) return null;
      if (result.statusCode !== 200 || !result.stream || result.blob.pathname !== pathname ||
        !Number.isSafeInteger(result.blob.size) || result.blob.size < 1 || result.blob.size > HYBRID_MAX_ASSET_BYTES)
        throw new Error("Hybrid Blob response identity uncertain");
      const reader = result.stream.getReader(), chunks: Uint8Array[] = [];
      let total = 0;
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          total += part.value.length;
          if (total > HYBRID_MAX_ASSET_BYTES) throw new Error("Hybrid Blob response too large");
          chunks.push(part.value);
        }
      } finally { reader.releaseLock(); }
      if (total !== result.blob.size) throw new Error("Hybrid Blob response length mismatch");
      return { pathname: result.blob.pathname, bytes: Buffer.concat(chunks), etag: result.blob.etag };
    },
    async put(pathname, bytes, options) {
      const result = await put(pathname, Buffer.from(bytes), { ...options, token, addRandomSuffix: false });
      return { pathname: result.pathname, etag: result.etag };
    },
    async list(prefix, cursor, limit) {
      const result = await list({ prefix, cursor, limit, token });
      if (result.hasMore && !result.cursor) throw new Error("Hybrid Blob pagination cursor missing");
      return { pathnames: result.blobs.map(blob => blob.pathname), cursor: result.hasMore ? result.cursor ?? null : null };
    },
  };
}

/** Injectable private Blob workspace. No route constructs it; writes require an explicit gate. */
export function blobHybridWorkspace(gateway: HybridBlobCasGateway, enabled = false,
  verifyPublished: PublishedHybridVerifier = async () => false): HybridWorkspace {
  const cas = enabled ? hybridBlobCasBoundary(gateway, true) : null;
  const requireWrite = () => { if (!enabled) throw new Error("Hybrid Blob write disabled"); };
  async function exact(pathname: string, limit: number) {
    const got = await gateway.get(pathname, { access: "private", useCache: false });
    if (!got) return null;
    if (got.pathname !== pathname || !got.etag || got.bytes.length < 1 || got.bytes.length > limit)
      throw new Error("Hybrid Blob read identity uncertain");
    return got;
  }
  // Inventory is a per-object fresh observation, not an atomic store snapshot.
  // Mutation paths independently re-read and CAS the head.
  function decodeHead(identity: HybridIdentity, saved: NonNullable<Awaited<ReturnType<typeof exact>>>): HybridHead {
    const value: unknown = JSON.parse(utf8.decode(saved.bytes));
    if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).sort().join("|") !== "identity|mutationId|revisionId|schema" ||
      (value as { schema?: unknown }).schema !== "kcl.hybrid-head.v1" ||
      typeof (value as { mutationId?: unknown }).mutationId !== "string" ||
      !/^[a-f0-9-]{36}$/.test((value as { mutationId: string }).mutationId) ||
      typeof (value as { revisionId?: unknown }).revisionId !== "string" ||
      !SHA.test((value as { revisionId: string }).revisionId)) throw new Error("Invalid hybrid Blob head");
    const savedIdentity = (value as { identity: unknown }).identity;
    validateHybridIdentity(savedIdentity);
    if (hybridIdentityKey(savedIdentity) !== hybridIdentityKey(identity)) throw new Error("Hybrid Blob head identity mismatch");
    return { revisionId: (value as { revisionId: string }).revisionId,
      storageSha256: hybridSha(saved.bytes), storageEtag: saved.etag };
  }
  async function immutable(pathname: string, bytes: Uint8Array, limit: number) {
    if (bytes.length < 1 || bytes.length > limit) throw new Error("Hybrid Blob object size invalid");
    const sha = hybridSha(bytes);
    const before = await exact(pathname, limit);
    if (before) {
      if (hybridSha(before.bytes) !== sha || before.bytes.length !== bytes.length) throw new Error("Hybrid immutable collision");
      return;
    }
    try { await gateway.put(pathname, bytes, { access: "private", allowOverwrite: false }); }
    catch (error) {
      const afterError = await exact(pathname, limit);
      if (!afterError || hybridSha(afterError.bytes) !== sha || afterError.bytes.length !== bytes.length) throw error;
    }
    const after = await exact(pathname, limit);
    if (!after || hybridSha(after.bytes) !== sha || after.bytes.length !== bytes.length)
      throw new Error("Hybrid immutable readback uncertain");
  }
  const api: HybridWorkspace = {
    async inventory() {
      const pathnames: string[] = [], cursors = new Set<string>();
      let cursor: string | undefined;
      let pages = 0;
      do {
        if (++pages > 32) throw new Error("Hybrid Blob inventory page limit");
        const page = await gateway.list(`${PREFIX}heads/`, cursor, 100);
        if (page.pathnames.length > 100 || pathnames.length + page.pathnames.length > 2048)
          throw new Error("Hybrid Blob inventory too large");
        for (const pathname of page.pathnames) {
          if (!/^hybrid\/v1\/heads\/[a-f0-9]{64}\.json$/.test(pathname) || pathnames.includes(pathname))
            throw new Error("Invalid hybrid Blob inventory entry");
          pathnames.push(pathname);
        }
        if (!page.cursor) break;
        if (page.cursor === cursor || cursors.has(page.cursor)) throw new Error("Hybrid Blob inventory cursor cycle");
        cursors.add(page.cursor); cursor = page.cursor;
      } while (true);
      const rows = [];
      for (const pathname of pathnames) {
        const saved = await exact(pathname, 512);
        if (!saved) throw new Error("Hybrid Blob inventory changed");
        const value: unknown = JSON.parse(utf8.decode(saved.bytes));
        const identity = (value as { identity?: unknown })?.identity;
        validateHybridIdentity(identity);
        if (headPath(identity) !== pathname) throw new Error("Hybrid Blob inventory identity mismatch");
        const head = decodeHead(identity, saved);
        rows.push({ identity, head });
      }
      return rows.sort((a, b) => hybridIdentityKey(a.identity).localeCompare(hybridIdentityKey(b.identity), "en"));
    },
    async readRevision(identity, revisionId) {
      validateHybridIdentity(identity); validSha(revisionId);
      const saved = await exact(revisionPath(revisionId), 1_000_000);
      if (!saved) return null;
      const revision = parseHybridRevision(JSON.parse(utf8.decode(saved.bytes)));
      if (revision.revisionId !== revisionId || hybridIdentityKey(revision) !== hybridIdentityKey(identity) ||
        canonicalRevisionRecord(revision) !== utf8.decode(saved.bytes)) throw new Error("Hybrid Blob revision identity mismatch");
      return revision;
    },
    async createRevision(revision) {
      requireWrite();
      parseHybridRevision(revision);
      await immutable(revisionPath(revision.revisionId), Buffer.from(canonicalRevisionRecord(revision)), 1_000_000);
    },
    async readPayload(revision) {
      parseHybridRevision(revision);
      if (revision.operation === "delete") return null;
      const saved = await exact(payloadPath(revision.payloadSha256!), HYBRID_MAX_PAYLOAD_BYTES);
      if (!saved) return null;
      if (saved.bytes.length !== revision.payloadByteLength || hybridSha(saved.bytes) !== revision.payloadSha256)
        throw new Error("Hybrid Blob payload integrity mismatch");
      return saved.bytes;
    },
    async createPayload(revision, bytes) {
      requireWrite();
      parseHybridRevision(revision, bytes);
      if (revision.operation !== "upsert") throw new Error("Delete revision cannot carry payload");
      await immutable(payloadPath(revision.payloadSha256!), bytes, HYBRID_MAX_PAYLOAD_BYTES);
    },
    async readHead(identity) {
      validateHybridIdentity(identity);
      const pathname = headPath(identity), saved = await exact(pathname, 512);
      if (!saved) return null;
      return decodeHead(identity, saved);
    },
    async updateHead(identity, expected, revisionId) {
      requireWrite();
      validateHybridIdentity(identity); validSha(revisionId);
      const revision = await api.readRevision(identity, revisionId);
      if (!revision) throw new Error("Hybrid Blob head target missing");
      await assertHybridRevisionReady(api, revision, verifyPublished);
      const pathname = headPath(identity), current = await api.readHead(identity);
      if ((current?.revisionId ?? null) !== (expected?.revisionId ?? null) ||
        (current?.storageSha256 ?? null) !== (expected?.storageSha256 ?? null) ||
        (current?.storageEtag ?? null) !== (expected?.storageEtag ?? null)) throw new Error("Hybrid Blob head conflict");
      const bytes = Buffer.from(JSON.stringify({ schema: "kcl.hybrid-head.v1", identity, revisionId, mutationId: randomUUID() }));
      await cas!.conditionalWrite(pathname, current ? { pathname, bytesSha256: current.storageSha256, etag: current.storageEtag! } : null, bytes);
      const after = await api.readHead(identity);
      if (!after || after.revisionId !== revisionId || after.storageSha256 !== hybridSha(bytes))
        throw new Error("Hybrid Blob head readback uncertain");
      return after;
    },
    async readAsset(sha256) {
      validSha(sha256);
      const saved = await exact(assetPath(sha256), HYBRID_MAX_ASSET_BYTES);
      if (!saved) return null;
      if (hybridSha(saved.bytes) !== sha256) throw new Error("Hybrid Blob asset integrity mismatch");
      return saved.bytes;
    },
    async createAsset(sha256, bytes) {
      requireWrite();
      validSha(sha256);
      if (bytes.length < 1 || bytes.length > HYBRID_MAX_ASSET_BYTES || hybridSha(bytes) !== sha256)
        throw new Error("Invalid hybrid Blob asset bytes");
      await immutable(assetPath(sha256), bytes, HYBRID_MAX_ASSET_BYTES);
    },
    async readReceipt(receiptId) {
      validSha(receiptId);
      const saved = await exact(receiptPath(receiptId), 1_000_000);
      if (!saved) return null;
      if (hybridSha(saved.bytes) !== receiptId) throw new Error("Hybrid Blob receipt integrity mismatch");
      return saved.bytes;
    },
    async createReceipt(receiptId, bytes) {
      requireWrite();
      validSha(receiptId);
      if (bytes.length < 1 || bytes.length > 1_000_000 || hybridSha(bytes) !== receiptId)
        throw new Error("Invalid hybrid Blob receipt bytes");
      await immutable(receiptPath(receiptId), bytes, 1_000_000);
    },
  };
  return api;
}
