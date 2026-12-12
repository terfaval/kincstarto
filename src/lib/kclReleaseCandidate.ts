import "server-only";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";

const exec = promisify(execFile);
const digest = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");
export type KclModule = "shiori" | "yasuragi" | "kaori";
export type KclProjectedFile = { path: string; bytes: Buffer; sha256: string };
export type KclModuleProjection = { module: KclModule; readyForRelease: boolean; acceptedSha: string; files: KclProjectedFile[] };
const moduleRoots: Record<KclModule, string[]> = {
  shiori: ["data/content/shiori/", "public/content/shiori/"],
  yasuragi: ["data/content/yasuragi/", "public/content/yasuragi/"],
  kaori: ["data/content/kaori/", "public/content/kaori/"],
};
const shioriFile = /^(?:data\/content\/shiori\/(?:library|covers)\.json|public\/content\/shiori\/covers\/[a-f0-9]{64}\.(?:png|webp))$/;
const kaoriFile = /^data\/content\/kaori\/catalog\.json$/;
const yasuragiFile = /^(?:data\/content\/yasuragi\/(?:catalog\.json|poses\.json|v1\/catalog\.json|v[12]\/(?!catalog\.json$)[A-Za-z0-9][A-Za-z0-9_-]{0,79}\.json)|public\/content\/yasuragi\/(?:poses|covers|equipment)\/[a-f0-9]{64}\.(?:png|webp))$/;
const safePath = /^(?:data|public)\/content\/[a-z0-9_-]+\/[A-Za-z0-9_./-]+$/;
const hash = /^[a-f0-9]{64}$/;
const gitOid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
function allowed(module: KclModule, path: string) {
  return safePath.test(path) && !path.split("/").includes("..") && moduleRoots[module].some(root => path.startsWith(root)) &&
    (module !== "shiori" || shioriFile.test(path)) && (module !== "kaori" || kaoriFile.test(path)) &&
    (module !== "yasuragi" || yasuragiFile.test(path));
}
async function git(repo: string, ...args: string[]) {
  const { stdout } = await exec("git", ["-C", repo, ...args], { encoding: "utf8", maxBuffer: 8_000_000, timeout: 15_000 });
  return stdout;
}
async function optionalGit(repo: string, ...args: string[]) {
  try { return await git(repo, ...args); }
  catch (error) { if ((error as { code?: number }).code === 1) return ""; throw error; }
}
async function base(repo: string) {
  const head = (await git(repo, "rev-parse", "HEAD")).trim();
  const branch = (await git(repo, "symbolic-ref", "--quiet", "--short", "HEAD")).trim();
  if (!gitOid.test(head) || !branch || branch === "HEAD") throw new Error("KCL release requires a named Git branch");
  return { head, branch };
}
async function tracked(repo: string, module: KclModule) {
  const result = await git(repo, "ls-files", "-z", "--", ...moduleRoots[module]);
  return result.split("\0").filter(Boolean).map(path => path.replaceAll("\\", "/"));
}
async function safeRead(repo: string, path: string): Promise<Buffer | null> {
  let target = repo;
  for (const part of path.split("/")) {
    target = join(target, part);
    let stat;
    try { stat = await lstat(target); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
    if (stat.isSymbolicLink()) throw new Error("KCL candidate symlink or junction is forbidden");
  }
  return readFile(target);
}

/** Freeze selected complete module projections against one identified Git base. No repo write. */
export async function freezeKclCandidate(repo: string, projections: readonly KclModuleProjection[]) {
  if (!projections.length) throw new Error("No KCL module selected");
  const selected = new Set<KclModule>();
  const { head, branch } = await base(repo);
  const files: Array<{ module: KclModule; path: string; sha256: string; beforeSha256: string | null; bytes: number; change: "add" | "modify" | "same" }> = [];
  const removed: Array<{ module: KclModule; path: string; beforeSha256: string }> = [];
  for (const projection of projections) {
    if (selected.has(projection.module) || !projection.readyForRelease || !hash.test(projection.acceptedSha)) throw new Error("Invalid or unready KCL module projection");
    selected.add(projection.module);
    const seen = new Set<string>();
    for (const item of projection.files) {
      if (!allowed(projection.module, item.path) || seen.has(item.path) || digest(item.bytes) !== item.sha256) throw new Error("Invalid KCL projection file");
      seen.add(item.path);
      const existing = await safeRead(repo, item.path);
      files.push({ module: projection.module, path: item.path, sha256: item.sha256, beforeSha256: existing ? digest(existing) : null, bytes: item.bytes.length,
        change: existing ? digest(existing) === item.sha256 ? "same" : "modify" : "add" });
    }
    for (const path of await tracked(repo, projection.module)) if (!seen.has(path)) {
      if (!allowed(projection.module, path)) throw new Error("Unexpected tracked KCL module path");
      const current = await safeRead(repo, path);
      if (!current) throw new Error("Tracked KCL file is missing");
      removed.push({ module: projection.module, path, beforeSha256: digest(current) });
    }
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  removed.sort((a, b) => a.path.localeCompare(b.path));
  const modules = [...selected].sort();
  const sources = projections.map(item => ({ module: item.module, acceptedSha: item.acceptedSha })).sort((a, b) => a.module.localeCompare(b.module));
  const identity = { format: "kcl.release-candidate.v1", head, branch, modules, sources, files, removed };
  return { ...identity, candidateSha: digest(JSON.stringify(identity)) };
}

/** Reject stale source, base, branch, or changed tracked content before any future staging step. */
export async function verifyKclCandidate(repo: string, frozen: Awaited<ReturnType<typeof freezeKclCandidate>>, projections: readonly KclModuleProjection[]) {
  const fresh = await freezeKclCandidate(repo, projections);
  if (fresh.candidateSha !== frozen.candidateSha) throw new Error("KCL candidate is stale; create a new preview");
  const staged = (await git(repo, "diff", "--cached", "--name-only", "-z")).split("\0").filter(Boolean);
  if (staged.length) throw new Error("KCL release index is not empty");
  return fresh;
}

/** Read-only guard for a future, explicitly authorized Git transaction. */
export async function verifyKclGitReleaseBoundary(repo: string, expected: { branch: string; head: string; remoteUrl: string }) {
  if (!gitOid.test(expected.head) || !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(expected.branch) ||
      expected.branch.includes("..") || !expected.remoteUrl) throw new Error("Invalid KCL Git boundary expectation");
  const current = await base(repo);
  if (current.branch !== expected.branch || current.head !== expected.head) throw new Error("KCL Git branch or HEAD changed");
  const remoteUrl = (await git(repo, "remote", "get-url", "origin")).trim();
  if (remoteUrl !== expected.remoteUrl) throw new Error("KCL Git remote changed");
  const pushUrls = (await git(repo, "remote", "get-url", "--push", "--all", "origin")).trim().split(/\r?\n/).filter(Boolean);
  if (pushUrls.length !== 1 || pushUrls[0] !== remoteUrl) throw new Error("KCL Git push remote URL or target differs");
  if ((await optionalGit(repo, "config", "--get-regexp", "^url\\..*\\.(insteadof|pushinsteadof)$")).trim())
    throw new Error("KCL Git URL rewrite configuration is forbidden");
  if ((await optionalGit(repo, "config", "--get-all", "remote.origin.push")).trim() ||
      (await optionalGit(repo, "config", "--get-all", "remote.origin.mirror")).trim() === "true")
    throw new Error("KCL Git push refspec or mirror is forbidden");
  const upstream = (await git(repo, "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}")).trim();
  if (upstream !== `origin/${expected.branch}`) throw new Error("KCL Git upstream changed");
  const status = await git(repo, "status", "--porcelain=v1", "-z", "--untracked-files=all");
  if (status.length) throw new Error("KCL Git worktree or index is not clean");
  const outbound = Number((await git(repo, "rev-list", "--count", `${upstream}..HEAD`)).trim());
  if (!Number.isSafeInteger(outbound) || outbound !== 0) throw new Error("KCL Git outbound commits exist");
  const remote = (await git(repo, "ls-remote", "--heads", "origin", `refs/heads/${expected.branch}`)).trim().split(/\s+/)[0];
  if (remote !== expected.head) throw new Error("KCL Git remote tip differs from HEAD");
  return { ...current, remoteUrl, upstream, outbound };
}
