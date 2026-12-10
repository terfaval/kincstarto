import "server-only";
import { createHash } from "node:crypto";
import { fileWorkspace } from "./kclWorkspace";
import { freezeKclCandidate, verifyKclCandidate, type KclModuleProjection } from "./kclReleaseCandidate";

const SHA = /^[a-f0-9]{64}$/;
const digest = (value: Uint8Array | string) => createHash("sha256").update(value).digest("hex");
const journalKey = (sha: string) => { if (!SHA.test(sha)) throw new Error("Invalid release candidate ID"); return `releases/candidates/${sha}.json`; };
const objectKey = (sha: string) => { if (!SHA.test(sha)) throw new Error("Invalid release object hash"); return `releases/objects/${sha}.bin`; };
type Candidate = Awaited<ReturnType<typeof freezeKclCandidate>>;
type FrozenJournal = { format: "kcl.release-journal.v1"; state: "frozen"; createdAt: string;
  candidate: Candidate; objects: Array<{ path: string; sha256: string; bytes: number }> };

/** Durable candidate freeze is explicit; it writes only the external workspace, never the repo or Git index. */
export async function persistKclReleaseJournal(root: string, repo: string, projections: readonly KclModuleProjection[]) {
  const candidate = await freezeKclCandidate(repo, projections);
  await verifyKclCandidate(repo, candidate, projections);
  const workspace = fileWorkspace(root, repo);
  for (const entry of candidate.files) {
    const projected = projections.find(item => item.module === entry.module)?.files.find(item => item.path === entry.path);
    if (!projected || projected.bytes.length !== entry.bytes || digest(projected.bytes) !== entry.sha256)
      throw new Error("KCL frozen source bytes changed");
    const key = objectKey(entry.sha256);
    const existing = await workspace.read(key, 20_000_000);
    if (!existing) {
      try { await workspace.create(key, projected.bytes); }
      catch (error) {
        const competing = await workspace.read(key, 20_000_000);
        if (!competing || competing.sha !== entry.sha256) throw error;
      }
    } else if (existing.sha !== entry.sha256) throw new Error("KCL release object hash mismatch");
  }
  // A concurrent editor or source change must not be hidden by persisted bytes.
  await verifyKclCandidate(repo, candidate, projections);
  const record: FrozenJournal = { format: "kcl.release-journal.v1", state: "frozen", createdAt: new Date().toISOString(), candidate,
    objects: candidate.files.map(entry => ({ path: entry.path, sha256: entry.sha256, bytes: entry.bytes })) };
  await workspace.create(journalKey(candidate.candidateSha), Buffer.from(JSON.stringify(record)));
  return readKclReleaseJournal(root, candidate.candidateSha, repo);
}

/** Reopen after restart and verify the complete frozen byte set before any future Git transaction. */
export async function readKclReleaseJournal(root: string, candidateSha: string, repo = process.cwd()) {
  const workspace = fileWorkspace(root, repo);
  const stored = await workspace.read(journalKey(candidateSha), 5_000_000);
  if (!stored) throw new Error("KCL release journal missing");
  const record = JSON.parse(stored.bytes.toString("utf8")) as FrozenJournal;
  if (!record || Object.keys(record).sort().join("|") !== "candidate|createdAt|format|objects|state" ||
      record.format !== "kcl.release-journal.v1" || record.state !== "frozen" || !Number.isFinite(Date.parse(record.createdAt)) ||
      !record.candidate || !Array.isArray(record.objects) || record.objects.length !== record.candidate.files?.length ||
      record.candidate.candidateSha !== candidateSha) throw new Error("Invalid KCL release journal");
  const { candidateSha: recordedSha, ...identity } = record.candidate;
  if (digest(JSON.stringify(identity)) !== recordedSha) throw new Error("KCL release candidate hash mismatch");
  const files = [] as Array<{ path: string; bytes: Buffer; sha256: string }>;
  for (let index = 0; index < record.objects.length; index++) {
    const entry = record.objects[index], frozen = record.candidate.files[index];
    if (!entry || Object.keys(entry).sort().join("|") !== "bytes|path|sha256" ||
        entry.path !== frozen.path || entry.sha256 !== frozen.sha256 || entry.bytes !== frozen.bytes ||
        !SHA.test(entry.sha256)) throw new Error("Invalid KCL release object manifest");
    const object = await workspace.read(objectKey(entry.sha256), 20_000_000);
    if (!object || object.sha !== entry.sha256 || object.bytes.length !== entry.bytes) throw new Error("KCL release object missing or corrupt hash");
    files.push({ path: entry.path, bytes: object.bytes, sha256: entry.sha256 });
  }
  return { ...record, sha: stored.sha, files };
}
