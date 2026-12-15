import { createHash } from "node:crypto";
import { CLOUD_PREFIX } from "./practice-v2-draft-store";

export const MAX_CLEANUP_REQUEST_BYTES = 48_000;
export const MAX_CLEANUP_ITEMS = 3;
const SHA = /^[a-f0-9]{64}$/;
const ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const exact = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).sort().join("|") === keys.sort().join("|");
export const cleanupHash = (value: Uint8Array | string) => createHash("sha256").update(value).digest("hex");

export type CleanupProof = {
  format: "kcl.cloud-cleanup-proof.v1"; draftId: string; sourcePath: string; sourceRawSha256: string;
  scriptSha256: string; localDraftId: string; localReadbackSha256: string; receiptSha256: string;
  archiveSha256: string; archivedAt: string; manifestSha256: string;
};

export function makeCleanupProof(fields: Omit<CleanupProof, "format" | "manifestSha256">): CleanupProof {
  const body = { format: "kcl.cloud-cleanup-proof.v1" as const, ...fields };
  return { ...body, manifestSha256: cleanupHash(JSON.stringify(body)) };
}

export function parseCleanupProof(value: unknown): CleanupProof {
  if (!object(value) || !exact(value, ["format", "draftId", "sourcePath", "sourceRawSha256", "scriptSha256", "localDraftId",
    "localReadbackSha256", "receiptSha256", "archiveSha256", "archivedAt", "manifestSha256"]) ||
    value.format !== "kcl.cloud-cleanup-proof.v1" || typeof value.draftId !== "string" || !ID.test(value.draftId) ||
    value.sourcePath !== `${CLOUD_PREFIX}${value.draftId}` || typeof value.localDraftId !== "string" || !ID.test(value.localDraftId) ||
    typeof value.archivedAt !== "string" || !Number.isFinite(Date.parse(value.archivedAt)) ||
    [value.sourceRawSha256, value.scriptSha256, value.localReadbackSha256, value.receiptSha256,
      value.archiveSha256, value.manifestSha256].some(part => typeof part !== "string" || !SHA.test(part)))
    throw new Error("Hibás törlési bizonylat.");
  const { manifestSha256, ...body } = value;
  if (cleanupHash(JSON.stringify(body)) !== manifestSha256) throw new Error("A törlési bizonylat lenyomata hibás.");
  return value as CleanupProof;
}

export function parseCleanupRequest(raw: string): CleanupProof[] {
  if (Buffer.byteLength(raw, "utf8") > MAX_CLEANUP_REQUEST_BYTES) throw new Error("Túlméretezett törlési kérés.");
  const input: unknown = JSON.parse(raw);
  if (!object(input) || !exact(input, ["proofs"]) || !Array.isArray(input.proofs) ||
      input.proofs.length < 1 || input.proofs.length > MAX_CLEANUP_ITEMS) throw new Error("Hibás törlési kérés.");
  const proofs = input.proofs.map(parseCleanupProof);
  if (new Set(proofs.map(row => row.draftId)).size !== proofs.length) throw new Error("Ismételt törlési tétel.");
  return proofs;
}
