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
// Bound local Git calls; allow substantially more time for large network transfers.
const gitTimeout = (command: string) => command === "push" ? 180_000 : command === "ls-remote" || command === "commit" || command === "--literal-pathspecs" ? 60_000 : 15_000;
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
async function git(repo: string, ...args: string[]) {
  const { stdout } = await run("git", ["-C", repo, ...args], { encoding: "utf8", maxBuffer: 8_000_000, timeout: gitTimeout(args[0]) });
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
  projectCurrent: () => Promise<readonly KclModuleProjection[]>, confirmed: boolean,
  options?: { beforeGitCommit?: () => Promise<void>; afterGitCommit?: () => Promise<void> }) {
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
      if (options?.beforeGitCommit) await options.beforeGitCommit();
      await git(repo, "commit", "-m", `KCL content release ${candidateSha.slice(0, 12)}`);
      const commit = (await git(repo, "rev-parse", "HEAD")).trim();
      const parent = (await git(repo, "rev-parse", "HEAD^")).trim();
      const committed = (await git(repo, "diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD")).trim().split(/\r?\n/).filter(Boolean);
      if (parent !== frozen.head || !same(committed, expectedPaths)) throw new Error("KCL release commit identity uncertain");
      if (options?.afterGitCommit) await options.afterGitCommit();
      journal = await advanceKclReleaseJournal(root, repo, journal, { state: "local-committed", parent, commit });
      return { state: journal.state, commit, parent };
    } catch (error) {
      await advanceKclReleaseJournal(root, repo, journal, { state: "recovery-required", parent: frozen.head,
        recoveryReason: error instanceof Error ? error.message.slice(0, 300) : "unknown" }).catch(() => undefined);
      throw error;
    }
  });
}

/** Recover a interrupted local commit only when every touched byte is either the frozen before or after image. */
export async function recoverKclRelease(root: string, repo: string, candidateSha: string, confirmed: boolean) {
  if (!confirmed) throw new Error("Explicit KCL release recovery confirmation required");
  const workspace = fileWorkspace(root, repo);
  return workspace.withReleaseLock(async () => {
    const journal = await readKclReleaseJournal(root, candidateSha, repo);
    if (journal.state === "recovered" || journal.state === "local-committed") return { state: journal.state, commit: journal.commit ?? null };
    if (journal.state !== "applying" && journal.state !== "recovery-required") throw new Error("KCL release has no interrupted operation");
    const frozen = journal.candidate;
    if ((await git(repo, "symbolic-ref", "--quiet", "--short", "HEAD")).trim() !== frozen.branch ||
        (await git(repo, "remote", "get-url", "origin")).trim() !== journal.remoteUrl)
      throw new Error("KCL release recovery branch or remote changed");
    const expectedPaths = [...frozen.files.filter(file => file.change !== "same").map(file => file.path), ...frozen.removed.map(file => file.path)];
    const head = (await git(repo, "rev-parse", "HEAD")).trim();
    if (head !== frozen.head) {
      const parent = (await git(repo, "rev-parse", "HEAD^")).trim();
      const message = (await git(repo, "log", "-1", "--format=%s")).trim();
      const committed = (await git(repo, "diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD")).trim().split(/\r?\n/).filter(Boolean);
      if (parent !== frozen.head || message !== `KCL content release ${candidateSha.slice(0, 12)}` || !same(committed, expectedPaths) ||
          (await git(repo, "status", "--porcelain=v1", "--untracked-files=all")).trim()) throw new Error("KCL release recovery found foreign commit or worktree change");
      for (const file of frozen.files) if (sha((await existing(repo, file.path)) ?? Buffer.alloc(0)) !== file.sha256)
        throw new Error("KCL release committed bytes mismatch");
      for (const file of frozen.removed) if (await existing(repo, file.path)) throw new Error("KCL release committed deletion mismatch");
      await advanceKclReleaseJournal(root, repo, journal, { state: "local-committed", parent, commit: head });
      return { state: "local-committed" as const, commit: head };
    }
    const staged = (await git(repo, "diff", "--cached", "--name-only", "-z")).split("\0").filter(Boolean);
    const dirty = (await git(repo, "diff", "--name-only", "-z")).split("\0").filter(Boolean);
    const untracked = (await git(repo, "ls-files", "--others", "--exclude-standard", "-z")).split("\0").filter(Boolean);
    if ([...staged, ...dirty, ...untracked].some(path => !expectedPaths.includes(path))) throw new Error("KCL release recovery found foreign worktree path");
    for (const path of staged) {
      const file = frozen.files.find(item => item.path === path);
      if (file) {
        if (sha(await gitBytes(repo, "show", `:${path}`)) !== file.sha256) throw new Error("KCL release recovery found foreign staged bytes");
      } else if ((await git(repo, "ls-files", "--", path)).trim()) throw new Error("KCL release recovery found foreign staged deletion");
    }
    for (const file of frozen.files.filter(file => file.change !== "same")) {
      const bytes = await existing(repo, file.path);
      const actual = bytes ? sha(bytes) : null;
      if (actual !== file.sha256 && actual !== file.beforeSha256) throw new Error("KCL release recovery found unexpected foreign file bytes");
    }
    for (const file of frozen.removed) {
      const bytes = await existing(repo, file.path);
      if (bytes && sha(bytes) !== file.beforeSha256) throw new Error("KCL release recovery found unexpected foreign deleted bytes");
    }
    // At this point every path has proven ownership. Restore the exact base bytes; never use reset --hard or clean.
    for (const file of frozen.files.filter(file => file.change !== "same")) {
      const current = await existing(repo, file.path);
      if (!current || sha(current) !== file.sha256) continue;
      if (file.beforeSha256) {
        const old = await workspace.read(`releases/objects/${file.beforeSha256}.bin`, 20_000_000);
        if (!old || old.sha !== file.beforeSha256) throw new Error("KCL release recovery backup missing");
        await atomicWrite(repo, file.path, old.bytes);
      } else await unlink(await safeTarget(repo, file.path));
    }
    for (const file of frozen.removed) {
      if (await existing(repo, file.path)) continue;
      const old = await workspace.read(`releases/objects/${file.beforeSha256}.bin`, 20_000_000);
      if (!old || old.sha !== file.beforeSha256) throw new Error("KCL release recovery backup missing");
      await atomicWrite(repo, file.path, old.bytes);
    }
    if (staged.length) await git(repo, "--literal-pathspecs", "restore", "--staged", "--", ...staged);
    if ((await git(repo, "status", "--porcelain=v1", "--untracked-files=all")).trim() ||
        (await git(repo, "rev-parse", "HEAD")).trim() !== frozen.head) throw new Error("KCL release recovery outcome uncertain");
    await advanceKclReleaseJournal(root, repo, journal, { state: "recovered", parent: frozen.head });
    return { state: "recovered" as const, commit: null };
  });
}

