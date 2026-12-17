import "server-only";
import { HYBRID_MAX_ASSET_BYTES, hybridSha } from "./kclHybridRevision";
import type { HybridBlobCasGateway } from "./kclHybridBlobCasBoundary";
import type { HybridWorkspace } from "./kclHybridWorkspace";

/** Each HTTP request body stays below the documented 4.5 MB Function limit. */
export const HYBRID_MEDIA_CHUNK_BYTES = 3 * 1024 * 1024;
const SHA = /^[a-f0-9]{64}$/;
const UPLOAD = /^[a-f0-9-]{36}$/;
export type HybridMediaPlan = { uploadId: string; assetSha256: string; byteLength: number;
  chunkSha256: string[]; chunkByteLengths: number[] };

function checkPlan(plan: HybridMediaPlan) {
  if (!UPLOAD.test(plan.uploadId) || !SHA.test(plan.assetSha256) ||
    !Number.isSafeInteger(plan.byteLength) || plan.byteLength < 1 || plan.byteLength > HYBRID_MAX_ASSET_BYTES ||
    !Array.isArray(plan.chunkSha256) || !Array.isArray(plan.chunkByteLengths) ||
    plan.chunkSha256.length < 1 || plan.chunkSha256.length > 7 ||
    plan.chunkSha256.length !== plan.chunkByteLengths.length ||
    plan.chunkSha256.some(sha => !SHA.test(sha)) ||
    plan.chunkByteLengths.some(size => !Number.isSafeInteger(size) || size < 1 || size > HYBRID_MEDIA_CHUNK_BYTES) ||
    plan.chunkByteLengths.reduce((sum, size) => sum + size, 0) !== plan.byteLength)
    throw new Error("Invalid hybrid media plan");
}
const pathname = (plan: HybridMediaPlan, index: number) => `hybrid/v1/staging/assets/${plan.uploadId}/${index}.bin`;

/** Staging bytes never become active until final hash verification and workspace readback. */
export function kclHybridMediaTransport(gateway: HybridBlobCasGateway, target: HybridWorkspace) {
  async function fresh(path: string) {
    const result = await gateway.get(path, { access: "private", useCache: false });
    if (result && (result.pathname !== path || !result.etag || result.bytes.length > HYBRID_MEDIA_CHUNK_BYTES))
      throw new Error("Hybrid media staging readback uncertain");
    return result?.bytes ?? null;
  }
  return {
    async uploadChunk(plan: HybridMediaPlan, index: number, bytes: Uint8Array) {
      checkPlan(plan);
      if (!Number.isInteger(index) || index < 0 || index >= plan.chunkSha256.length ||
        bytes.length !== plan.chunkByteLengths[index] || hybridSha(bytes) !== plan.chunkSha256[index])
        throw new Error("Hybrid media chunk mismatch");
      const path = pathname(plan, index), before = await fresh(path);
      if (before) {
        if (before.length !== bytes.length || hybridSha(before) !== plan.chunkSha256[index])
          throw new Error("Hybrid media staging collision");
        return;
      }
      try { await gateway.put(path, bytes, { access: "private", allowOverwrite: false }); }
      catch (error) {
        const afterError = await fresh(path);
        if (!afterError || afterError.length !== bytes.length || hybridSha(afterError) !== plan.chunkSha256[index]) throw error;
      }
      const after = await fresh(path);
      if (!after || after.length !== bytes.length || hybridSha(after) !== plan.chunkSha256[index])
        throw new Error("Hybrid media staging readback uncertain");
    },
    async finalize(plan: HybridMediaPlan) {
      checkPlan(plan);
      const existing = await target.readAsset(plan.assetSha256);
      if (existing) {
        if (existing.length !== plan.byteLength || hybridSha(existing) !== plan.assetSha256)
          throw new Error("Hybrid target media integrity mismatch");
        return { state: "already-present" as const, sha256: plan.assetSha256 };
      }
      const chunks: Uint8Array[] = [];
      for (let index = 0; index < plan.chunkSha256.length; index++) {
        const bytes = await fresh(pathname(plan, index));
        if (!bytes || bytes.length !== plan.chunkByteLengths[index] || hybridSha(bytes) !== plan.chunkSha256[index])
          throw new Error("Hybrid media staging incomplete");
        chunks.push(bytes);
      }
      const all = Buffer.concat(chunks);
      if (all.length !== plan.byteLength || hybridSha(all) !== plan.assetSha256)
        throw new Error("Hybrid media complete hash mismatch");
      await target.createAsset(plan.assetSha256, all);
      const after = await target.readAsset(plan.assetSha256);
      if (!after || after.length !== all.length || hybridSha(after) !== plan.assetSha256)
        throw new Error("Hybrid media activation readback uncertain");
      return { state: "activated" as const, sha256: plan.assetSha256 };
    },
  };
}
