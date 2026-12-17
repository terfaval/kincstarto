import "server-only";
import { hybridSha } from "./kclHybridRevision";

/** Injectable SDK boundary. No production route constructs this adapter. */
export interface HybridBlobCasGateway {
  get(pathname: string, options: { access: "private"; useCache: false }): Promise<{ pathname: string; bytes: Uint8Array; etag: string } | null>;
  put(pathname: string, bytes: Uint8Array, options: { access: "private"; allowOverwrite: boolean; ifMatch?: string }): Promise<{ pathname: string; etag: string }>;
  list(prefix: string, cursor: string | undefined, limit: number): Promise<{ pathnames: string[]; cursor: string | null }>;
}
export type HybridBlobSnapshot = { pathname: string; bytesSha256: string; etag: string };

/** Requires fresh private get + exact ETag and byte readback; disabled by default. */
export function hybridBlobCasBoundary(gateway: HybridBlobCasGateway, enabled = false) {
  if (!enabled) throw new Error("Hybrid Blob CAS disabled");
  async function fresh(pathname: string) {
    if (!/^hybrid\/v1\/heads\/[a-f0-9]{64}\.json$/.test(pathname)) throw new Error("Hybrid Blob pathname invalid");
    const result = await gateway.get(pathname, { access: "private", useCache: false });
    if (!result) return null;
    if (result.pathname !== pathname || typeof result.etag !== "string" || !result.etag || result.bytes.length > 512)
      throw new Error("Hybrid Blob read identity uncertain");
    return { pathname, bytesSha256: hybridSha(result.bytes), etag: result.etag };
  }
  return {
    fresh,
    async conditionalWrite(pathname: string, expected: HybridBlobSnapshot | null, bytes: Uint8Array) {
      if (bytes.length < 1 || bytes.length > 512) throw new Error("Hybrid Blob head size invalid");
      const current = await fresh(pathname);
      if ((current?.bytesSha256 ?? null) !== (expected?.bytesSha256 ?? null) ||
        (current?.etag ?? null) !== (expected?.etag ?? null)) throw new Error("Hybrid Blob head conflict");
      const written = await gateway.put(pathname, bytes, { access: "private", allowOverwrite: Boolean(expected),
        ...(expected ? { ifMatch: expected.etag } : {}) });
      const after = await fresh(pathname);
      if (written.pathname !== pathname || !after || after.etag !== written.etag || after.bytesSha256 !== hybridSha(bytes))
        throw new Error("Hybrid Blob head readback uncertain");
      return after;
    },
  };
}
