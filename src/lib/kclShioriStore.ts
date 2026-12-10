import "server-only";
import { createHash } from "node:crypto";
import { fileWorkspace } from "./kclWorkspace.ts";
import { validateSpiritLibrary, type SpiritLibrary } from "./spiritSchema.ts";
import { publicShioriHasPersonalFields, publicShioriJson } from "./shioriPrivateState.ts";

const KEY = "shiori/library.json";
const hash = (raw: string) => createHash("sha256").update(raw).digest("hex");
type Source = "fixture" | "verified-live";
export type ShioriTaskReceipt = { taskId: string; baseSha: string; resultSha: string; previewSha: string; acceptedSha: string; acceptedAt: string; selectedCount: number; totalCount: number };
type TaskCompletion = Pick<ShioriTaskReceipt, "taskId" | "baseSha" | "resultSha" | "previewSha" | "selectedCount" | "totalCount">;
const taskIdPattern = /^\d{13}-[a-f0-9-]{36}$/;
const shaPattern = /^[a-f0-9]{64}$/;
function validReceipt(r: ShioriTaskReceipt) {
  return !!r && taskIdPattern.test(r.taskId) && [r.baseSha,r.resultSha,r.previewSha,r.acceptedSha].every(v => typeof v === "string" && shaPattern.test(v)) && Number.isFinite(Date.parse(r.acceptedAt)) && Number.isSafeInteger(r.selectedCount) && Number.isSafeInteger(r.totalCount) && r.selectedCount > 0 && r.totalCount >= r.selectedCount;
}
type Stored = { format: "kcl.shiori.workspace.v1"; source: Source; savedAt: string; library: unknown; taskReceipts?: ShioriTaskReceipt[] };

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
  return { library, raw, sha256: hash(raw), etag: `"${stored.sha}"`, workspaceSha: stored.sha, source: record.source, taskReceipts, schemaCompatible: true };
}

export async function readKclShiori(root: string) {
  const stored = await fileWorkspace(root).read(KEY, 5_000_000);
  if (!stored) throw new Error("Shiori workspace not initialized");
  return snapshot(stored);
}

/** Initialization is explicit and must use a reviewed public-only source, never the repo fallback automatically. */
export async function initializeKclShiori(root: string, value: unknown, source: Source) {
  if (source !== "fixture" && source !== "verified-live") throw new Error("Invalid Shiori source provenance");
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
  const record: Stored = { format: "kcl.shiori.workspace.v1", source: previous.source, savedAt, library: JSON.parse(publicShioriJson(library)), taskReceipts };
  const bytes = Buffer.from(JSON.stringify(record), "utf8");
  if (bytes.length > 5_000_000) throw new Error("Shiori workspace record exceeds bound; no write performed");
  await fileWorkspace(root).cas(KEY, previous.workspaceSha, bytes);
  const after = await readKclShiori(root);
  if (after.raw !== publicShioriJson(library) || (completion && !after.taskReceipts.some(r => r.taskId === completion.taskId && r.previewSha === completion.previewSha))) throw new Error("Shiori workspace write outcome uncertain");
  return { sha256: after.sha256, books: after.library.books.length, paths: after.library.paths?.length ?? 0 };
}
