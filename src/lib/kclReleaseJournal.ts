import "server-only";
import { createHash } from "node:crypto";
import { fileWorkspace } from "./kclWorkspace";
import { freezeKclCandidate, verifyKclCandidate, type KclModuleProjection } from "./kclReleaseCandidate";

const SHA = /^[a-f0-9]{64}$/;
const digest = (value: Uint8Array | string) => createHash("sha256").update(value).digest("hex");
const journalKey = (sha: string) => { if (!SHA.test(sha)) throw new Error("Invalid release candidate ID"); return `releases/candidates/${sha}.json`; };
const objectKey = (sha: string) => { if (!SHA.test(sha)) throw new Error("Invalid release object hash"); return `releases/objects/${sha}.bin`; };
type Candidate = Awaited<ReturnType<typeof freezeKclCandidate>>;
type JournalState = "frozen" | "applying" | "local-committed" | "recovery-required" | "recovered" | "push-pending" | "push-failed" | "pushed";
type Journal = { format: "kcl.release-journal.v1"; state: JournalState; createdAt: string;
  candidate: Candidate; objects: Array<{ path: string; sha256: string; bytes: number }>;
  remoteUrl?: string; rollbackOf?: string; parent?: string; commit?: string; recoveryReason?: string };

/** Durable candidate freeze is explicit; it writes only the external workspace, never the repo or Git index. */
export async function persistKclReleaseJournal(root: string, repo: string, projections: readonly KclModuleProjection[], options?: { remoteUrl: string; rollbackOf?: string }) {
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
  if (options && (!options.remoteUrl || options.remoteUrl.length > 2000)) throw new Error("Invalid release remote identity");
  if (options?.rollbackOf !== undefined && !SHA.test(options.rollbackOf)) throw new Error("Invalid KCL rollback source");
  const record: Journal = { format: "kcl.release-journal.v1", state: "frozen", createdAt: new Date().toISOString(), candidate,
    objects: candidate.files.map(entry => ({ path: entry.path, sha256: entry.sha256, bytes: entry.bytes })),
    ...(options ? { remoteUrl: options.remoteUrl, ...(options.rollbackOf ? { rollbackOf: options.rollbackOf } : {}) } : {}) };
  await workspace.create(journalKey(candidate.candidateSha), Buffer.from(JSON.stringify(record)));
  return readKclReleaseJournal(root, candidate.candidateSha, repo);
}

