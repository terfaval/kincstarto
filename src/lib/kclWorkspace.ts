import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, open, readFile, readdir, realpath, rename, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";

const sha = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
const objectPath = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_.-]+)+$/;
const digest = /^[a-f0-9]{64}$/;
const yasuragiScope = new AsyncLocalStorage<{ root: string; active: boolean }>();
type KclRoom = "shiori" | "kaori" | "yasuragi";

/** One source decision shared by public routes and local adapters. Mixed modes fail closed. */
export function kclSourceMode(room: KclRoom, env: NodeJS.ProcessEnv = process.env): "local" | "repo" | "gradual" | "legacy" {
  const local = env.KCL_LOCAL_MODE === "1";
  const repo = [env.KCL_SHIORI_REPO_READ, env.KCL_KAORI_REPO_READ, env.KCL_YASURAGI_REPO_READ].some(value => value === "1");
  const gradual = env.KCL_YASURAGI_GRADUAL_READ === "1";
  if (local && (repo || gradual) || gradual && env.KCL_YASURAGI_REPO_READ === "1")
    throw new Error("KCL source modes cannot be combined: conflict");
  if (local && env.NODE_ENV === "production") throw new Error("KCL local mode is disabled in production");
  if (local && !env.KCL_WORKSPACE_DIR) throw new Error("KCL_WORKSPACE_DIR is required");
  if (local) return "local";
  if (room === "shiori" && env.KCL_SHIORI_REPO_READ === "1" || room === "kaori" && env.KCL_KAORI_REPO_READ === "1" ||
      room === "yasuragi" && env.KCL_YASURAGI_REPO_READ === "1") return "repo";
  return room === "yasuragi" && gradual ? "gradual" : "legacy";
}

function outsideRepo(root: string, repo: string) {
  if (!isAbsolute(root)) throw new Error("KCL_WORKSPACE_DIR must be absolute");
  const resolved = resolve(root), rel = relative(resolve(repo), resolved);
  if (!rel || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))) throw new Error("KCL workspace must be outside the repo");
  return resolved;
}

/** Enabling the local editor requires both flags; a production server cannot open it. */
export function kclLocalRoot(env: NodeJS.ProcessEnv = process.env, repo = process.cwd()): string | null {
  if (kclSourceMode("yasuragi", env) !== "local") return null;
  return outsideRepo(env.KCL_WORKSPACE_DIR!, repo);
}

export function fileWorkspace(root: string, repo = process.cwd()) {
  const base = outsideRepo(root, repo);
  const safe = (key: string) => {
    if (!objectPath.test(key) || key.split("/").some(part => part === "." || part === "..")) throw new Error("Invalid workspace path");
    const target = resolve(base, ...key.split("/"));
    if (!target.startsWith(base + sep)) throw new Error("Invalid workspace path");
    return target;
  };
  async function noLinks(target: string) {
    const realBase = await realpath(base);
    if (realBase !== base) throw new Error("Workspace root must not be a symlink");
    let path = base;
    for (const part of relative(base, target).split(sep)) {
      path = resolve(path, part);
      try { if ((await lstat(path)).isSymbolicLink()) throw new Error("Workspace symlink is forbidden"); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    }
  }
  async function read(key: string, limit = 30_000_000) {
    const target = safe(key);
    await noLinks(target);
    try {
      const bytes = await readFile(target);
      if (bytes.length > limit) throw new Error("Workspace object exceeds bound");
      return { bytes, sha: sha(bytes) };
    } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
  }
  async function list(prefix: string): Promise<string[]> {
    const target = safe(`${prefix}/entry`);
    const dir = resolve(target, "..");
    await noLinks(dir);
    try { return (await readdir(dir, { withFileTypes: true })).filter(entry => entry.isFile()).map(entry => entry.name); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
  }
  async function locked<T>(key: string, task: (target: string) => Promise<T>) {
    const target = safe(key);
    await mkdir(resolve(target, ".."), { recursive: true });
    await noLinks(target);
    const lock = `${target}.lock`;
    const handle = await open(lock, "wx").catch(() => { throw new Error("Workspace write conflict or recovery required"); });
    try { return await task(target); }
    finally { await handle.close(); await unlink(lock).catch(() => undefined); }
  }
  async function withYasuragiLock<T>(task: () => Promise<T>): Promise<T> {
    const current = yasuragiScope.getStore();
    if (current?.root === base && current.active) return task();
    return locked("yasuragi/snapshot-guard.json", async () => {
      const scope = { root: base, active: true };
      return yasuragiScope.run(scope, async () => {
        try { return await task(); }
        finally { scope.active = false; }
      });
    });
  }
  async function withReleaseLock<T>(task: () => Promise<T>): Promise<T> {
    return locked("releases/transaction.json", async () => task());
  }
  function writeBoundary<T>(key: string, task: () => Promise<T>): Promise<T> {
    return key.startsWith("yasuragi/") ? withYasuragiLock(task) : task();
  }
  async function temporary(target: string, bytes: Uint8Array) {
    const path = `${target}.${randomUUID()}.tmp`;
    const handle = await open(path, "wx");
    try { await handle.writeFile(bytes); await handle.sync(); }
    finally { await handle.close(); }
    return path;
  }
  function backupKey(key: string, hash: string) { return `backups/${sha(key)}/${hash}.bin`; }
  async function readBackup(key: string, hash: string) {
    safe(key);
    if (!digest.test(hash)) throw new Error("Invalid backup hash");
    const stored = await read(backupKey(key, hash));
    if (!stored || stored.sha !== hash) throw new Error("Workspace backup missing or corrupt");
    return stored.bytes;
  }
  async function create(key: string, bytes: Uint8Array) {
    return writeBoundary(key, () => locked(key, async target => {
      if (await read(key)) throw new Error("Workspace object already exists");
      const temp = await temporary(target, bytes);
      try { await (await import("node:fs/promises")).link(temp, target); }
      finally { await unlink(temp).catch(() => undefined); }
      const after = await read(key, bytes.length);
      if (!after || after.sha !== sha(bytes)) throw new Error("Workspace create outcome uncertain");
      return after;
    }));
  }
  async function cas(key: string, expectedSha: string, bytes: Uint8Array) {
    if (!digest.test(expectedSha)) throw new Error("Invalid expected revision");
    return writeBoundary(key, () => locked(key, async target => {
      const current = await read(key);
      if (!current || current.sha !== expectedSha) throw new Error("Workspace revision conflict");
      const backup = backupKey(key, current.sha);
      if (!(await read(backup))) await create(backup, current.bytes);
      await readBackup(key, current.sha);
      const temp = await temporary(target, bytes);
      try { await rename(temp, target); }
      finally { await unlink(temp).catch(() => undefined); }
      const after = await read(key, bytes.length);
      if (!after || after.sha !== sha(bytes)) throw new Error("Workspace write outcome uncertain");
      return { ...after, backupSha: current.sha };
    }));
  }
  return { read, list, create, cas, readBackup, withYasuragiLock, withReleaseLock };
}
