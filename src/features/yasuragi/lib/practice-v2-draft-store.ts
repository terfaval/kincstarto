import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { get, list, put } from "@vercel/blob";
import { assertYasuragiPrivateBlobIsolation } from "./practice-blob-isolation";
import { HISTORY_PAGE_SIZE, blobHistoryCursor, localHistoryCursor, localHistoryPage, nextBlobHistoryCursor, type HistoryPage } from "./practice-history";
import { inspectPracticeV2 } from "./practice-v2-validator";
import type { V2Practice } from "./practice-v2-types";
import { fileWorkspace, kclLocalRoot } from "@/lib/kclWorkspace";
import { cloudDraftsEnabled, cloudDraftsRequired } from "./kcl02-cloud-drafts";

/** Y1c: independent v2 immutable drafts. Never read or write the v1 draft/release prefix. */
const PREFIX = "yasuragi/practice-v2-drafts/";
const CLOUD_PREFIX = "kcl02/yasuragi/practice-v2-drafts/v1/";
const LOCAL_DIR = join(process.cwd(), "private", "yasuragi-practice-v2-drafts");
const ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
const SHA = /^[a-f0-9]{64}$/;
const MAX_SAVED_BYTES = 700_000;

export type SavedPracticeV2Draft = {
  draftId: string;
  createdAt: string;
  sha256: string;
  script: V2Practice;
};
export type PracticeV2DraftSummary = {
  draftId: string;
  createdAt: string;
  sha256: string;
  practiceId: string;
  title: string;
  version: string;
  nodeCount: number;
  typicalDurationSec: number;
  /** Editorial catalogue metadata; never an assertion of public availability. */
  coverAssetId?: string;
  featuredPoseIds: string[];
};

