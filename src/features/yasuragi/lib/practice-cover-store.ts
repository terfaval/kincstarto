import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { get, put } from "@vercel/blob";
import { assertYasuragiPrivateBlobIsolation } from "./practice-blob-isolation";
import { inspectCoverBytes, parseCoverAssetId, MAX_YASURAGI_COVER_BYTES } from "./practice-cover-core";
import { fileWorkspace, kclLocalRoot } from "@/lib/kclWorkspace";

/** Separate namespace inside the existing, isolated PRIVATE v2 store. Never public Blob. */
const PREFIX = "yasuragi/cover-proposals/";
const LOCAL = join(process.cwd(), "private", "yasuragi-cover-proposals");

function token(): string | null {
  const value = process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN;
  if (!value) {
    if (process.env.NODE_ENV === "production") throw new Error("Yasuragi privát tár nincs beállítva.");
    return null;
  }
  assertYasuragiPrivateBlobIsolation(value);
  return value;
}
function path(assetId: string) {
  const parsed = parseCoverAssetId(assetId);
  if (!parsed) throw new Error("Érvénytelen borítóazonosító.");
  return `${PREFIX}${parsed.assetId}.${parsed.format}`;
}
async function boundedResponse(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_YASURAGI_COVER_BYTES) throw new Error("Túlméretezett tárolt borító.");
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

export async function readPrivateYasuragiCover(assetId: string, mode: "fresh" | "preview" = "fresh"): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const id = parseCoverAssetId(assetId);
  if (!id) throw new Error("Érvénytelen borítóazonosító.");
  const localRoot = kclLocalRoot();
  if (localRoot) {
    const stored = await fileWorkspace(localRoot).read(path(id.assetId), MAX_YASURAGI_COVER_BYTES);
    if (!stored) return null;
    const inspected = inspectCoverBytes(stored.bytes);
    if (inspected.assetId !== id.assetId) throw new Error("A borító tartalma nem egyezik az azonosítójával.");
    return { bytes: stored.bytes, contentType: inspected.contentType };
  }
  const secret = token();
  let bytes: Uint8Array;
  if (secret) {
    const response = await get(path(id.assetId), { access: "private", token: secret, useCache: mode === "preview" });
    if (!response) return null;
    if (response.statusCode !== 200 || !response.stream || response.blob?.pathname !== path(id.assetId)) throw new Error("A borító nem olvasható biztonságosan.");
    bytes = await boundedResponse(response.stream);
  } else {
    try { bytes = await readFile(join(LOCAL, `${id.assetId}.${id.format}`)); }
    catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT") return null; throw cause; }
  }
  const inspected = inspectCoverBytes(bytes);
  if (inspected.assetId !== id.assetId) throw new Error("A borító tartalma nem egyezik az azonosítójával.");
  return { bytes, contentType: inspected.contentType };
}

/** Immutably add image bytes. Upload alone does not attach it to any v2 draft. */
export async function savePrivateYasuragiCover(bytes: Uint8Array) {
  const inspected = inspectCoverBytes(bytes);
  const localRoot = kclLocalRoot();
  if (localRoot) {
    const workspace = fileWorkspace(localRoot);
    const key = path(inspected.assetId);
    const existing = await workspace.read(key, MAX_YASURAGI_COVER_BYTES);
    if (existing && existing.sha !== inspected.assetId.slice(3, 67)) throw new Error("A borító hash-azonossága sérült.");
    if (!existing) await workspace.create(key, bytes);
    const confirmed = await readPrivateYasuragiCover(inspected.assetId);
    if (!confirmed) throw new Error("A helyi borító mentése nem ellenőrizhető.");
    return inspected;
  }
  const secret = token();
  if (secret) {
    const existing = await get(path(inspected.assetId), { access: "private", token: secret, useCache: false });
    if (!existing) {
      try {
        const result = await put(path(inspected.assetId), Buffer.from(bytes), {
          token: secret, access: "private", allowOverwrite: false,
          contentType: inspected.contentType, cacheControlMaxAge: 60,
        });
        if (result.pathname !== path(inspected.assetId)) throw new Error("Blob path mismatch");
      } catch { throw new Error("A borító mentésének kimenetele bizonytalan. Ellenőrizd az assetet; ne töltsd fel automatikusan újra."); }
    }
  } else {
    await mkdir(LOCAL, { recursive: true });
    try { await writeFile(join(LOCAL, `${inspected.assetId}.${inspected.format}`), bytes, { flag: "wx" }); }
    catch (cause) { if ((cause as NodeJS.ErrnoException).code !== "EEXIST") throw cause; }
  }
  const confirmed = await readPrivateYasuragiCover(inspected.assetId);
  if (!confirmed) throw new Error("A borító mentése nem ellenőrizhető.");
  return inspected;
}