async function optionalGit(repo: string, ...args: string[]) {
  try { return await git(repo, ...args); }
  catch (error) { if ((error as { code?: number }).code === 1) return ""; throw error; }
}
async function remoteTip(repo: string, branch: string) {
  const raw = (await git(repo, "ls-remote", "--heads", "origin", `refs/heads/${branch}`)).trim();
  const fields = raw.split(/\s+/);
  if (fields.length !== 2 || fields[1] !== `refs/heads/${branch}` || !/^[a-f0-9]{40,64}$/.test(fields[0]))
    throw new Error("KCL remote tip cannot be verified");
  return fields[0];
}
type ReleaseJournal = Awaited<ReturnType<typeof readKclReleaseJournal>>;
async function verifyRemoteIdentity(repo: string, remoteUrl: string) {
  if (/^https?:\/\//i.test(remoteUrl)) {
    const url = new URL(remoteUrl);
    if (url.username || url.password || url.search || url.hash) throw new Error("KCL push remote URL contains forbidden credentials or parameters");
  }
  const fetchUrl = (await git(repo, "remote", "get-url", "origin")).trim();
  const pushUrls = (await git(repo, "remote", "get-url", "--push", "--all", "origin")).trim().split(/\r?\n/).filter(Boolean);
  if (fetchUrl !== remoteUrl || pushUrls.length !== 1 || pushUrls[0] !== remoteUrl) throw new Error("KCL push remote target changed");
  if ((await optionalGit(repo, "config", "--get-regexp", "^url\\..*\\.(insteadof|pushinsteadof)$")).trim() ||
      (await optionalGit(repo, "config", "--get-all", "remote.origin.push")).trim() ||
      (await optionalGit(repo, "config", "--get-all", "remote.origin.mirror")).trim() === "true")
    throw new Error("KCL push rewrite, refspec or mirror forbidden");
}
async function verifyPushIdentity(repo: string, journal: ReleaseJournal) {
  const { candidate, commit, remoteUrl } = journal;
  if (!commit || !remoteUrl) throw new Error("KCL push journal lacks exact commit or remote");
  if ((await git(repo, "symbolic-ref", "--quiet", "--short", "HEAD")).trim() !== candidate.branch ||
      (await git(repo, "rev-parse", "HEAD")).trim() !== commit ||
      (await git(repo, "rev-parse", "HEAD^")).trim() !== candidate.head) throw new Error("KCL push branch, commit or parent changed");
  if ((await git(repo, "status", "--porcelain=v1", "--untracked-files=all")).trim()) throw new Error("KCL push worktree or index is not clean");
  await verifyRemoteIdentity(repo, remoteUrl);
}

/** Readback proves the immutable release commit, not the current worktree.
 * Later local code commits must not prevent acknowledging an already sent release.
 * The stricter HEAD/index/outbound checks above still apply to every actual push. */
