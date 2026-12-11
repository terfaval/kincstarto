import "server-only";
import { createHash } from "node:crypto";
import { fileWorkspace } from "./kclWorkspace.ts";
import { validateSpiritLibrary, type SpiritLibrary } from "./spiritSchema.ts";
import { publicShioriHasPersonalFields, publicShioriJson } from "./shioriPrivateState.ts";
import { verifyKclMigrationEvidence, type KclEvidenceBody, type KclSignedEvidence } from "./kclMigrationEvidence";

const KEY = "shiori/library.json";
const MIGRATION_BASE = "shiori/migration-base.json";
const hash = (raw: string) => createHash("sha256").update(raw).digest("hex");
type Source = "fixture" | "verified-live";
export type ShioriTaskReceipt = { taskId: string; baseSha: string; resultSha: string; previewSha: string; acceptedSha: string; acceptedAt: string; selectedCount: number; totalCount: number };
type TaskCompletion = Pick<ShioriTaskReceipt, "taskId" | "baseSha" | "resultSha" | "previewSha" | "selectedCount" | "totalCount">;
const taskIdPattern = /^\d{13}-[a-f0-9-]{36}$/;
const shaPattern = /^[a-f0-9]{64}$/;
function validReceipt(r: ShioriTaskReceipt) {
  return !!r && taskIdPattern.test(r.taskId) && [r.baseSha,r.resultSha,r.previewSha,r.acceptedSha].every(v => typeof v === "string" && shaPattern.test(v)) && Number.isFinite(Date.parse(r.acceptedAt)) && Number.isSafeInteger(r.selectedCount) && Number.isSafeInteger(r.totalCount) && r.selectedCount > 0 && r.totalCount >= r.selectedCount;
}
type Stored = { format: "kcl.shiori.workspace.v1"; source: Source; savedAt: string; library: unknown;
  taskReceipts?: ShioriTaskReceipt[]; migrationBaseSha?: string };

/** Read-only inventory body derived from a complete public Shiori source export. */
export function shioriRecordInventory(value: unknown) {
  const library = parseKclPublicShiori(value);
  const books = library.books.map(book => ({ id: book.id, sha: hash(JSON.stringify(book)) })).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const paths = (library.paths ?? []).map(path => ({ id: path.id, sha: hash(JSON.stringify(path)) })).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const themes = library.thematic_pills.map(pill => ({ id: pill.slug, sha: hash(JSON.stringify(pill)) })).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const tags = Object.entries(library.tag_labels ?? {}).map(([id, label]) => ({ id, sha: hash(JSON.stringify({ id, label })) }))
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return { books, paths, themes, tags };
}
export function deriveShioriEvidenceBody(value: unknown, sourceKind: KclEvidenceBody["sourceKind"], sourceIdentity: string,
  sourceRevision: string): KclEvidenceBody {
  const library = parseKclPublicShiori(value);
  const raw = publicShioriJson(library);
  const inventory = shioriRecordInventory(value);
  return { module: "shiori", sourceKind, sourceIdentity, sourceRevision, exportSha: hash(raw),
    inventorySha: hash(JSON.stringify(inventory)), activeIds: inventory.books.map(book => book.id), assetHashes: {} };
}

function lostField(source: unknown, parsed: unknown): boolean {
  if (Array.isArray(source)) return !Array.isArray(parsed) || source.length !== parsed.length || source.some((value, i) => lostField(value, parsed[i]));
  if (source && typeof source === "object") return !parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
    Object.entries(source).some(([key, value]) => !Object.hasOwn(parsed, key) || lostField(value, (parsed as Record<string, unknown>)[key]));
  return source !== parsed;
}
export function parseKclPublicShiori(value: unknown): SpiritLibrary {
  if (publicShioriHasPersonalFields(value)) throw new Error("Personal reading fields are forbidden in the KCL editorial catalogue");
  const parsed = validateSpiritLibrary(value);
  if (lostField(value, JSON.parse(publicShioriJson(parsed)))) throw new Error("Unknown Shiori fields would be lost");
  return parsed;
}
function snapshot(stored: { bytes: Buffer; sha: string }) {
  const record = JSON.parse(stored.bytes.toString("utf8")) as Stored;
  if (record.format !== "kcl.shiori.workspace.v1" || !["fixture", "verified-live"].includes(record.source) || !Number.isFinite(Date.parse(record.savedAt))) throw new Error("Invalid Shiori workspace record");
  const taskReceipts = record.taskReceipts ?? [];
  if (!Array.isArray(taskReceipts) || !taskReceipts.every(validReceipt) || new Set(taskReceipts.map(r => r.taskId)).size !== taskReceipts.length) throw new Error("Invalid Shiori task receipts");
  const library = parseKclPublicShiori(record.library);
  const raw = publicShioriJson(library);
  if (record.migrationBaseSha !== undefined && (typeof record.migrationBaseSha !== "string" || !shaPattern.test(record.migrationBaseSha))) throw new Error("Invalid Shiori migration base");
  return { library, raw, sha256: hash(raw), etag: `"${stored.sha}"`, workspaceSha: stored.sha, source: record.source,
    migrationBaseSha: record.migrationBaseSha ?? null, taskReceipts, schemaCompatible: true };
}