/** Reopen after restart and verify the complete frozen byte set before any future Git transaction. */
export async function readKclReleaseJournal(root: string, candidateSha: string, repo = process.cwd()) {
  const workspace = fileWorkspace(root, repo);
  const stored = await workspace.read(journalKey(candidateSha), 5_000_000);
  if (!stored) throw new Error("KCL release journal missing");
  const record = JSON.parse(stored.bytes.toString("utf8")) as Journal;
  const keys = Object.keys(record ?? {});
  if (!record || keys.some(key => !["candidate", "createdAt", "format", "objects", "state", "remoteUrl", "rollbackOf", "parent", "commit", "recoveryReason"].includes(key)) ||
      !["candidate", "createdAt", "format", "objects", "state"].every(key => keys.includes(key)) ||
      record.format !== "kcl.release-journal.v1" || !["frozen", "applying", "local-committed", "recovery-required", "recovered", "push-pending", "push-failed", "pushed"].includes(record.state) ||
      (record.remoteUrl !== undefined && (typeof record.remoteUrl !== "string" || !record.remoteUrl || record.remoteUrl.length > 2000)) ||
      (record.rollbackOf !== undefined && (typeof record.rollbackOf !== "string" || !SHA.test(record.rollbackOf))) ||
      (record.parent !== undefined && !/^[a-f0-9]{40,64}$/.test(record.parent)) ||
      (record.commit !== undefined && !/^[a-f0-9]{40,64}$/.test(record.commit)) ||
      !Number.isFinite(Date.parse(record.createdAt)) ||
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

/** CAS records the operation before file or Git mutations; a restart never guesses whether to retry. */
export async function advanceKclReleaseJournal(root: string, repo: string, current: Awaited<ReturnType<typeof readKclReleaseJournal>>,
  next: Pick<Journal, "state" | "parent" | "commit" | "recoveryReason">) {
  const allowed = current.state === "frozen" && next.state === "applying" && next.parent === current.candidate.head && !next.commit ||
    current.state === "applying" && next.state === "local-committed" && !!next.commit && next.parent === current.parent ||
    current.state === "applying" && next.state === "recovery-required" && !!next.recoveryReason ||
    (current.state === "applying" || current.state === "recovery-required") && next.state === "recovered" && next.parent === current.candidate.head ||
    current.state === "recovery-required" && next.state === "local-committed" && !!next.commit && next.parent === current.parent ||
    (current.state === "local-committed" || current.state === "push-failed") && next.state === "push-pending" && next.commit === current.commit ||
    current.state === "push-pending" && (next.state === "pushed" || next.state === "push-failed") && next.commit === current.commit ||
    current.state === "push-failed" && next.state === "pushed" && !!current.commit && next.commit === current.commit && next.parent === current.parent;
  if (!allowed) throw new Error("Invalid KCL release journal transition");
  const { sha, files, ...record } = current;
  const updated: Journal = { ...record, state: next.state,
    ...(next.parent ? { parent: next.parent } : {}), ...(next.commit ? { commit: next.commit } : {}),
    ...(next.recoveryReason ? { recoveryReason: next.recoveryReason } : {}) };
  await fileWorkspace(root, repo).cas(journalKey(current.candidate.candidateSha), sha, Buffer.from(JSON.stringify(updated)));
  return readKclReleaseJournal(root, current.candidate.candidateSha, repo);
}

/** Read-only navigation index. No frozen asset bytes are opened here; the existing
 * GET/transaction paths still verify the complete journal when a candidate is opened. */
export async function listKclReleaseHistory(root: string, repo = process.cwd()) {
  const workspace = fileWorkspace(root, repo);
  const names = (await workspace.list("releases/candidates")).filter(name => /^[a-f0-9]{64}\.json$/.test(name));
  // Avoid unbounded work on the normal overview. The exact-ID diagnostic remains available.
  if (names.length > 100) return { entries: [], omitted: names.length, limited: true };
  const entries: Array<{ candidateSha: string; createdAt: string; state: JournalState; modules: string[] }> = [];
  let omitted = 0;
  for (const name of names) {
    try {
      const candidateSha = name.slice(0, -5);
      const stored = await workspace.read(journalKey(candidateSha), 5_000_000);
      if (!stored) throw new Error("Missing release journal");
      const record = JSON.parse(stored.bytes.toString("utf8")) as Journal;
      if (!record || record.format !== "kcl.release-journal.v1" || !Number.isFinite(Date.parse(record.createdAt)) ||
          !["frozen", "applying", "local-committed", "recovery-required", "recovered", "push-pending", "push-failed", "pushed"].includes(record.state) ||
          !record.candidate || record.candidate.candidateSha !== candidateSha || !Array.isArray(record.candidate.modules) ||
          !record.candidate.modules.length || record.candidate.modules.some(module => !["shiori", "yasuragi", "kaori"].includes(module)) ||
          new Set(record.candidate.modules).size !== record.candidate.modules.length) throw new Error("Invalid release summary");
      const { candidateSha: hash, ...identity } = record.candidate;
      if (digest(JSON.stringify(identity)) !== hash) throw new Error("Invalid release identity");
      entries.push({ candidateSha, createdAt: record.createdAt, state: record.state, modules: record.candidate.modules });
    } catch { omitted++; }
  }
  entries.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.candidateSha.localeCompare(b.candidateSha));
  return { entries: entries.slice(0, 20), omitted: omitted + Math.max(0, entries.length - 20), limited: false };
}
