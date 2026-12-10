import "server-only";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileWorkspace } from "./kclWorkspace";
import { verifyKclGitReleaseBoundary, type KclModule, type KclModuleProjection } from "./kclReleaseCandidate";
import { persistKclReleaseJournal, readKclReleaseJournal } from "./kclReleaseJournal";

const run = promisify(execFile);
const hash = (value: Uint8Array | string) => createHash("sha256").update(value).digest("hex");
const modules = new Set<KclModule>(["shiori", "yasuragi", "kaori"]);
async function git(repo: string, ...args: string[]) {
  return (await run("git", ["-C", repo, ...args], { encoding: "utf8", timeout: 15_000 })).stdout.trim();
}

/** Prepare a forward release from the exact pre-release bytes, leaving editorial data untouched. */
export async function prepareKclRollback(root: string, repo: string, sourceCandidateSha: string,
  selected: readonly KclModule[]) {
  const projections = await readKclRollbackProjections(root, repo, sourceCandidateSha, selected);
  const source = await readKclReleaseJournal(root, sourceCandidateSha, repo);
  if (await git(repo, "rev-parse", "HEAD") !== source.commit)
    throw new Error("KCL rollback source is not current HEAD");
  await verifyKclGitReleaseBoundary(repo, { branch: source.candidate.branch, head: source.commit!, remoteUrl: source.remoteUrl! });
  const journal = await persistKclReleaseJournal(root, repo, projections,
    { remoteUrl: source.remoteUrl!, rollbackOf: sourceCandidateSha });
  return { journal, projections };
}

/** Rebuild rollback source after restart; commit still verifies this exact projection against its frozen SHA. */
export async function readKclRollbackProjections(root: string, repo: string, sourceCandidateSha: string,
  selected: readonly KclModule[]) {
  if (!selected.length || selected.some(module => !modules.has(module)) || new Set(selected).size !== selected.length)
    throw new Error("Invalid KCL rollback module selection");
  const source = await readKclReleaseJournal(root, sourceCandidateSha, repo);
  if (source.state !== "pushed" || !source.commit || !source.remoteUrl ||
      selected.some(module => !source.candidate.modules.includes(module)))
    throw new Error("KCL rollback requires a pushed source release and selected modules");
  const workspace = fileWorkspace(root, repo);
  const projections: KclModuleProjection[] = [];
  for (const module of selected) {
    const originals = [
      ...source.candidate.files.filter(file => file.module === module && file.beforeSha256),
      ...source.candidate.removed.filter(file => file.module === module),
    ];
    const files: KclModuleProjection["files"] = [];
    for (const original of originals) {
      const oldHash = original.beforeSha256!;
      const object = await workspace.read(`releases/objects/${oldHash}.bin`, 20_000_000);
      if (!object || object.sha !== oldHash || hash(object.bytes) !== oldHash)
        throw new Error("KCL rollback original object missing or corrupt");
      files.push({ path: original.path, bytes: object.bytes, sha256: oldHash });
    }
    files.sort((a, b) => a.path.localeCompare(b.path));
    projections.push({ module, readyForRelease: true,
      acceptedSha: hash(JSON.stringify({ rollbackOf: sourceCandidateSha, module,
        originals: files.map(file => [file.path, file.sha256]) })), files });
  }
  return projections;
}