async function verifyReadbackIdentity(repo: string, journal: ReleaseJournal) {
  const { candidate, commit, remoteUrl } = journal;
  if (!commit || !remoteUrl || journal.parent !== candidate.head) throw new Error("KCL readback lacks exact release identity");
  await verifyRemoteIdentity(repo, remoteUrl);
  if ((await git(repo, "symbolic-ref", "--quiet", "--short", "HEAD")).trim() !== candidate.branch)
    throw new Error("KCL readback branch changed");
  await git(repo, "merge-base", "--is-ancestor", commit, "HEAD");
  const parents = (await git(repo, "rev-list", "--parents", "-n", "1", commit)).trim().split(/\s+/);
  const message = (await git(repo, "show", "-s", "--format=%s", commit)).trim();
  const expectedPaths = [...candidate.files.filter(file => file.change !== "same").map(file => file.path), ...candidate.removed.map(file => file.path)];
  const changedPaths = (await git(repo, "diff-tree", "--no-commit-id", "--no-renames", "--name-only", "-r", "-z", commit)).split("\0").filter(Boolean);
  if (parents.length !== 2 || parents[0] !== commit || parents[1] !== candidate.head || message !== `KCL content release ${candidate.candidateSha.slice(0, 12)}` || !same(changedPaths, expectedPaths))
    throw new Error("KCL readback commit identity mismatch");
  for (const file of candidate.files) {
    if (sha(await gitBytes(repo, "show", `${commit}:${file.path}`)) !== file.sha256) throw new Error("KCL readback committed bytes mismatch");
  }
  for (const file of candidate.removed) {
    if ((await git(repo, "--literal-pathspecs", "ls-tree", "-r", "--name-only", commit, "--", file.path)).trim()) throw new Error("KCL readback deletion mismatch");
  }
}
async function verifyPushBoundary(repo: string, journal: Awaited<ReturnType<typeof readKclReleaseJournal>>) {
  await verifyPushIdentity(repo, journal);
  const { candidate } = journal;
  const upstream = (await git(repo, "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}")).trim();
  if (upstream !== `origin/${candidate.branch}`) throw new Error("KCL push upstream changed");
  const outbound = Number((await git(repo, "rev-list", "--count", `${upstream}..HEAD`)).trim());
  if (outbound !== 1) throw new Error("KCL push requires exactly one outbound commit");
  if (await remoteTip(repo, candidate.branch) !== candidate.head) throw new Error("KCL push remote tip changed");
}

/** Push only the one previously confirmed content commit. No deploy or source activation follows. */
export async function pushKclRelease(root: string, repo: string, candidateSha: string, confirmed: boolean,
  options?: { afterPushBeforeReadback?: () => Promise<void> }) {
  if (!confirmed) throw new Error("Explicit KCL push confirmation required");
  const workspace = fileWorkspace(root, repo);
  return workspace.withReleaseLock(async () => {
    let journal = await readKclReleaseJournal(root, candidateSha, repo);
    if (journal.state === "pushed") return { state: journal.state, commit: journal.commit! };
    if (journal.state !== "local-committed" && journal.state !== "push-failed") throw new Error("KCL push journal is not ready; reconcile uncertain result first");
    await verifyPushBoundary(repo, journal);
    journal = await advanceKclReleaseJournal(root, repo, journal, { state: "push-pending", parent: journal.parent, commit: journal.commit });
    let pushError: unknown = null;
    try { await git(repo, "push", "origin", `${journal.commit}:refs/heads/${journal.candidate.branch}`); }
    catch (error) { pushError = error; }
    if (options?.afterPushBeforeReadback) await options.afterPushBeforeReadback();
    await verifyPushIdentity(repo, journal);
    let tip: string;
    try { tip = await remoteTip(repo, journal.candidate.branch); }
    catch { throw new Error("KCL push outcome uncertain; read back the remote before any retry"); }
    if (tip === journal.commit) {
      journal = await advanceKclReleaseJournal(root, repo, journal, { state: "pushed", parent: journal.parent, commit: journal.commit });
      return { state: journal.state, commit: journal.commit! };
    }
    if (tip === journal.candidate.head) {
      await advanceKclReleaseJournal(root, repo, journal, { state: "push-failed", parent: journal.parent, commit: journal.commit });
      throw new Error(pushError ? "KCL push rejected; local commit preserved" : "KCL push did not advance remote; local commit preserved");
    }
    throw new Error("KCL push remote diverged; local commit preserved, manual reconciliation required");
  });
}

/** Pending or failed pushes are read back only; this function never retries a network write. */
export async function reconcileKclPush(root: string, repo: string, candidateSha: string) {
  const workspace = fileWorkspace(root, repo);
  return workspace.withReleaseLock(async () => {
    const journal = await readKclReleaseJournal(root, candidateSha, repo);
    if (journal.state === "pushed" && journal.commit) return { state: journal.state, commit: journal.commit };
    if ((journal.state !== "push-pending" && journal.state !== "push-failed") || !journal.commit) throw new Error("KCL push has no uncertain result");
    await verifyReadbackIdentity(repo, journal);
    const tip = await remoteTip(repo, journal.candidate.branch);
    if (tip !== journal.commit && tip !== journal.candidate.head) throw new Error("KCL push remote diverged; manual reconciliation required");
    const state = tip === journal.commit ? "pushed" : "push-failed";
    if (state !== journal.state) await advanceKclReleaseJournal(root, repo, journal, { state, parent: journal.parent, commit: journal.commit });
    return { state, commit: journal.commit, remoteTip: tip };
  });
}
