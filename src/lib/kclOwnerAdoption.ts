import "server-only";
import { createHash, createPublicKey, verify } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileWorkspace } from "./kclWorkspace";

const hash = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
const hex = /^[a-f0-9]{64}$/;
const receiptKey = "adoption/first-release.json";
type Plan = { format: "kcl.owner-adoption-plan.v1"; sourceScope: "partial-checked-blob-backup";
  originalReportSha: string; workspaceBackupSha: string; shioriSha: string; kaoriSha: string;
  yasuragiSha: string; coverRegistrySha: string; v1Sha: string; books: number; poses: number;
  images: number; emptyCoverRegistry: true; emptyKaori: true; emptyActivePractices: true };
type Receipt = { format: "kcl.owner-adoption.v1"; plan: Plan; planSha: string; signature: string; approvedAt: string };

function external(path: string, repo = process.cwd()) {
  if (!isAbsolute(path)) throw new Error("Adoption evidence path must be absolute");
  const result = resolve(path), rel = relative(resolve(repo), result);
  if (!rel || rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)) throw new Error("Adoption evidence must be outside Git");
  return result;
}
async function safeFile(root: string, path: string, max = 50_000_000) {
  if (!path || path.split("/").some(part => !/^[A-Za-z0-9_.-]+$/.test(part) || part === "." || part === ".."))
    throw new Error("Unsafe adoption evidence path");
  let target = root;
  for (const part of path.split("/")) {
    target = join(target, part);
    if ((await lstat(target)).isSymbolicLink()) throw new Error("Adoption evidence symlink forbidden");
  }
  const bytes = await readFile(target);
  if (!bytes.length || bytes.length > max) throw new Error("Invalid adoption evidence file size");
  return bytes;
}

/** Verifies downloaded objects without claiming missing stores were exported. */
export async function inspectPartialBackup(root: string) {
  const base = external(root);
  const reportBytes = await safeFile(base, "REPORT.json", 100_000);
  const report = JSON.parse(reportBytes.toString("utf8"));
  const status = (await safeFile(base, "STATUS.txt", 10_000)).toString("utf8");
  if (report.format !== "kcl.raw-blob-backup-report.v1" || report.status !== "partial-downloaded-and-checked" ||
      report.completeScope !== false || report.releaseEligible !== false || !status.startsWith("PARTIAL"))
    throw new Error("Original backup is not an explicitly partial checked backup");
  const manifest = JSON.parse((await safeFile(base, "manifest.json", 1_000_000)).toString("utf8"));
  const main = JSON.parse((await safeFile(base, "main-manifest.json", 1_000_000)).toString("utf8"));
  if (manifest.format !== "kcl.raw-blob-backup.v1" || main.format !== "kcl.raw-blob-store-backup.v1" ||
      !Array.isArray(manifest.rows) || manifest.rows.length !== report.files ||
      JSON.stringify(manifest.rows) !== JSON.stringify(main.rows)) throw new Error("Original backup manifests differ");
  const seen = new Set<string>();
  let total = 0;
  for (const row of manifest.rows) {
    if (!row || typeof row.localFile !== "string" || seen.has(row.localFile) ||
        !Number.isSafeInteger(row.size) || row.size < 1 || row.size > 50_000_000 ||
        typeof row.sha256 !== "string" || !hex.test(row.sha256)) throw new Error("Invalid original backup entry");
    seen.add(row.localFile);
    const bytes = await safeFile(base, row.localFile);
    if (bytes.length !== row.size || hash(bytes) !== row.sha256) throw new Error("Original backup object mismatch");
    total += bytes.length;
  }
  if (total !== report.bytes) throw new Error("Original backup byte count mismatch");
  return { reportSha: hash(reportBytes), objects: seen.size, bytes: total };
}

export async function inspectWorkspaceBackup(root: string) {
  const base = external(root);
  const bytes = await safeFile(base, "manifest.json", 10_000_000);
  const digest = (await safeFile(base, "manifest.sha256", 100)).toString("utf8").trim();
  const manifest = JSON.parse(bytes.toString("utf8"));
  if (hash(bytes) !== digest || manifest.format !== "kcl.workspace-backup.v1" || !Array.isArray(manifest.files))
    throw new Error("Invalid workspace backup manifest");
  const seen = new Set<string>();
  for (const row of manifest.files) {
    if (!row || typeof row.path !== "string" || seen.has(row.path) || !hex.test(row.sha256) ||
        !Number.isSafeInteger(row.bytes) || row.bytes < 0) throw new Error("Invalid workspace backup file");
    seen.add(row.path);
    const saved = await safeFile(base, `files/${row.path}`);
    if (saved.length !== row.bytes || hash(saved) !== row.sha256) throw new Error("Workspace backup file mismatch");
  }
  return { manifestSha: digest, files: seen.size, fileHashes: new Map(manifest.files.map((row: {path:string;sha256:string}) => [row.path, row.sha256])) };
}