function token(): string | null {
  const value = process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN;
  if (!value) {
    if (process.env.NODE_ENV === "production") throw new Error("Yasuragi privát Blob-tároló nincs konfigurálva.");
    return null;
  }
  assertYasuragiPrivateBlobIsolation(value);
  return value;
}
function name(id: string): string {
  if (!ID.test(id)) throw new Error("Érvénytelen v2 tervezetazonosító.");
  return id;
}
function digest(script: V2Practice): string {
  return createHash("sha256").update(JSON.stringify(script)).digest("hex");
}
function parseSaved(raw: string, id: string): SavedPracticeV2Draft {
  if (Buffer.byteLength(raw, "utf8") > MAX_SAVED_BYTES) throw new Error("Túlméretezett tárolt tervezet.");
  const candidate: unknown = JSON.parse(raw);
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) throw new Error("Sérült v2 tervezet.");
  const item = candidate as Record<string, unknown>;
  if (Object.keys(item).sort().join("|") !== "createdAt|draftId|script|sha256" ||
      item.draftId !== id || typeof item.createdAt !== "string" || !Number.isFinite(Date.parse(item.createdAt)) ||
      typeof item.sha256 !== "string" || !SHA.test(item.sha256)) throw new Error("Sérült v2 tervezet metaadata.");
  const validation = inspectPracticeV2(item.script);
  if (!validation.report.ok || !validation.script || digest(validation.script) !== item.sha256)
    throw new Error("A v2 tervezet ellenőrzőösszege vagy szerkezete hibás.");
  return item as SavedPracticeV2Draft;
}
export async function readPracticeV2Draft(id: string): Promise<SavedPracticeV2Draft | null> {
  name(id);
  const localRoot = kclLocalRoot();
  if (localRoot) {
    const stored = await fileWorkspace(localRoot).read(`${PREFIX}${id}`, MAX_SAVED_BYTES);
    return stored ? parseSaved(stored.bytes.toString("utf8"), id) : null;
  }
  if (cloudDraftsRequired() && !cloudDraftsEnabled()) throw new Error("A felhőtervezetek ki vannak kapcsolva.");
  const prefix = cloudDraftsEnabled() ? CLOUD_PREFIX : PREFIX;
  const secret = token();
  if (cloudDraftsEnabled() && !secret) throw new Error("A privát felhőtároló nincs konfigurálva.");
  if (secret) {
    const response = await get(`${prefix}${id}`, { access: "private", token: secret, useCache: false });
    if (!response) return null;
    if (response.statusCode !== 200 || !response.stream || response.blob?.pathname !== `${prefix}${id}`)
      throw new Error("A privát v2 tervezet nem olvasható megbízhatóan.");
    return parseSaved(await new Response(response.stream).text(), id);
  }
  try { return parseSaved(await readFile(join(LOCAL_DIR, id), "utf8"), id); }
  catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT") return null; throw cause; }
}
export async function savePracticeV2Draft(script: V2Practice): Promise<SavedPracticeV2Draft> {
  const validation = inspectPracticeV2(script);
  if (!validation.report.ok || !validation.script) throw new Error("Érvénytelen v2 piszkozat: nem menthető.");
  const now = Date.now();
  const id = `${now}-${randomUUID()}.json`;
  const item: SavedPracticeV2Draft = {
    draftId: id, createdAt: new Date(now).toISOString(), sha256: digest(script), script,
  };
  const serialized = `${JSON.stringify(item, null, 2)}\n`;
  if (Buffer.byteLength(serialized, "utf8") > MAX_SAVED_BYTES) throw new Error("Túl nagy tervezet.");
  const localRoot = kclLocalRoot();
  if (localRoot) {
    const workspace = fileWorkspace(localRoot);
    await workspace.create(`${PREFIX}${id}`, Buffer.from(serialized, "utf8"));
    const confirmed = await readPracticeV2Draft(id);
    if (!confirmed || confirmed.sha256 !== item.sha256) throw new Error("A v2 helyi mentés visszaellenőrzése sikertelen.");
    return item;
  }
  if (cloudDraftsRequired() && !cloudDraftsEnabled()) throw new Error("A felhőtervezetek ki vannak kapcsolva.");
  const prefix = cloudDraftsEnabled() ? CLOUD_PREFIX : PREFIX;
  const secret = token();
  if (cloudDraftsEnabled() && !secret) throw new Error("A privát felhőtároló nincs konfigurálva.");
  if (secret) {
    try {
      const result = await put(`${prefix}${id}`, serialized, {
        token: secret, access: "private", allowOverwrite: false, contentType: "application/json", cacheControlMaxAge: 60,
      });
      if (result.pathname !== `${prefix}${id}`) throw new Error("Blob path mismatch");
    } catch { throw new Error("A v2 mentés kimenetele bizonytalan. Ne ismételd automatikusan; ellenőrizd a tervezetlistát."); }
    const confirmed = await readPracticeV2Draft(id);
    if (!confirmed || confirmed.sha256 !== item.sha256) throw new Error("A v2 mentés visszaellenőrzése sikertelen. Ne ismételd automatikusan.");
  } else {
    await mkdir(LOCAL_DIR, { recursive: true });
    await writeFile(join(LOCAL_DIR, id), serialized, { encoding: "utf8", flag: "wx" });
  }
  return item;
}
export async function listPracticeV2Drafts(cursor: string | null = null): Promise<HistoryPage<PracticeV2DraftSummary>> {
  const localRoot = kclLocalRoot();
  if (!localRoot && cloudDraftsRequired() && !cloudDraftsEnabled()) throw new Error("A felhőtervezetek ki vannak kapcsolva.");
  const prefix = cloudDraftsEnabled() ? CLOUD_PREFIX : PREFIX;
  const secret = localRoot ? null : token();
  if (cloudDraftsEnabled() && !secret) throw new Error("A privát felhőtároló nincs konfigurálva.");
  let ids: string[];
  let nextCursor: string | null;
  if (secret) {
    const page = await list({ prefix, limit: HISTORY_PAGE_SIZE, token: secret, cursor: blobHistoryCursor(cursor) });
    ids = page.blobs.filter(blob => blob.pathname.startsWith(prefix)).map(blob => blob.pathname.slice(prefix.length)).filter(id => ID.test(id));
    nextCursor = nextBlobHistoryCursor(page.hasMore, page.cursor);
  } else if (localRoot) {
    const afterId = localHistoryCursor(cursor, ID);
    const all = (await fileWorkspace(localRoot).list("yasuragi/practice-v2-drafts")).filter(id => ID.test(id));
    const page = localHistoryPage(all, afterId);
    ids = page.items;
    nextCursor = page.nextCursor;
  } else {
    const afterId = localHistoryCursor(cursor, ID);
    let all: string[];
    try { all = (await readdir(LOCAL_DIR)).filter(id => ID.test(id)); }
    catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT") return { items: [], hasMore: false, nextCursor: null }; throw cause; }
    const page = localHistoryPage(all, afterId);
    ids = page.items;
    nextCursor = page.nextCursor;
  }
  const loaded = await Promise.all(ids.map(readPracticeV2Draft));
  return {
    items: loaded.filter((v): v is SavedPracticeV2Draft => v !== null).map(item => {
      const estimate = inspectPracticeV2(item.script).report.durationEstimate;
      return {
        draftId: item.draftId, createdAt: item.createdAt, sha256: item.sha256,
        practiceId: item.script.practiceId, title: item.script.title,
        version: item.script.version, nodeCount: item.script.nodes.length,
        typicalDurationSec: estimate?.typicalSec ?? 0,
        ...(item.script.catalogue.coverAssetId ? { coverAssetId: item.script.catalogue.coverAssetId } : {}),
        featuredPoseIds: [...(item.script.catalogue.featuredPoseIds ?? [])],
      };
    }), nextCursor, hasMore: nextCursor !== null,
  };
}
