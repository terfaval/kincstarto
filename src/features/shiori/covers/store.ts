import "server-only";
import { mkdir, readFile, open, rename, unlink } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { BlobNotFoundError, get, head, put } from "@vercel/blob";
import { requireShioriPrivateBlobToken } from "@/lib/shioriPrivateStoreConfig";
import { PREFIX, sha256 } from "./core.ts";
import { fileWorkspace, kclLocalRoot } from "@/lib/kclWorkspace";

export type Stored = { bytes: Buffer; etag: string };
export interface CoverStore {
  read(path: string, limit?: number): Promise<Stored | null>;
  create(path: string, bytes: Uint8Array, contentType?: string): Promise<Stored>;
  cas(path: string, expectedEtag: string, bytes: Uint8Array, contentType?: string): Promise<Stored>;
}
function safe(path: string) {
  if (!path.startsWith(PREFIX) || !/^[a-zA-Z0-9_./-]+$/.test(path) || path.includes("..")) throw new Error("Invalid private cover path");
  return path;
}
async function bounded(stream: ReadableStream<Uint8Array>, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = []; let size = 0;
  const reader = stream.getReader();
  try { while (true) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.length; if (size > limit) throw new Error("Cover object exceeds bound");
    chunks.push(Buffer.from(value));
  } } finally { reader.releaseLock(); }
  return Buffer.concat(chunks);
}
export function blobCoverStore(token = requireShioriPrivateBlobToken(), sdk = { get, head, put }): CoverStore {
  return {
    async read(input, limit = 20_000_000) {
      const path = safe(input);
      let metadata: Awaited<ReturnType<typeof head>>;
      try { metadata = await sdk.head(path, { token }); }
      catch (error) { if (error instanceof BlobNotFoundError) return null; throw error; }
      if (metadata.pathname !== path || metadata.size > limit) throw new Error("Private cover metadata invalid");
      const response = await sdk.get(path, { access: "private", token, useCache: false });
      if (!response?.stream || response.statusCode !== 200 || response.blob?.pathname !== path || response.blob.etag !== metadata.etag) throw new Error("Private cover read is not fresh");
      const bytes = await bounded(response.stream, limit);
      if (bytes.length !== metadata.size) throw new Error("Private cover size mismatch");
      const after = await sdk.head(path, { token });
      if (after.pathname !== path || after.etag !== metadata.etag || after.size !== metadata.size) throw new Error("Private cover read changed");
      return { bytes, etag: metadata.etag };
    },
    async create(input, bytes, contentType = "application/octet-stream") {
      const path = safe(input);
      const result = await sdk.put(path, Buffer.from(bytes), { access: "private", token, addRandomSuffix: false, allowOverwrite: false, contentType });
      if (result.pathname !== path) throw new Error("Private cover write uncertain");
      const confirmed = await this.read(path, bytes.length);
      if (!confirmed || confirmed.etag !== result.etag || sha256(confirmed.bytes) !== sha256(bytes)) throw new Error("Private cover write uncertain");
      return confirmed;
    },
    async cas(input, expectedEtag, bytes, contentType = "application/json") {
      const path = safe(input);
      if (!expectedEtag) throw new Error("Missing cover ETag");
      const result = await sdk.put(path, Buffer.from(bytes), { access: "private", token, addRandomSuffix: false, allowOverwrite: true, ifMatch: expectedEtag, contentType });
      if (result.pathname !== path || result.etag === expectedEtag) throw new Error("Private cover write uncertain");
      const confirmed = await this.read(path, bytes.length);
      if (!confirmed || confirmed.etag !== result.etag || sha256(confirmed.bytes) !== sha256(bytes)) throw new Error("Private cover write uncertain");
      return confirmed;
    },
  };
}

