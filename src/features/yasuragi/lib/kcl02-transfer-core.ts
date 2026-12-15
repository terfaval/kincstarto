import { createHash, randomUUID } from "node:crypto";
import { CLOUD_PREFIX, MAX_SAVED_BYTES, parseSavedPracticeV2Draft, type SavedPracticeV2Draft } from "./practice-v2-draft-store";
import { inspectPracticeV2 } from "./practice-v2-validator";
import type { V2Practice } from "./practice-v2-types";

export const MAX_TRANSFER_BYTES = 3 * 1024 * 1024;
export const MAX_TRANSFER_ITEMS = 3;
const ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
const SHA = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const hash = (value: Uint8Array | string) => createHash("sha256").update(value).digest("hex");
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const exact = (value: Record<string, unknown>, keys: readonly string[]) => Object.keys(value).sort().join("|") === [...keys].sort().join("|");

export type TransferDependencies = { requiredPoseIds: string[]; optionalPoseIds: string[]; equipmentKeys: string[] };
export type TransferItem = {
  draftId: string; blobPathname: string; sourceBytesBase64: string; sourceByteLength: number;
  sourceSha256: string; scriptSha256: string; practiceId: string; version: string;
  dependencies: TransferDependencies;
};
export type TransferPackage = {
  format: "kcl.cloud-transfer.v1"; exportId: string; generatedAt: string;
  module: "yasuragi"; objectType: "practice-v2-draft";
  cursor: string | null; nextCursor: string | null; items: TransferItem[]; manifestSha256: string;
};
export type ParsedTransferItem = { item: TransferItem; bytes: Buffer; draft: SavedPracticeV2Draft };

export function transferDependencies(script: V2Practice): TransferDependencies {
  const report = inspectPracticeV2(script).report;
  if (!report.ok) throw new Error("Érvénytelen natív v2 gyakorlás.");
  const equipment = new Set(script.catalogue.equipmentKeys ?? []);
  for (const node of script.nodes) if (node.type !== "choice") node.guidance.equipment?.forEach(value => equipment.add(value.catalogKey));
  return { requiredPoseIds: report.requiredPoseIds, optionalPoseIds: report.optionalPoseIds,
    equipmentKeys: [...equipment].sort((a, b) => a.localeCompare(b, "hu")) };
}

export function buildTransferPackage(sources: readonly { bytes: Buffer; draft: SavedPracticeV2Draft }[], cursor: string | null, nextCursor: string | null): TransferPackage {
  if (sources.length > MAX_TRANSFER_ITEMS) throw new Error("Túl sok felhőtervezet.");
  const items = sources.map(({ bytes, draft }): TransferItem => ({
    draftId: draft.draftId, blobPathname: `${CLOUD_PREFIX}${draft.draftId}`,
    sourceBytesBase64: bytes.toString("base64"), sourceByteLength: bytes.length,
    sourceSha256: hash(bytes), scriptSha256: draft.sha256,
    practiceId: draft.script.practiceId, version: draft.script.version,
    dependencies: transferDependencies(draft.script),
  }));
  const body = { format: "kcl.cloud-transfer.v1" as const, exportId: randomUUID(), generatedAt: new Date().toISOString(),
    module: "yasuragi" as const, objectType: "practice-v2-draft" as const, cursor, nextCursor, items };
  const result = { ...body, manifestSha256: hash(JSON.stringify(body)) };
  if (Buffer.byteLength(JSON.stringify(result), "utf8") > MAX_TRANSFER_BYTES) throw new Error("EXPORT_TOO_LARGE");
  return result;
}

/** Hashes prove package integrity, not independently authenticated cloud origin. */
export function parseTransferPackage(raw: string): { pack: TransferPackage; items: ParsedTransferItem[] } {
  if (Buffer.byteLength(raw, "utf8") > MAX_TRANSFER_BYTES) throw new Error("Túlméretezett átadási csomag.");
  const value: unknown = JSON.parse(raw);
  if (!object(value) || !exact(value, ["format", "exportId", "generatedAt", "module", "objectType", "cursor", "nextCursor", "items", "manifestSha256"]) ||
      value.format !== "kcl.cloud-transfer.v1" || value.module !== "yasuragi" || value.objectType !== "practice-v2-draft" ||
      typeof value.exportId !== "string" || !UUID.test(value.exportId) ||
      typeof value.generatedAt !== "string" || !Number.isFinite(Date.parse(value.generatedAt)) ||
      !(value.cursor === null || typeof value.cursor === "string" && value.cursor.length <= 2048) ||
      !(value.nextCursor === null || typeof value.nextCursor === "string" && value.nextCursor.length <= 2048) ||
      typeof value.manifestSha256 !== "string" || !SHA.test(value.manifestSha256) ||
      !Array.isArray(value.items) || value.items.length > MAX_TRANSFER_ITEMS) throw new Error("Hibás átadási manifest.");
  const { manifestSha256, ...unsigned } = value;
  if (hash(JSON.stringify(unsigned)) !== manifestSha256) throw new Error("Az átadási manifest lenyomata hibás.");
  const seen = new Set<string>();
  const items: ParsedTransferItem[] = value.items.map((entry: unknown) => {
    if (!object(entry) || !exact(entry, ["draftId", "blobPathname", "sourceBytesBase64", "sourceByteLength", "sourceSha256", "scriptSha256", "practiceId", "version", "dependencies"]) ||
        typeof entry.draftId !== "string" || !ID.test(entry.draftId) || seen.has(entry.draftId) ||
        entry.blobPathname !== `${CLOUD_PREFIX}${entry.draftId}` || typeof entry.sourceBytesBase64 !== "string" ||
        !BASE64.test(entry.sourceBytesBase64) || typeof entry.sourceByteLength !== "number" || !Number.isSafeInteger(entry.sourceByteLength) ||
        entry.sourceByteLength < 1 || entry.sourceByteLength > MAX_SAVED_BYTES ||
        typeof entry.sourceSha256 !== "string" || !SHA.test(entry.sourceSha256) ||
        typeof entry.scriptSha256 !== "string" || !SHA.test(entry.scriptSha256) ||
        typeof entry.practiceId !== "string" || typeof entry.version !== "string" || !object(entry.dependencies) ||
        !exact(entry.dependencies, ["requiredPoseIds", "optionalPoseIds", "equipmentKeys"])) throw new Error("Hibás vagy ismételt átadási tétel.");
    seen.add(entry.draftId);
    const bytes = Buffer.from(entry.sourceBytesBase64, "base64");
    if (bytes.length !== entry.sourceByteLength || bytes.toString("base64") !== entry.sourceBytesBase64 || hash(bytes) !== entry.sourceSha256)
      throw new Error("A felhőobjektum eredeti bájtjai nem egyeznek.");
    const rawDraft = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const draft = parseSavedPracticeV2Draft(rawDraft, entry.draftId);
    if (draft.sha256 !== entry.scriptSha256 || draft.script.practiceId !== entry.practiceId || draft.script.version !== entry.version ||
        JSON.stringify(transferDependencies(draft.script)) !== JSON.stringify(entry.dependencies))
      throw new Error("Az átadási tétel natív azonossága vagy függősége hibás.");
    return { item: entry as TransferItem, bytes, draft };
  });
  return { pack: value as TransferPackage, items };
}
