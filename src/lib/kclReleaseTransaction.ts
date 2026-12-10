import "server-only";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { lstat, mkdir, open, readFile, realpath, rename, unlink } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { fileWorkspace } from "./kclWorkspace";
import { verifyKclCandidate, verifyKclGitReleaseBoundary, type KclModuleProjection } from "./kclReleaseCandidate";
import { advanceKclReleaseJournal, readKclReleaseJournal } from "./kclReleaseJournal";

const run = promisify(execFile);
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
async function git(repo: string, ...args: string[]) {
  const { stdout } = await run("git", ["-C", repo, ...args], { encoding: "utf8", maxBuffer: 8_000_000, timeout: 15_000 });
  return stdout;
}
async function gitBytes(repo: string, ...args: string[]) {
  const { stdout } = await run("git", ["-C", repo, ...args], { encoding: "buffer", maxBuffer: 30_000_000, timeout: 15_000 });
  return stdout as Buffer;
}
async function safeTarget(repo: string, relative: string) {
  if (!/^(?:data|public)\/content\/[A-Za-z0-9_./-]+$/.test(relative) || relative.split("/").includes(".."))
    throw new Error("Unsafe KCL release path");
  const base = resolve(repo);
  if ((await realpath(base)).toLowerCase() !== base.toLowerCase()) throw new Error("Unsafe KCL repo root");
  let target = base;
  for (const component of relative.split("/")) {
    target = join(target, component);
    try { if ((await lstat(target)).isSymbolicLink()) throw new Error("KCL release symlink or junction forbidden"); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  }
  if (!target.startsWith(base + sep)) throw new Error("Unsafe KCL release path");
  return target;
}
async function existing(repo: string, path: string) {
  const target = await safeTarget(repo, path);
  try { return await readFile(target); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
}
async function atomicWrite(repo: string, path: string, bytes: Buffer) {
  const target = await safeTarget(repo, path);
  await mkdir(dirname(target), { recursive: true });
  await safeTarget(repo, path);
  const temp = `${target}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`;
  const handle = await open(temp, "wx");
  try { await handle.writeFile(bytes); await handle.sync(); }
  finally { await handle.close(); }
  try { await rename(temp, target); }
  finally { await unlink(temp).catch(() => undefined); }
}
const same = (left: string[], right: string[]) => left.slice().sort().join("\0") === right.slice().sort().join("\0");

/** Local content commit only. The caller must be an authenticated, separately confirmed release action. */
export async function commitKclRelease(root: string, repo: string, candidateSha: string, remoteUrl: string,
  projectCurrent: () => Promise<readonly KclModuleProjection[]>, confirmed: boolean) {
  if (!confirmed) throw new Error("Explicit KCL local release commit confirmation required");
  const workspace = fileWorkspace(root, repo);
  return workspace.withReleaseLock(async () => {
    let journal = await readKclReleaseJournal(root, candidateSha, repo);
    if (journal.state === "local-committed") {
      if (!journal.commit || (await git(repo, "rev-parse", "HEAD")).trim() !== journal.commit) throw new Error("KCL local commit journal/HEAD mismatch");
      return { state: journal.state, commit: journal.commit, parent: journal.parent! };
    }
    if (journal.state !== "frozen") throw new Error("KCL release recovery required before another commit attempt");
    if (!journal.remoteUrl || journal.remoteUrl !== remoteUrl) throw new Error("KCL frozen remote identity mismatch");
    const frozen = journal.candidate;
    await verifyKclGitReleaseBoundary(repo, { branch: frozen.branch, head: frozen.head, remoteUrl });
    const projections = await projectCurrent();
    await verifyKclCandidate(repo, frozen, projections);
    const changed = frozen.files.filter(file => file.change !== "same").map(file => file.path);
    const removed = frozen.removed.map(file => file.path);
    const expectedPaths = [...changed, ...removed];
    if (!expectedPaths.length) throw new Error("KCL release candidate is a no-op");
    // Capture every previous byte outside the repo before any repo mutation.
    for (const file of [...frozen.files.filter(file => file.beforeSha256), ...frozen.removed]) {
      const before = await existing(repo, file.path);
      if (!before || sha(before) !== file.beforeSha256) throw new Error("KCL release base file changed");
      const key = `releases/objects/${file.beforeSha256}.bin`;
      const stored = await workspace.read(key, 20_000_000);
      if (!stored) await workspace.create(key, before);
      else if (stored.sha !== file.beforeSha256) throw new Error("KCL release backup object corrupt");
    }
    journal = await advanceKclReleaseJournal(root, repo, journal, { state: "applying", parent: frozen.head });
    try {
      for (const file of frozen.files.filter(file => file.change !== "same")) {
        const object = journal.files.find(item => item.path === file.path);
        if (!object || object.sha256 !== file.sha256) throw new Error("KCL release frozen object mismatch");
        await atomicWrite(repo, file.path, object.bytes);
      }
      for (const file of frozen.removed) await unlink(await safeTarget(repo, file.path));
      for (const file of frozen.files) {
        const actual = await existing(repo, file.path);
        if (!actual || sha(actual) !== file.sha256) throw new Error("KCL release applied bytes mismatch");
      }
      for (const file of frozen.removed) if (await existing(repo, file.path)) throw new Error("KCL release deletion mismatch");
      if ((await git(repo, "rev-parse", "HEAD")).trim() !== frozen.head) throw new Error("KCL release HEAD changed during application");
      await git(repo, "--literal-pathspecs", "add", "--", ...expectedPaths);
      const staged = (await git(repo, "diff", "--cached", "--name-only", "-z")).split("\0").filter(Boolean);
      if (!same(staged, expectedPaths)) throw new Error("KCL release index differs from exact candidate paths");
      for (const file of frozen.files.filter(file => file.change !== "same")) {
        const bytes = await gitBytes(repo, "show", `:${file.path}`);
        if (sha(bytes) !== file.sha256) throw new Error("KCL release staged bytes mismatch");
      }
      for (const file of frozen.removed) if ((await git(repo, "ls-files", "--", file.path)).trim()) throw new Error("KCL release staged deletion mismatch");
      await git(repo, "commit", "-m", `KCL content release ${candidateSha.slice(0, 12)}`);
      const commit = (await git(repo, "rev-parse", "HEAD")).trim();
      const parent = (await git(repo, "rev-parse", "HEAD^")).trim();
      const committed = (await git(repo, "diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD")).trim().split(/\r?\n/).filter(Boolean);
      if (parent !== frozen.head || !same(committed, expectedPaths)) throw new Error("KCL release commit identity uncertain");
      journal = await advanceKclReleaseJournal(root, repo, journal, { state: "local-committed", parent, commit });
      return { state: journal.state, commit, parent };
    } catch (error) {
      await advanceKclReleaseJournal(root, repo, journal, { state: "recovery-required", parent: frozen.head,
        recoveryReason: error instanceof Error ? error.message.slice(0, 300) : "unknown" }).catch(() => undefined);
      throw error;
    }
  });
}
