import "server-only";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { get, list, put } from "@vercel/blob";
import { assertYasuragiPrivateBlobIsolation } from "./practice-blob-isolation";
import { HISTORY_PAGE_SIZE, blobHistoryCursor, localHistoryCursor, localHistoryPage, nextBlobHistoryCursor, type HistoryPage } from "./practice-history";
import { createSavedV2AuthoringProject, parseSavedV2AuthoringProject, summarizeV2AuthoringProject,
  V2_AUTHORING_PROJECT_ID, type V2AuthoringBaseline, type SavedV2AuthoringProject, type V2AuthoringProjectSummary } from "./practice-v2-authoring-project";
import { fileWorkspace, kclLocalRoot } from "@/lib/kclWorkspace";
import type { PracticeTaskBinding } from "@/lib/kclYasuragiAuthoringCore";
import type { V2AuthoringSource } from "./practice-v2-authoring-bridge";

/** Dedicated append-only namespace. Does NOT modify the v1/v2 draft or pose stores. */
const PREFIX = "yasuragi/v2-authoring-projects/";
const LOCAL_DIR = join(process.cwd(), "private", "yasuragi-v2-authoring-projects");
const name = (id: string) => {
  if (!V2_AUTHORING_PROJECT_ID.test(id)) throw new Error("Érvénytelen GPT projektazonosító.");
  return `${id}.json`;
};
function token(): string | null {
  const secret = process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN;
  if (!secret) {
    if (process.env.NODE_ENV === "production") throw new Error("A privát Yasuragi Blob-tár nincs konfigurálva.");
    return null;
  }
  assertYasuragiPrivateBlobIsolation(secret);
  return secret;
}

export async function readV2AuthoringProject(projectId: string) {
  const path = name(projectId);
  const root = kclLocalRoot();
  if (root) {
    const raw = await fileWorkspace(root).read(`${PREFIX}${path}`, 700_000);
    return raw ? parseSavedV2AuthoringProject(raw.bytes.toString("utf8"), projectId) : null;
  }
  const secret = token();
  if (secret) {
    const result = await get(`${PREFIX}${path}`, { token: secret, access: "private", useCache: false });
    if (!result) return null;
    if (result.statusCode !== 200 || !result.stream || result.blob?.pathname !== `${PREFIX}${path}`)
      throw new Error("A GPT projekt privát tárolóból nem olvasható megbízhatóan.");
    return parseSavedV2AuthoringProject(await new Response(result.stream).text(), projectId);
  }
  try { return parseSavedV2AuthoringProject(await readFile(join(LOCAL_DIR, path), "utf8"), projectId); }
  catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT") return null; throw cause; }
}

export class V2ProjectCollision extends Error { constructor() { super("Ez a GPT projektazonosító már más tartalomhoz tartozik. Új projektazonosítóval készíts külön csomagot."); } }
export class V2ProjectUncertainSave extends Error { constructor() { super("A projekt mentésének kimenetele bizonytalan. Ellenőrizd a privát projektlistát, ne ismételd automatikusan."); } }

export async function saveV2AuthoringProject(source: V2AuthoringSource, baseline: V2AuthoringBaseline | null, taskBinding?: PracticeTaskBinding) {
  const proposed = createSavedV2AuthoringProject(source, baseline, new Date().toISOString(), taskBinding);
  const previous = await readV2AuthoringProject(source.projectId);
  if (previous) {
    if (previous.sha256 !== proposed.sha256) throw new V2ProjectCollision();
    return { item: previous, created: false };
  }
  const text = `${JSON.stringify(proposed, null, 2)}\n`;
  if (Buffer.byteLength(text, "utf8") > 700_000) throw new Error("Túlméretezett GPT-projektcsomag.");
  const path = name(source.projectId);
  const root = kclLocalRoot();
  const secret = root ? null : token();
  if (root) {
    try { await fileWorkspace(root).create(`${PREFIX}${path}`, Buffer.from(text, "utf8")); }
    catch {
      const already = await readV2AuthoringProject(source.projectId).catch(() => null);
      if (!already) throw new V2ProjectUncertainSave();
      if (already.sha256 !== proposed.sha256) throw new V2ProjectCollision();
      return { item: already, created: false };
    }
  } else if (secret) {
    try {
      const result = await put(`${PREFIX}${path}`, text, { token: secret, access: "private", allowOverwrite: false,
        contentType: "application/json", cacheControlMaxAge: 60 });
      if (result.pathname !== `${PREFIX}${path}`) throw new Error("Blob pathname mismatch");
    } catch {
      // A concurrent writer may have won, or the write may have succeeded before an error.
      // Never auto-retry a potentially completed private Blob write.
      const already = await readV2AuthoringProject(source.projectId).catch(() => null);
      if (already) {
        if (already.sha256 !== proposed.sha256) throw new V2ProjectCollision();
        return { item: already, created: false };
      }
      throw new V2ProjectUncertainSave();
    }
  } else {
    await mkdir(LOCAL_DIR, { recursive: true });
    try { await writeFile(join(LOCAL_DIR, path), text, { encoding: "utf8", flag: "wx" }); }
    catch (cause) {
      if ((cause as NodeJS.ErrnoException).code !== "EEXIST") throw cause;
      const already = await readV2AuthoringProject(source.projectId);
      if (!already) throw new V2ProjectUncertainSave();
      if (already.sha256 !== proposed.sha256) throw new V2ProjectCollision();
      return { item: already, created: false };
    }
  }
  const confirmed = await readV2AuthoringProject(source.projectId).catch(() => null);
  if (!confirmed || confirmed.sha256 !== proposed.sha256) throw new V2ProjectUncertainSave();
  return { item: confirmed, created: true };
}

export async function listV2AuthoringProjects(cursor: string | null = null): Promise<HistoryPage<V2AuthoringProjectSummary>> {
  const root = kclLocalRoot();
  const secret = root ? null : token();
  let ids: string[];
  let nextCursor: string | null;
  if (secret) {
    const page = await list({ prefix: PREFIX, limit: HISTORY_PAGE_SIZE, token: secret, cursor: blobHistoryCursor(cursor) });
    ids = page.blobs.map(blob => blob.pathname.slice(PREFIX.length)).filter(path => path.endsWith(".json"))
      .map(path => path.slice(0, -5)).filter(id => V2_AUTHORING_PROJECT_ID.test(id));
    nextCursor = nextBlobHistoryCursor(page.hasMore, page.cursor);
  } else {
    const after = localHistoryCursor(cursor, V2_AUTHORING_PROJECT_ID);
    let all: string[];
    try { all = (root ? await fileWorkspace(root).list("yasuragi/v2-authoring-projects") : await readdir(LOCAL_DIR)).filter(path => path.endsWith(".json"))
      .map(path => path.slice(0, -5)).filter(id => V2_AUTHORING_PROJECT_ID.test(id)); }
    catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT") return { items: [], nextCursor: null, hasMore: false }; throw cause; }
    const page = localHistoryPage(all, after);
    ids = page.items; nextCursor = page.nextCursor;
  }
  const stored = await Promise.all(ids.map(readV2AuthoringProject));
  return { items: stored.filter((value): value is SavedV2AuthoringProject => value !== null).map(summarizeV2AuthoringProject),
    nextCursor, hasMore: nextCursor !== null };
}
