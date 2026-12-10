import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";

const MAX_FILE = 50_000_000;
const MAX_TOTAL = 2_000_000_000;
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const safeName = /^[A-Za-z0-9_.-]+$/;
type Entry = { path: string; bytes: number; sha256: string };
type Manifest = { format: "kcl.workspace-backup.v1"; files: Entry[] };

function external(path: string, repo = process.cwd()) {
  if (!isAbsolute(path)) throw new Error("Workspace backup path must be absolute");
  const resolved = resolve(path), rel = relative(resolve(repo), resolved);
  if (!rel || rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
    throw new Error("Workspace backup path must be outside the repo");
  return resolved;
}
function separate(a: string, b: string) {
  if (a === b || a.startsWith(`${b}${sep}`) || b.startsWith(`${a}${sep}`)) throw new Error("Workspace and backup roots must be separate");
}
async function noRedirectedAncestors(path: string) {
  let current = resolve(path);
  const root = parse(current).root;
  while (true) {
    try {
      if (resolve(await realpath(current)) !== current)
        throw new Error("Workspace backup path redirects through a link or junction");
      return;
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    if (current === root) throw new Error("Workspace backup path has no real ancestor");
    current = dirname(current);
  }
}
async function absent(path: string) {
  try { await lstat(path); throw new Error("Backup or restore target already exists"); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
}
async function listFiles(root: string) {
  const found: string[] = [];
  async function visit(dir: string, parts: string[]) {
    const stat = await lstat(dir);
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Workspace backup symlink or invalid directory");
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (!safeName.test(entry.name) || entry.name === "." || entry.name === ".." || entry.name.endsWith(".lock") || entry.name.endsWith(".tmp"))
        throw new Error("Workspace has unsafe or unfinished file");
      const next = join(dir, entry.name), relativePath = [...parts, entry.name];
      if (entry.isSymbolicLink()) throw new Error("Workspace backup symlink forbidden");
      if (entry.isDirectory()) await visit(next, relativePath);
      else if (entry.isFile()) found.push(relativePath.join("/"));
      else throw new Error("Workspace backup unsupported file type");
    }
  }
  await visit(root, []);
  return found.sort();
}
function validManifest(value: unknown): value is Manifest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const doc = value as Record<string, unknown>;
  if (Object.keys(doc).sort().join("|") !== "files|format" || doc.format !== "kcl.workspace-backup.v1" || !Array.isArray(doc.files)) return false;
  const paths = new Set<string>();
  return doc.files.every((item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const row = item as Record<string, unknown>;
    if (Object.keys(row).sort().join("|") !== "bytes|path|sha256" || typeof row.path !== "string" ||
        !row.path.split("/").every(part => safeName.test(part) && part !== "." && part !== "..") || paths.has(row.path) ||
        !Number.isSafeInteger(row.bytes) || (row.bytes as number) < 0 || (row.bytes as number) > MAX_FILE ||
        typeof row.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(row.sha256)) return false;
    paths.add(row.path);
    return true;
  });
}

/** Makes an immutable, hash-inventoried copy. Rejects active locks and concurrent source changes. */
export async function createKclWorkspaceBackup(sourceRoot: string, backupRoot: string): Promise<Manifest> {
  const source = external(sourceRoot), target = external(backupRoot);
  separate(source, target);
  await noRedirectedAncestors(source);
  await noRedirectedAncestors(target);
  const sourceStat = await lstat(source);
  if (!sourceStat.isDirectory() || sourceStat.isSymbolicLink()) throw new Error("Invalid workspace root");
  await absent(target);
  const files = await listFiles(source);
  const staging = `${target}.${randomUUID()}.tmp`;
  await mkdir(staging, { recursive: false });
  try {
    await mkdir(join(staging, "files"));
    const inventory: Entry[] = [];
    let total = 0;
    for (const path of files) {
      const bytes = await readFile(join(source, ...path.split("/")));
      total += bytes.length;
      if (bytes.length > MAX_FILE || total > MAX_TOTAL) throw new Error("Workspace backup size limit exceeded");
      const destination = join(staging, "files", ...path.split("/"));
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, bytes, { flag: "wx" });
      inventory.push({ path, bytes: bytes.length, sha256: sha(bytes) });
    }
    if (JSON.stringify(await listFiles(source)) !== JSON.stringify(files)) throw new Error("Workspace changed during backup");
    for (const entry of inventory) if (sha(await readFile(join(source, ...entry.path.split("/")))) !== entry.sha256)
      throw new Error("Workspace changed during backup");
    const manifest: Manifest = { format: "kcl.workspace-backup.v1", files: inventory };
    const serialized = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    await writeFile(join(staging, "manifest.json"), serialized, { flag: "wx" });
    await writeFile(join(staging, "manifest.sha256"), sha(serialized), { flag: "wx" });
    await absent(target);
    await rename(staging, target);
    return manifest;
  } catch (error) { await rm(staging, { recursive: true, force: true }); throw error; }
}

/** Restores only into a new external root. A corrupt backup leaves no target directory. */
export async function restoreKclWorkspaceBackup(backupRoot: string, targetRoot: string): Promise<Manifest> {
  const backup = external(backupRoot), target = external(targetRoot);
  separate(backup, target);
  await noRedirectedAncestors(backup);
  await noRedirectedAncestors(target);
  await absent(target);
  const backupStat = await lstat(backup);
  if (!backupStat.isDirectory() || backupStat.isSymbolicLink()) throw new Error("Invalid backup root");
  const rootEntries = (await readdir(backup)).sort();
  if (JSON.stringify(rootEntries) !== JSON.stringify(["files", "manifest.json", "manifest.sha256"]))
    throw new Error("Backup root contains unexpected files");
  const manifestBytes = await readFile(join(backup, "manifest.json"));
  if (manifestBytes.length > 10_000_000 || sha(manifestBytes) !== (await readFile(join(backup, "manifest.sha256"), "utf8")).trim())
    throw new Error("Backup manifest integrity failure");
  const raw: unknown = JSON.parse(manifestBytes.toString("utf8"));
  if (!validManifest(raw)) throw new Error("Invalid backup manifest");
  const manifest = raw;
  const actual = await listFiles(join(backup, "files"));
  if (JSON.stringify(actual) !== JSON.stringify(manifest.files.map(item => item.path).sort())) throw new Error("Backup file inventory mismatch");
  const staging = `${target}.${randomUUID()}.tmp`;
  await mkdir(staging, { recursive: false });
  try {
    let total = 0;
    for (const entry of manifest.files) {
      const bytes = await readFile(join(backup, "files", ...entry.path.split("/")));
      total += bytes.length;
      if (bytes.length !== entry.bytes || sha(bytes) !== entry.sha256 || total > MAX_TOTAL) throw new Error("Backup file hash integrity failure");
      const destination = join(staging, ...entry.path.split("/"));
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, bytes, { flag: "wx" });
    }
    await absent(target);
    await rename(staging, target);
    return manifest;
  } catch (error) { await rm(staging, { recursive: true, force: true }); throw error; }
}
