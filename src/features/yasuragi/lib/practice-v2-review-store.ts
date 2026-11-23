import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { get, list, put } from "@vercel/blob";
import { assertYasuragiPrivateBlobIsolation } from "./practice-blob-isolation";
import { V2_REVIEW_FORMAT, v2AttestationsComplete, type V2EditorialAttestations } from "./practice-v2-review";
import { HISTORY_PAGE_SIZE, blobHistoryCursor, localHistoryCursor, localHistoryPage, nextBlobHistoryCursor, type HistoryPage } from "./practice-history";

/** Independent immutable v2 receipt namespace. Never uses v1 approval or public release stores. */
const PREFIX = "yasuragi/practice-v2-reviews/";
const LOCAL = join(process.cwd(), "private", "yasuragi-practice-v2-reviews");
const ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
const SHA = /^[a-f0-9]{64}$/;
const MAX_RECEIPT_BYTES = 4096;
export type V2ReviewReceipt = {
  format: typeof V2_REVIEW_FORMAT;
  receiptId: string;
  draftId: string;
  scriptSha256: string;
  librarySha256: string;
  createdAt: string;
  kind: "editorial-signoff";
  attestations: V2EditorialAttestations;
};
const safe = (id: string): string => { if (!ID.test(id)) throw new Error("Érvénytelen v2 azonosító."); return id; };
const prefix = (draftId: string) => `${PREFIX}${safe(draftId).slice(0, -5)}/`;
const path = (draftId: string, receiptId: string) => `${prefix(draftId)}${safe(receiptId)}`;
const localPath = (draftId: string, receiptId: string) => join(LOCAL, safe(draftId).slice(0, -5), safe(receiptId));
function token(): string | null {
  const value = process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN;
  if (!value) {
    if (process.env.NODE_ENV === "production") throw new Error("A privát v2 jóváhagyási tár nincs konfigurálva.");
    return null;
  }
  assertYasuragiPrivateBlobIsolation(value);
  return value;
}
function parse(raw: string, draftId: string, receiptId: string): V2ReviewReceipt {
  if (Buffer.byteLength(raw, "utf8") > MAX_RECEIPT_BYTES) throw new Error("Túl nagy v2 jóváhagyási napló.");
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Sérült v2 jóváhagyás.");
  const receipt = value as Record<string, unknown>;
  const attestations = receipt.attestations;
  if (Object.keys(receipt).sort().join("|") !== "attestations|createdAt|draftId|format|kind|librarySha256|receiptId|scriptSha256" ||
      receipt.format !== V2_REVIEW_FORMAT || receipt.kind !== "editorial-signoff" ||
      receipt.receiptId !== receiptId || receipt.draftId !== draftId ||
      typeof receipt.createdAt !== "string" || !Number.isFinite(Date.parse(receipt.createdAt)) ||
      typeof receipt.scriptSha256 !== "string" || !SHA.test(receipt.scriptSha256) ||
      typeof receipt.librarySha256 !== "string" || !SHA.test(receipt.librarySha256) ||
      !attestations || typeof attestations !== "object" || Array.isArray(attestations) ||
      Object.keys(attestations).sort().join("|") !== "movementReviewed|previewChecked|scriptReviewed" ||
      !v2AttestationsComplete(attestations as V2EditorialAttestations)) throw new Error("Sérült v2 jóváhagyási napló.");
  return value as V2ReviewReceipt;
}
async function read(draftId: string, receiptId: string): Promise<V2ReviewReceipt | null> {
  const secret = token();
  if (secret) {
    const response = await get(path(draftId, receiptId), { access: "private", token: secret, useCache: false });
    if (!response) return null;
    if (response.statusCode !== 200 || !response.stream || response.blob?.pathname !== path(draftId, receiptId))
      throw new Error("A v2 jóváhagyás privát olvasása nem igazolható.");
    return parse(await new Response(response.stream).text(), draftId, receiptId);
  }
  try { return parse(await readFile(localPath(draftId, receiptId), "utf8"), draftId, receiptId); }
  catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT") return null; throw cause; }
}
export async function saveV2ReviewReceipt(
  draftId: string, scriptSha256: string, librarySha256: string, attestations: V2EditorialAttestations,
): Promise<V2ReviewReceipt> {
  safe(draftId);
  if (!SHA.test(scriptSha256) || !SHA.test(librarySha256) || !v2AttestationsComplete(attestations))
    throw new Error("Érvénytelen v2 jóváhagyási adat.");
  const now = Date.now();
  const receipt: V2ReviewReceipt = {
    format: V2_REVIEW_FORMAT, receiptId: `${now}-${randomUUID()}.json`, draftId,
    scriptSha256, librarySha256, createdAt: new Date(now).toISOString(),
    kind: "editorial-signoff", attestations: { ...attestations },
  };
  const contents = JSON.stringify(receipt);
  const secret = token();
  if (secret) {
    try {
      const written = await put(path(draftId, receipt.receiptId), contents, {
        access: "private", token: secret, allowOverwrite: false, contentType: "application/json", cacheControlMaxAge: 60,
      });
      if (written.pathname !== path(draftId, receipt.receiptId)) throw new Error("V2 receipt path mismatch");
    } catch { throw new Error("A v2 jóváhagyás kimenetele bizonytalan; ellenőrizd a naplót, ne ismételd automatikusan."); }
    const verified = await read(draftId, receipt.receiptId);
    if (!verified || verified.librarySha256 !== librarySha256 || verified.scriptSha256 !== scriptSha256)
      throw new Error("A v2 jóváhagyás visszaellenőrzése sikertelen; ne ismételd automatikusan.");
  } else {
    await mkdir(join(LOCAL, draftId.slice(0, -5)), { recursive: true });
    await writeFile(localPath(draftId, receipt.receiptId), contents, { encoding: "utf8", flag: "wx" });
  }
  return receipt;
}
export async function listV2ReviewReceipts(draftId: string, cursor: string | null = null): Promise<HistoryPage<V2ReviewReceipt>> {
  const location = prefix(draftId);
  const secret = token();
  let ids: string[];
  let nextCursor: string | null;
  if (secret) {
    const page = await list({ prefix: location, limit: HISTORY_PAGE_SIZE, token: secret, cursor: blobHistoryCursor(cursor) });
    ids = page.blobs.map(blob => blob.pathname.slice(location.length)).filter(id => ID.test(id));
    nextCursor = nextBlobHistoryCursor(page.hasMore, page.cursor);
  } else {
    const afterId = localHistoryCursor(cursor, ID);
    let all: string[];
    try { all = (await readdir(join(LOCAL, draftId.slice(0, -5)))).filter(id => ID.test(id)); }
    catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT") return { items: [], hasMore: false, nextCursor: null }; throw cause; }
    const page = localHistoryPage(all, afterId);
    ids = page.items;
    nextCursor = page.nextCursor;
  }
  const loaded = await Promise.all(ids.map(id => read(draftId, id)));
  return { items: loaded.filter((item): item is V2ReviewReceipt => item !== null), hasMore: nextCursor !== null, nextCursor };
}
export async function latestV2ReviewReceipt(draftId: string): Promise<V2ReviewReceipt | null> {
  const location = prefix(draftId);
  const secret = token();
  if (!secret) {
    let ids: string[];
    try { ids = (await readdir(join(LOCAL, draftId.slice(0, -5)))).filter(id => ID.test(id)); }
    catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT") return null; throw cause; }
    ids.sort(); return ids.length ? read(draftId, ids[ids.length - 1]) : null;
  }
  let cursor: string | undefined;
  let newest: string | null = null;
  const seen = new Set<string>();
  for (let page = 0; page < 1000; page++) {
    const result = await list({ prefix: location, token: secret, limit: 1000, cursor });
    for (const item of result.blobs) {
      const id = item.pathname.slice(location.length);
      if (ID.test(id) && (!newest || id > newest)) newest = id;
    }
    if (!result.hasMore) return newest ? read(draftId, newest) : null;
    if (!result.cursor || seen.has(result.cursor)) throw new Error("A v2 jóváhagyási napló lapozása elakadt.");
    seen.add(result.cursor); cursor = result.cursor;
  }
  throw new Error("A v2 jóváhagyási napló meghaladta az ellenőrizhető méretet.");
}
