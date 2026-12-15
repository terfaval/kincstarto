import "server-only";
import { createHash } from "node:crypto";
import { list } from "@vercel/blob";
import { assertYasuragiPrivateBlobIsolation } from "./practice-blob-isolation";
import { cloudDraftsEnabled } from "./kcl02-cloud-drafts";
import { CLOUD_PREFIX, MAX_SAVED_BYTES } from "./practice-v2-draft-store";

const ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
const sha = (value: string) => createHash("sha256").update(value).digest("hex");
export const MAX_CLOUD_INVENTORY = 2000;
export const INVENTORY_PAGE_SIZE = 20;

export function cloudPilotLimits(env: NodeJS.ProcessEnv = process.env) {
  const number = (name: string, fallback: number, ceiling: number) => {
    const raw = env[name];
    if (raw === undefined || raw === "") return fallback;
    if (!/^[1-9][0-9]*$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) > ceiling)
      throw new Error(`Érvénytelen ${name} konfiguráció.`);
    return Number(raw);
  };
  return {
    maxBytes: number("KCL02_YASURAGI_MAX_BYTES", 32 * 1024 * 1024, 1024 * 1024 * 1024),
    maxDrafts: number("KCL02_YASURAGI_MAX_DRAFTS", 64, MAX_CLOUD_INVENTORY),
  };
}

export function cloudPilotToken() {
  if (!cloudDraftsEnabled()) throw new Error("A Yasuragi felhőműhely ki van kapcsolva.");
  const token = process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error("A privát Yasuragi Blob-tároló nincs konfigurálva.");
  assertYasuragiPrivateBlobIsolation(token);
  return token;
}

export type CloudInventoryEntry = { draftId: string; pathname: string; size: number; etag: string };

/** Complete bounded inventory: quota and deletion must never rely on a partial listing. */
export async function readCloudPilotInventory() {
  const token = cloudPilotToken();
  const limits = cloudPilotLimits();
  const entries: CloudInventoryEntry[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await list({ prefix: CLOUD_PREFIX, limit: 1000, token, ...(cursor ? { cursor } : {}) });
    if (!Array.isArray(page.blobs)) throw new Error("A felhőleltár nem olvasható.");
    for (const blob of page.blobs) {
      if (!blob.pathname.startsWith(CLOUD_PREFIX)) throw new Error("A felhőleltár idegen prefixet tartalmaz.");
      const draftId = blob.pathname.slice(CLOUD_PREFIX.length);
      if (!ID.test(draftId) || !Number.isSafeInteger(blob.size) || blob.size < 1 || blob.size > MAX_SAVED_BYTES ||
          typeof blob.etag !== "string" || !blob.etag.trim()) throw new Error("A felhőleltár bizonytalan objektumot tartalmaz.");
      entries.push({ draftId, pathname: blob.pathname, size: blob.size, etag: blob.etag });
    }
    if (entries.length > MAX_CLOUD_INVENTORY) throw new Error("A felhőleltár meghaladja a pilot korlátját.");
    if (!page.hasMore) break;
    if (!page.cursor || page.cursor === cursor) throw new Error("A felhőleltár lapozása nem konzisztens.");
    cursor = page.cursor;
  }
  entries.sort((a, b) => a.draftId.localeCompare(b.draftId));
  if (new Set(entries.map(row => row.draftId)).size !== entries.length) throw new Error("A felhőleltár ismételt objektumot tartalmaz.");
  const bytes = entries.reduce((sum, row) => sum + row.size, 0);
  const revision = sha(JSON.stringify(entries));
  return { entries, count: entries.length, bytes, limits, revision };
}

export function cloudInventoryPage(inventory: Awaited<ReturnType<typeof readCloudPilotInventory>>, cursor: string | null) {
  const match = cursor === null ? null : /^inventory:([a-f0-9]{64}):([0-9]{13}-[0-9a-f-]{36}\.json)$/.exec(cursor);
  if (cursor !== null && !match) throw new Error("Érvénytelen leltárkurzor.");
  if (match && match[1] !== inventory.revision) throw new Error("A felhőleltár megváltozott; indítsd újra a lapozást.");
  const eligible = inventory.entries.filter(row => !match || row.draftId > match[2]);
  const items = eligible.slice(0, INVENTORY_PAGE_SIZE);
  return { count: inventory.count, bytes: inventory.bytes, limits: inventory.limits, items,
    nextCursor: eligible.length > items.length ? `inventory:${inventory.revision}:${items[items.length - 1].draftId}` : null };
}

/** A measured, best-effort pilot cap; concurrent serverless writers can race between list and put. */
export async function assertCloudPilotCapacity(nextBytes: number) {
  if (!Number.isSafeInteger(nextBytes) || nextBytes < 1 || nextBytes > MAX_SAVED_BYTES) throw new Error("Érvénytelen új tervezetméret.");
  const inventory = await readCloudPilotInventory();
  if (inventory.count >= inventory.limits.maxDrafts || inventory.bytes + nextBytes > inventory.limits.maxBytes)
    throw new Error("CLOUD_PILOT_QUOTA_REACHED");
  return inventory;
}