/** Explicit local development adapter. The lock makes CAS meaningful across processes. */
export function fileCoverStore(root: string): CoverStore {
  const base = resolve(root);
  const file = (input: string) => {
    const target = resolve(base, safe(input));
    if (!target.startsWith(base + sep)) throw new Error("Invalid local cover path");
    return target;
  };
  const read = async (input: string, limit = 20_000_000): Promise<Stored | null> => {
    try { const bytes = await readFile(file(input)); if (bytes.length > limit) throw new Error("Cover object exceeds bound"); return { bytes, etag: `"${sha256(bytes)}"` }; }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
  };
  return {
    read,
    async create(input, bytes) {
      const path = file(input); await mkdir(join(path, ".."), { recursive: true });
      const handle = await open(path, "wx"); try { await handle.writeFile(bytes); } finally { await handle.close(); }
      return (await read(input, bytes.length))!;
    },
    async cas(input, expectedEtag, bytes) {
      const path = file(input), lock = `${path}.lock`, tmp = `${path}.${randomUUID()}.tmp`;
      const handle = await open(lock, "wx").catch(() => { throw new Error("Cover registry conflict"); });
      try {
        const current = await read(input);
        if (!current || current.etag !== expectedEtag) throw new Error("Cover registry conflict");
        await mkdir(join(path, ".."), { recursive: true });
        await (await open(tmp, "wx")).close();
        const temp = await open(tmp, "w"); try { await temp.writeFile(bytes); } finally { await temp.close(); }
        await rename(tmp, path);
        return (await read(input, bytes.length))!;
      } finally { await handle.close(); await unlink(lock).catch(() => undefined); await unlink(tmp).catch(() => undefined); }
    },
  };
}
/** KCL local cover objects share the external workspace's atomic CAS and backup rules. */
export function workspaceCoverStore(root: string): CoverStore {
  const workspace = fileWorkspace(root);
  const key = (input: string) => `private/${safe(input)}`;
  const stored = (item: { bytes: Buffer; sha: string }) => ({ bytes: item.bytes, etag: `"${item.sha}"` });
  return {
    async read(input, limit = 20_000_000) {
      const item = await workspace.read(key(input), limit);
      return item ? stored(item) : null;
    },
    async create(input, bytes) { return stored(await workspace.create(key(input), bytes)); },
    async cas(input, expectedEtag, bytes) {
      if (!/^"[a-f0-9]{64}"$/.test(expectedEtag)) throw new Error("Invalid cover ETag");
      return stored(await workspace.cas(key(input), expectedEtag.slice(1, -1), bytes));
    },
  };
}
export function serverCoverStore(): CoverStore {
  const localRoot = kclLocalRoot();
  if (localRoot) return workspaceCoverStore(localRoot);
  if (process.env.KCL_SHIORI_REPO_READ === "1") throw new Error("KCL repo módban a szerkesztői borítótár nem érhető el.");
  if (process.env.NODE_ENV !== "production" && process.env.SHIORI_COVER_LOCAL_DIR) return fileCoverStore(process.env.SHIORI_COVER_LOCAL_DIR);
  return blobCoverStore();
}
export function coverEnabled() { return process.env.SHIORI_COVER_STUDIO_ENABLED === "1" || process.env.KCL_SHIORI_REPO_READ === "1"; }
export function requireCoverEnabled() { if (!coverEnabled()) throw new Error("A Borítóműhely nincs engedélyezve."); }
export async function saveImmutable(store: CoverStore, role: string, bytes: Uint8Array, extension: string, contentType: string) {
  const hash = sha256(bytes), path = `${PREFIX}assets/${role}/${hash}.${extension}`;
  const existing = await store.read(path, bytes.length);
  if (existing) { if (sha256(existing.bytes) !== hash) throw new Error("Corrupt immutable cover asset"); return { hash, path }; }
  try { await store.create(path, bytes, contentType); }
  catch { throw new Error("Immutable cover write uncertain; check status before retry"); }
  const confirmed = await store.read(path, bytes.length);
  if (!confirmed || sha256(confirmed.bytes) !== hash) throw new Error("Immutable cover write uncertain; check status before retry");
  return { hash, path };
}
