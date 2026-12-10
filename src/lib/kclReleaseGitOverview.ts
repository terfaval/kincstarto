import "server-only";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec = promisify(execFile);

/** Local observation only: no fetch, remote URL, ls-remote, index refresh or Git mutation. */
export async function readKclGitOverview(repo: string) {
  const git = async (...args: string[]) => (await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "-C", repo, ...args], {
    encoding: "utf8", timeout: 15_000, maxBuffer: 8_000_000,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" },
  })).stdout;
  const head = (await git("rev-parse", "HEAD")).trim();
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head)) throw new Error("Invalid Git HEAD");
  const branch = (await git("symbolic-ref", "--quiet", "--short", "HEAD").catch(() => "")).trim() || null;
  const status = (await git("status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames")).split("\0").filter(Boolean);
  const staged = status.filter(row => row[0] !== " " && !row.startsWith("??")).length;
  const unstaged = status.filter(row => row[1] !== " " && !row.startsWith("??")).length;
  const untracked = status.filter(row => row.startsWith("??")).length;
  let upstream: string | null = null, ahead: number | null = null, behind: number | null = null;
  if (branch) {
    try {
      upstream = (await git("rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}")).trim() || null;
      if (upstream) {
        const counts = (await git("rev-list", "--left-right", "--count", "HEAD...@{upstream}")).trim().split(/\s+/).map(Number);
        if (counts.length === 2 && counts.every(n => Number.isSafeInteger(n) && n >= 0)) [ahead, behind] = counts;
      }
    } catch { /* Missing or unusable cached upstream is not a clean/verified remote. */ }
  }
  if ((await git("rev-parse", "HEAD")).trim() !== head ||
    ((await git("symbolic-ref", "--quiet", "--short", "HEAD").catch(() => "")).trim() || null) !== branch) throw new Error("Git base changed during overview");
  const blockers: string[] = [];
  if (!branch) blockers.push("Nincs névvel rendelkező aktuális ág.");
  if (status.length) blockers.push("A munkafa vagy a staging index nem tiszta; a jelenlegi fejlesztési módosításokat külön kell rendezni.");
  if (!upstream || ahead === null || behind === null) blockers.push("A helyi upstream állapot nem ellenőrizhető.");
  else {
    if (upstream !== `origin/${branch}`) blockers.push("Az upstream nem az aktuális ág origin párja.");
    if (ahead > 0) blockers.push("Helyi, még ki nem küldött commitok vannak a gyorsítótárazott upstreamhez képest.");
    if (behind > 0) blockers.push("A helyi ág lemaradásban van a gyorsítótárazott upstreamhez képest.");
  }
  return { head, branch, staged, unstaged, untracked, upstream, ahead, behind, blockers };
}
