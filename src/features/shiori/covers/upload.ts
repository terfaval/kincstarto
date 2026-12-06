import "server-only";
import { randomUUID, createHash } from "node:crypto";
import { mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PREFIX, SHA, sha256 } from "./core.ts";
import { parseStrictJson } from "./package.ts";
import { findPreflight, readPreflight, preflightResult, type LiveCatalog, type Preflight } from "./workflow.ts";
import type { CoverStore } from "./store.ts";

export const MAX_CHUNK = 2 * 1024 * 1024;
export const MAX_UPLOAD = 260_000_000;
const MAX_AGE = 24 * 60 * 60 * 1000;
type Chunk = { index: number; bytes: number; sha256: string };
type Session = { version: 1; id: string; createdAt: string; totalBytes: number; zipSha: string; chunks: Chunk[]; state: "open" | "cancelled" | "preflight"; preflightId?: string };
const sessionPath = (id: string) => `${PREFIX}uploads/${id}/session.json`;
const chunkPath = (id: string, index: number) => `${PREFIX}uploads/${id}/chunks/${String(index).padStart(4, "0")}.bin`;
function validId(id: string) { if (!/^[a-f0-9]{32}$/.test(id)) throw new Error("Érvénytelen upload session ID."); }
export class UploadSessionMissing extends Error { constructor() { super("Upload session nem található."); } }
export const sessionExpired = (session: Session) => Date.now() - Date.parse(session.createdAt) > MAX_AGE;
export async function readSession(store: CoverStore, id: string) {
  validId(id); const saved = await store.read(sessionPath(id), 100_000); if (!saved) throw new UploadSessionMissing();
  const session = parseStrictJson(saved.bytes) as Session;
  if (session.version !== 1 || session.id !== id || !Array.isArray(session.chunks) || typeof session.zipSha !== "string" || !SHA.test(session.zipSha) || !Number.isFinite(Date.parse(session.createdAt)) || !Number.isSafeInteger(session.totalBytes) || session.totalBytes < 22 || session.totalBytes > MAX_UPLOAD || !["open", "cancelled", "preflight"].includes(session.state)) throw new Error("Sérült upload session.");
  let received = 0;
  for (const [index, chunk] of session.chunks.entries()) {
    if (!chunk || chunk.index !== index || !Number.isSafeInteger(chunk.bytes) || chunk.bytes < 1 || chunk.bytes > MAX_CHUNK || typeof chunk.sha256 !== "string" || !SHA.test(chunk.sha256)) throw new Error("Sérült upload chunk nyilvántartás.");
    received += chunk.bytes;
  }
  if (received > session.totalBytes || (session.state === "preflight" && (received !== session.totalBytes || typeof session.preflightId !== "string" || !/^[a-f0-9]{32}$/.test(session.preflightId)))) throw new Error("Sérült upload session állapot.");
  return { session, etag: saved.etag };
}
function assertOpen(session: Session) { if (session.state !== "open" || sessionExpired(session)) throw new Error("Az upload session lezárt vagy lejárt."); }
export async function createUpload(store: CoverStore, totalBytes: number, zipSha: string) {
  if (!Number.isSafeInteger(totalBytes) || totalBytes < 22 || totalBytes > MAX_UPLOAD || !SHA.test(zipSha)) throw new Error("Érvénytelen ZIP méret vagy hash.");
  const session: Session = { version: 1, id: randomUUID().replaceAll("-", ""), createdAt: new Date().toISOString(), totalBytes, zipSha, chunks: [], state: "open" };
  await store.create(sessionPath(session.id), Buffer.from(JSON.stringify(session)), "application/json");
  return session;
}
export async function putChunk(store: CoverStore, id: string, index: number, offset: number, expectedSha: string, bytes: Uint8Array) {
  const { session, etag } = await readSession(store, id); assertOpen(session);
  if (!Number.isSafeInteger(index) || index < 0 || !Number.isSafeInteger(offset) || offset < 0 || bytes.length < 1 || bytes.length > MAX_CHUNK || !SHA.test(expectedSha) || sha256(bytes) !== expectedSha) throw new Error("Érvénytelen chunk méret, offset vagy SHA.");
  const prior = session.chunks[index];
  if (prior) {
    if (prior.bytes !== bytes.length || prior.sha256 !== expectedSha || offset !== session.chunks.slice(0, index).reduce((sum, c) => sum + c.bytes, 0)) throw new Error("Azonos index más tartalommal.");
    const stored = await store.read(chunkPath(id, index), MAX_CHUNK); if (!stored || sha256(stored.bytes) !== expectedSha) throw new Error("Chunk újrapróbálás nem igazolható.");
    return { index, replay: true, received: session.chunks.reduce((sum, c) => sum + c.bytes, 0) };
  }
  const current = session.chunks.reduce((sum, c) => sum + c.bytes, 0);
  if (index !== session.chunks.length || offset !== current || current + bytes.length > session.totalBytes) throw new Error("Chunk sorrend vagy offset konfliktus.");
  const path = chunkPath(id, index);
  const verify = async () => {
    const stored = await store.read(path, MAX_CHUNK);
    if (!stored) return false;
    if (stored.bytes.length !== bytes.length || sha256(stored.bytes) !== expectedSha) throw new Error("Azonos index más tartalommal.");
    return true;
  };
  if (!(await verify())) {
    try { await store.create(path, bytes, "application/octet-stream"); }
    catch (error) { if (!(await verify())) throw error; }
  }
  const next = { ...session, chunks: [...session.chunks, { index, bytes: bytes.length, sha256: expectedSha }] };
  try { await store.cas(sessionPath(id), etag, Buffer.from(JSON.stringify(next)), "application/json"); }
  catch (error) {
    const fresh = (await readSession(store, id)).session; assertOpen(fresh);
    const committed = fresh.chunks[index];
    if (!committed || committed.bytes !== bytes.length || committed.sha256 !== expectedSha || offset !== fresh.chunks.slice(0, index).reduce((sum, c) => sum + c.bytes, 0) || !(await verify())) throw error;
    return { index, replay: true, received: fresh.chunks.reduce((sum, c) => sum + c.bytes, 0) };
  }
  return { index, replay: false, received: current + bytes.length };
}
export async function cancelUpload(store: CoverStore, id: string) {
  const { session, etag } = await readSession(store, id); assertOpen(session);
  await store.cas(sessionPath(id), etag, Buffer.from(JSON.stringify({ ...session, state: "cancelled" })), "application/json");
}
export async function completeUpload(store: CoverStore, live: LiveCatalog, id: string): Promise<Preflight> {
  const { session, etag } = await readSession(store, id);
  if (session.state === "preflight" && session.preflightId) {
    const saved = await readPreflight(store, session.preflightId);
    if (saved.resultSha !== session.zipSha) throw new Error("Preflight hash conflict");
    return saved;
  }
  assertOpen(session);
  if (session.chunks.reduce((sum, c) => sum + c.bytes, 0) !== session.totalBytes) throw new Error("Hiányzó ZIP chunk.");
  const finish = async (preflight: Preflight) => {
    if (preflight.resultSha !== session.zipSha) throw new Error("Preflight hash conflict");
    try { await store.cas(sessionPath(id), etag, Buffer.from(JSON.stringify({ ...session, state: "preflight", preflightId: preflight.id })), "application/json"); }
    catch (error) {
      const fresh = (await readSession(store, id)).session;
      if (fresh.state !== "preflight" || fresh.preflightId !== preflight.id || fresh.zipSha !== session.zipSha) throw error;
    }
    return preflight;
  };
  const existing = await findPreflight(store, id);
  if (existing) return finish(existing);
  const dir = await mkdtemp(join(tmpdir(), "shiori-cover-")), path = join(dir, "result.zip");
  try {
    const file = await open(path, "wx"), hash = createHash("sha256");
    try { for (const chunk of session.chunks) {
      const stored = await store.read(chunkPath(id, chunk.index), MAX_CHUNK);
      if (!stored || stored.bytes.length !== chunk.bytes || sha256(stored.bytes) !== chunk.sha256) throw new Error(`Hiányzó vagy sérült chunk: ${chunk.index}`);
      await file.writeFile(stored.bytes); hash.update(stored.bytes);
    } } finally { await file.close(); }
    const actual = hash.digest("hex"); if (actual !== session.zipSha) throw new Error("Result ZIP SHA eltérés.");
    return await finish(await preflightResult(store, live, path, actual, id));
  } finally { await rm(dir, { recursive: true, force: true }); }
}