export async function readKclShiori(root: string) {
  const stored = await fileWorkspace(root).read(KEY, 5_000_000);
  if (!stored) throw new Error("Shiori workspace not initialized");
  const current = snapshot(stored);
  if (current.source !== "verified-live" || !current.migrationBaseSha || !process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY)
    return { ...current, evidenceVerified: false, liveProvenance: false };
  const base = await fileWorkspace(root).read(MIGRATION_BASE, 5_000_000);
  if (!base || base.sha !== current.migrationBaseSha) throw new Error("Shiori migration base missing or changed");
  const record = JSON.parse(base.bytes.toString("utf8")) as { format: string; library: unknown; evidence: KclSignedEvidence };
  if (Object.keys(record).sort().join("|") !== "evidence|format|library" || record.format !== "kcl.shiori.migration-base.v1" || !record.evidence?.body)
    throw new Error("Invalid Shiori migration base");
  const body = record.evidence.body;
  const expected = deriveShioriEvidenceBody(record.library, "operator-live", body.sourceIdentity, body.sourceRevision);
  verifyKclMigrationEvidence(record.evidence, expected, process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY);
  return { ...current, evidenceVerified: true, liveProvenance: true };
}

/** Independent operator export only; the normal admin initializer remains fixture-only. */
export async function initializeVerifiedKclShiori(root: string, value: unknown, evidence: KclSignedEvidence) {
  const library = parseKclPublicShiori(value);
  if (!evidence?.body || !process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY) throw new Error("Shiori independent migration evidence required");
  const expected = deriveShioriEvidenceBody(value, "operator-live", evidence.body.sourceIdentity, evidence.body.sourceRevision);
  verifyKclMigrationEvidence(evidence, expected, process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY);
  const base = Buffer.from(JSON.stringify({ format: "kcl.shiori.migration-base.v1", library: JSON.parse(publicShioriJson(library)), evidence }));
  const workspace = fileWorkspace(root);
  await workspace.create(MIGRATION_BASE, base);
  const record: Stored = { format: "kcl.shiori.workspace.v1", source: "verified-live", savedAt: new Date().toISOString(),
    library: JSON.parse(publicShioriJson(library)), migrationBaseSha: hash(base.toString("utf8")) };
  await workspace.create(KEY, Buffer.from(JSON.stringify(record)));
  return readKclShiori(root);
}

/** Initialization is explicit and must use a reviewed public-only source, never the repo fallback automatically. */
export async function initializeKclShiori(root: string, value: unknown, source: Source) {
  if (source !== "fixture") throw new Error("Verified Shiori source requires independent migration evidence");
  const library = parseKclPublicShiori(value);
  const record: Stored = { format: "kcl.shiori.workspace.v1", source, savedAt: new Date().toISOString(), library: JSON.parse(publicShioriJson(library)) };
  await fileWorkspace(root).create(KEY, Buffer.from(JSON.stringify(record), "utf8"));
  return readKclShiori(root);
}

export async function writeKclShiori(root: string, previous: Awaited<ReturnType<typeof readKclShiori>>, candidate: SpiritLibrary, completion?: TaskCompletion) {
  const library = validateSpiritLibrary(candidate);
  const savedAt = new Date().toISOString();
  const taskReceipts = [...previous.taskReceipts];
  if (completion) {
    const receipt: ShioriTaskReceipt = { ...completion, acceptedSha: hash(publicShioriJson(library)), acceptedAt: savedAt };
    if (!validReceipt(receipt) || completion.baseSha !== previous.sha256 || receipt.acceptedSha === previous.sha256 || taskReceipts.some(r => r.taskId === receipt.taskId)) throw new Error("Invalid or completed Shiori task");
    taskReceipts.push(receipt);
  }
  const record: Stored = { format: "kcl.shiori.workspace.v1", source: previous.source, savedAt, library: JSON.parse(publicShioriJson(library)), taskReceipts,
    ...(previous.migrationBaseSha ? { migrationBaseSha: previous.migrationBaseSha } : {}) };
  const bytes = Buffer.from(JSON.stringify(record), "utf8");
  if (bytes.length > 5_000_000) throw new Error("Shiori workspace record exceeds bound; no write performed");
  await fileWorkspace(root).cas(KEY, previous.workspaceSha, bytes);
  const after = await readKclShiori(root);
  if (after.raw !== publicShioriJson(library) || (completion && !after.taskReceipts.some(r => r.taskId === completion.taskId && r.previewSha === completion.previewSha))) throw new Error("Shiori workspace write outcome uncertain");
  return { sha256: after.sha256, books: after.library.books.length, paths: after.library.paths?.length ?? 0 };
}
