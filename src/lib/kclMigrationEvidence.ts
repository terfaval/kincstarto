import "server-only";
import { createHash, createPublicKey, verify } from "node:crypto";

export type KclEvidenceModule = "shiori" | "yasuragi" | "kaori";
export type KclEvidenceBody = { module: KclEvidenceModule; sourceKind: "fixture" | "operator-live";
  sourceIdentity: string; sourceRevision: string; exportSha: string; inventorySha: string;
  activeIds: string[]; assetHashes: Record<string, string> };
export type KclSignedEvidence = { format: "kcl.migration-evidence.v1"; body: KclEvidenceBody; signature: string };
const HASH = /^[a-f0-9]{64}$/;
const ID = /^[\p{L}\p{N}][\p{L}\p{N}_.:-]{0,159}$/u;
const ASSET = /^[A-Za-z0-9][A-Za-z0-9_./:-]{0,255}$/;
/** Reserved source identities make offline fixtures unreleasable even if a test key is configured. */
export const kclFixtureSourceIdentity = (identity: string) => /(^|[._:-])(fixture|synthetic|test)([._:-]|$)/i.test(identity);
const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const exact = (value: Record<string, unknown>, fields: string) => Object.keys(value).sort().join("|") === fields;

/** Stable bytes for an independent read-only inventory auditor to sign. */
export function canonicalKclEvidence(value: KclEvidenceBody): string {
  const sortedAssets = Object.fromEntries(Object.entries(value.assetHashes).sort(([a], [b]) => a.localeCompare(b)));
  return JSON.stringify({ activeIds: value.activeIds, assetHashes: sortedAssets, exportSha: value.exportSha,
    inventorySha: value.inventorySha, module: value.module, sourceIdentity: value.sourceIdentity,
    sourceKind: value.sourceKind, sourceRevision: value.sourceRevision });
}
function validBody(value: unknown): asserts value is KclEvidenceBody {
  if (!object(value) || !exact(value, "activeIds|assetHashes|exportSha|inventorySha|module|sourceIdentity|sourceKind|sourceRevision") ||
      !["shiori", "yasuragi", "kaori"].includes(String(value.module)) ||
      !(value.sourceKind === "fixture" || value.sourceKind === "operator-live") ||
      typeof value.sourceIdentity !== "string" || !value.sourceIdentity || value.sourceIdentity.length > 200 || /[\x00-\x1f]/.test(value.sourceIdentity) ||
      typeof value.sourceRevision !== "string" || !value.sourceRevision || value.sourceRevision.length > 200 || /[\x00-\x1f]/.test(value.sourceRevision) ||
      typeof value.exportSha !== "string" || !HASH.test(value.exportSha) ||
      typeof value.inventorySha !== "string" || !HASH.test(value.inventorySha) ||
      !Array.isArray(value.activeIds) || value.activeIds.length > 10_000 ||
      value.activeIds.some(id => typeof id !== "string" || !ID.test(id)) ||
      !object(value.assetHashes) || Object.keys(value.assetHashes).length > 20_000 ||
      Object.entries(value.assetHashes).some(([key, hash]) => !ASSET.test(key) || key.includes("..") || typeof hash !== "string" || !HASH.test(hash)))
    throw new Error("Invalid migration evidence inventory");
  const ids = value.activeIds as string[];
  if (new Set(ids).size !== ids.length) throw new Error("Duplicate migration evidence ID");
  if (ids.join("|") !== ids.slice().sort().join("|")) throw new Error("Migration evidence IDs must be sorted");
}
export function assertKclEvidenceBody(value: unknown): asserts value is KclEvidenceBody { validBody(value); }

/** Checks a signed inventory against independently computed source identity. The caller supplies only a preconfigured trusted public key. */
export function verifyKclMigrationEvidence(value: unknown, expected: KclEvidenceBody, trustedPublicKey: string) {
  if (!object(value) || !exact(value, "body|format|signature") || value.format !== "kcl.migration-evidence.v1" ||
      typeof value.signature !== "string" || !/^[A-Za-z0-9+/]{86}==$/.test(value.signature))
    throw new Error("Invalid migration evidence signature envelope");
  validBody(value.body); validBody(expected);
  const actual = canonicalKclEvidence(value.body);
  if (actual !== canonicalKclEvidence(expected)) throw new Error("Migration evidence module or inventory identity mismatch");
  if (typeof trustedPublicKey !== "string" || trustedPublicKey.length > 4_000) throw new Error("Invalid trusted migration evidence key");
  let valid = false;
  try { valid = verify(null, Buffer.from(actual), createPublicKey(trustedPublicKey), Buffer.from(value.signature, "base64")); }
  catch { /* malformed key or signature */ }
  if (!valid) throw new Error("Migration evidence signature invalid");
  return { module: value.body.module, sourceKind: value.body.sourceKind, releaseEligible: value.body.sourceKind === "operator-live",
    receiptSha: sha(JSON.stringify({ format: value.format, body: actual, signature: value.signature })) };
}