/** Dry adoption plan binds today's native workspace to both immutable backups. */
export async function planKclOwnerAdoption(workspaceRoot: string, originalBackup: string, workspaceBackup: string) {
  const root = external(workspaceRoot);
  const [original, backup] = await Promise.all([inspectPartialBackup(originalBackup), inspectWorkspaceBackup(workspaceBackup)]);
  const workspace = fileWorkspace(root);
  const paths = ["shiori/library.json", "kaori/catalog.v1.json", "yasuragi/poses.json",
    "private/spirit/cover-studio/v1/registry.json", "yasuragi/v1-migration.json"] as const;
  const current = await Promise.all(paths.map(path => workspace.read(path, 12_000_000)));
  if (current.some(value => !value)) throw new Error("First adoption native workspace is incomplete");
  for (let i = 0; i < paths.length; i++) if (backup.fileHashes.get(paths[i]) !== current[i]!.sha)
    throw new Error("Workspace changed since verified backup");
  const shiori = JSON.parse(current[0]!.bytes.toString("utf8"));
  const kaori = JSON.parse(current[1]!.bytes.toString("utf8"));
  const poses = JSON.parse(current[2]!.bytes.toString("utf8"));
  const registry = JSON.parse(current[3]!.bytes.toString("utf8"));
  const v1 = JSON.parse(current[4]!.bytes.toString("utf8"));
  const books = shiori.library?.books;
  const records = poses.poses;
  const coverActive = registry.activeRevisionByBook ?? registry.active ?? {};
  const kaoriEmpty = [kaori.editorial, kaori.published].every(group => group &&
    [group.teas, group.preparationProfiles, group.ingredients, group.methods].every(rows => Array.isArray(rows) && rows.length === 0));
  const accepted = await workspace.list("yasuragi/accepted-practices");
  if (!Array.isArray(books) || !Array.isArray(records) || Object.keys(coverActive).length || !kaoriEmpty ||
      (v1.expectedActiveIds?.length ?? -1) !== 0 || accepted.length !== 0)
    throw new Error("Owner-declared empty collections differ from the workspace");
  const imageRefs = records.flatMap((pose: {mannequin_front?:{asset_ref?:string};mannequin_angled?:{asset_ref?:string}}) =>
    [pose.mannequin_front?.asset_ref, pose.mannequin_angled?.asset_ref].filter(Boolean));
  const plan: Plan = { format: "kcl.owner-adoption-plan.v1", sourceScope: "partial-checked-blob-backup",
    originalReportSha: original.reportSha, workspaceBackupSha: backup.manifestSha,
    shioriSha: current[0]!.sha, kaoriSha: current[1]!.sha, yasuragiSha: current[2]!.sha,
    coverRegistrySha: current[3]!.sha, v1Sha: current[4]!.sha, books: books.length, poses: records.length,
    images: new Set(imageRefs).size, emptyCoverRegistry: true, emptyKaori: true, emptyActivePractices: true };
  if (original.objects !== 283 || backup.files !== 79 || plan.books !== 108 || plan.poses !== 88 || plan.images !== 73)
    throw new Error("First adoption inventory differs from the owner-reviewed checkpoint");
  return { plan, planSha: hash(JSON.stringify(plan)), backupFiles: backup.files, originalObjects: original.objects };
}

/** Runtime check: this separate owner decision never changes fixture source labels. */
export async function readKclOwnerAdoption(root: string) {
  const saved = await fileWorkspace(root).read(receiptKey, 10_000);
  if (!saved) return null;
  const receipt: Receipt = JSON.parse(saved.bytes.toString("utf8"));
  const key = process.env.KCL_OWNER_ADOPTION_PUBLIC_KEY;
  if (!key || !receipt || receipt.format !== "kcl.owner-adoption.v1" ||
      receipt.plan?.format !== "kcl.owner-adoption-plan.v1" || receipt.plan.sourceScope !== "partial-checked-blob-backup" ||
      receipt.planSha !== hash(JSON.stringify(receipt.plan)) ||
      receipt.plan.originalReportSha !== process.env.KCL_OWNER_ADOPTION_REPORT_SHA ||
      receipt.plan.workspaceBackupSha !== process.env.KCL_OWNER_ADOPTION_BACKUP_SHA ||
      receipt.plan.books !== 108 || receipt.plan.poses !== 88 || receipt.plan.images !== 73 ||
      !receipt.plan.emptyCoverRegistry || !receipt.plan.emptyKaori || !receipt.plan.emptyActivePractices ||
      !Number.isFinite(Date.parse(receipt.approvedAt))) return null;
  try {
    if (!verify(null, Buffer.from(receipt.planSha), createPublicKey(key), Buffer.from(receipt.signature, "base64"))) return null;
  } catch { return null; }
  return receipt.plan;
}

export const kclOwnerAdoptionReceiptKey = receiptKey;
