import "server-only";
import { fileWorkspace } from "./kclWorkspace";

const HASH = /^[a-f0-9]{64}$/;
type Module = "shiori" | "kaori" | "yasuragi";
function exact(value: unknown, fields: string): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).sort().join("|") === fields;
}
/** An immutable, explicit operator import receipt is separate from signed source identity. */
export async function approvedKclMigrationImport(root: string, module: Module, receiptSha: string, exportSha: string) {
  if (!HASH.test(receiptSha) || !HASH.test(exportSha)) return false;
  const workspace = fileWorkspace(root);
  const pending = await workspace.read(`migration/${module}-${receiptSha}.pending.json`, 20_000);
  const completed = await workspace.read(`migration/${module}-${receiptSha}.receipt.json`, 20_000);
  if (!pending || !completed) return false;
  let start: unknown, end: unknown;
  try { start = JSON.parse(pending.bytes.toString("utf8")); end = JSON.parse(completed.bytes.toString("utf8")); }
  catch { return false; }
  if (!exact(start, "backupSha|format|module|receiptSha|sourceExportSha|startedAt") ||
      !exact(end, "backupSha|completedAt|format|module|receiptSha|sourceExportSha") ||
      start.format !== "kcl.migration-attempt.v1" || end.format !== "kcl.migration-import.v1" ||
      start.module !== module || end.module !== module || start.receiptSha !== receiptSha || end.receiptSha !== receiptSha ||
      start.sourceExportSha !== exportSha || end.sourceExportSha !== exportSha ||
      typeof start.backupSha !== "string" || !HASH.test(start.backupSha) || end.backupSha !== start.backupSha ||
      typeof start.startedAt !== "string" || !Number.isFinite(Date.parse(start.startedAt)) ||
      typeof end.completedAt !== "string" || !Number.isFinite(Date.parse(end.completedAt))) return false;
  return Date.parse(end.completedAt) >= Date.parse(start.startedAt);
}
