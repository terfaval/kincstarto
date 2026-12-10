import { NextResponse } from "next/server";
import { kclLocalRoot, fileWorkspace } from "@/lib/kclWorkspace";
import { Readable } from "node:stream";
import { requireAdmin } from "@/lib/adminAuth";
import { coverEnabled, serverCoverStore } from "@/features/shiori/covers/store";
import { readLiveCoverCatalog } from "@/features/shiori/covers/server";
import { activeView, applyTransition, createStartup, importPreflight, initRegistry, legacyVisibilityByRevision, readPreflight, readRegistry, readLedger, startupZip, singleCoverStartupPackage, RegistryNotInitialized } from "@/features/shiori/covers/workflow";
import { cancelUpload, completeUpload, createUpload, putChunk, readSession, sessionExpired, UploadSessionMissing, MAX_CHUNK } from "@/features/shiori/covers/upload";
import { parseStrictJson } from "@/features/shiori/covers/package";
import { LIVING_STYLE, ILLUSTRATION_STYLE, FINISHED_STYLE, livingEditionCredit } from "@/features/shiori/covers/styles";
import { PREFIX, SHA, sha256, projectCoverBook } from "@/features/shiori/covers/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const json = (value: unknown, status = 200) => NextResponse.json(value, { status, headers });
const strict = (value: unknown, allowed: string[]) => {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(k => !allowed.includes(k))) throw new Error("Érvénytelen admin payload.");
  return value as Record<string, unknown>;
};
const validId = (id: unknown) => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);
function safeError(error: unknown) {
  const message = error instanceof Error ? error.message : "Ismeretlen hiba";
  if (/Blob|token|store|credential|URL|fetch/i.test(message)) return "A privát borítótár nem ellenőrizhető. Nézd meg a konfigurációt és a read-only állapotot.";
  return message.slice(0, 300);
}
export async function GET(request: Request) {
  const denied = await requireAdmin(); if (denied) return denied;
  if (!coverEnabled()) return json({ enabled: false, error: "A Borítóműhely jelenleg ki van kapcsolva." }, 503);
  try {
    const url = new URL(request.url), kind = url.searchParams.get("view") ?? "list";
    const store = serverCoverStore();
    if (kind === "kcl-startup-zip" || kind === "single-startup" || kind === "single-tasks") {
      const root = kclLocalRoot();
      if (!root) return json({error:"Csak helyi tartalommódban érhető el."},403);
      if (kind === "single-tasks") {
        const bookId = url.searchParams.get("bookId");
        if (!bookId) return json({error:"Könyvazonosító szükséges."},400);
        const names = (await fileWorkspace(root).list(`private/${PREFIX}exports`)).filter(name => /^[a-f0-9]{32}\.json$/.test(name));
        if (names.length > 2000) return json({error:"Túl sok történeti export. Használd a mentett exportazonosítót."},409);
        const { registry } = await readRegistry(store);
        const tasks = [];
        let unreadable = 0;
        for (const name of names) {
          try {
            const { startup } = await readLedger(store,name.slice(0,-5));
            if (startup.books.length !== 1 || startup.books[0].book.id !== bookId || (startup.styleVersion !== FINISHED_STYLE && startup.styleVersion !== ILLUSTRATION_STYLE)) continue;
            const revisions = Object.values(registry.revisions).filter(r => r.sourceExportId === startup.exportId && r.bookId === bookId);
            tasks.push({id:startup.exportId,createdAt:startup.createdAt,styleVersion:startup.styleVersion,state:revisions.some(r=>r.status==="active"||r.status==="superseded")?"accepted":revisions.some(r=>r.status==="approved"||r.status==="staged")?"review":revisions.length?"rejected":"open"});
          } catch { unreadable++; }
        }
        return json({tasks:tasks.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,30),total:tasks.length,unreadable});
      }
      const ledger = await readLedger(store,url.searchParams.get("id")??"");
      if (ledger.startup.books.length !== 1 || (ledger.startup.styleVersion !== FINISHED_STYLE && ledger.startup.styleVersion !== ILLUSTRATION_STYLE)) return json({error:"Nem egykönyves készfront/v3 export."},400);
      if (kind === "single-startup") return new Response(Uint8Array.from(Buffer.from(JSON.stringify(ledger.startup))),{headers:{...headers,"Content-Type":"application/json","X-Shiori-Export-Id":ledger.startup.exportId,"X-Shiori-Startup-Sha":ledger.startupSha}});
      const pack = await singleCoverStartupPackage(store,ledger);
      return new Response(new Uint8Array(pack.bytes),{headers:{...headers,"Content-Type":"application/zip","Content-Disposition":`attachment; filename="shiori-cover-${ledger.startup.exportId}.zip"`}});
    }
    if (kind === "startup-zip") {
      const ledger=await readLedger(store,url.searchParams.get("id")??"");
      const stream=await startupZip(store,ledger);
      return new Response(Readable.toWeb(stream as unknown as Readable) as unknown as ReadableStream<Uint8Array>,{headers:{...headers,"Content-Type":"application/zip","Content-Disposition":`attachment; filename="shiori-cover-${ledger.startup.exportId}.zip"`}});
    }
    if (kind === "session") {
      const id = url.searchParams.get("id") ?? ""; const { session } = await readSession(store, id);
      return json({ id, state: session.state === "open" && sessionExpired(session) ? "expired" : session.state, zipSha: session.zipSha, totalBytes: session.totalBytes, received: session.chunks.reduce((n, c) => n + c.bytes, 0), chunks: session.chunks, preflightId: session.preflightId ?? null });
    }
    if (kind === "preflight") {
      const id = url.searchParams.get("id") ?? ""; const preflight = await readPreflight(store, id);
      return json({ id: preflight.id, exportId: preflight.exportId, resultSha: preflight.resultSha, registryEtag: preflight.registryEtag, proposals: preflight.prepared.map(p => ({ slotId: p.slotId, bookId: p.bookId, revisionId: p.revision.revisionId, layout: p.revision.layout, palette: p.revision.palette, styleVersion:p.revision.styleVersion, visualFamily:p.revision.visualFamily, concept: p.revision.concept, typography:p.revision.typography, illustrationDesign:p.revision.illustrationDesign, finishedDesign:p.revision.finishedDesign, contrastReport:p.contrastReport, previewUrl: `/api/admin/spirit/covers?view=image&id=${id}&slot=${p.slotId}&role=preview`, externalUrl: p.revision.assets.importedPreview ? `/api/admin/spirit/covers?view=image&id=${id}&slot=${p.slotId}&role=importedPreview` : null, thumbnailUrl: `/api/admin/spirit/covers?view=image&id=${id}&slot=${p.slotId}&role=thumbnail`, masterUrl: `/api/admin/spirit/covers?view=image&id=${id}&slot=${p.slotId}&role=master` })), skipped: preflight.skipped });
    }
    if (kind === "image") {
      const id = url.searchParams.get("id") ?? "", slot = url.searchParams.get("slot") ?? "", role = url.searchParams.get("role") ?? "";
      if (!validId(id) || !/^s\d{3}$/.test(slot) || !["master", "importedPreview", "composed", "preview", "thumbnail"].includes(role)) return json({ error: "Érvénytelen képazonosító." }, 400);
      const preflight = await readPreflight(store, id), proposal = preflight.prepared.find(p => p.slotId === slot);
      const path = proposal?.paths[role], hash = proposal?.revision.assets[role as keyof typeof proposal.revision.assets];
      if (!path || !hash || !path.startsWith(PREFIX)) return json({ error: "Nincs kép." }, 404);
      const saved = await store.read(path, 20_000_000);
      if (!saved || sha256(saved.bytes) !== hash) return json({ error: "A kép nem ellenőrizhető." }, 503);
      return new Response(Uint8Array.from(saved.bytes), { headers: { ...headers, "Content-Type": role === "master" || role === "composed" ? "image/png" : "image/webp", "Content-Length": String(saved.bytes.length) } });
    }
    if (kind === "revision-image") {
      const id = url.searchParams.get("id") ?? "", role = url.searchParams.get("role") ?? "";
      if (!SHA.test(id) || !["composed", "thumbnail", "master", "importedPreview"].includes(role)) return json({ error: "Érvénytelen revíziókép." }, 400);
      const { registry } = await readRegistry(store), revision = registry.revisions[id];
      if (!revision) return json({ error: "Nincs revízió." }, 404);
      const hash = revision.assets[role as keyof typeof revision.assets], ext = role === "composed" || role === "master" ? "png" : "webp";
      if (!hash || !SHA.test(hash)) return json({error:"Nincs kép."},404);
      const saved = await store.read(`${PREFIX}assets/${role === "importedPreview" ? "imported-preview" : role}/${hash}.${ext}`, 20_000_000);
      if (!saved || sha256(saved.bytes) !== hash) return json({ error: "A kép nem ellenőrizhető." }, 503);
      return new Response(Uint8Array.from(saved.bytes), { headers: { ...headers, "Content-Type": ext === "png" ? "image/png" : "image/webp", "Content-Length": String(saved.bytes.length) } });
    }
    if (kind !== "list") return json({ error: "Ismeretlen nézet." }, 400);
    const live = await readLiveCoverCatalog(), { registry, etag } = await readRegistry(store), active = activeView(registry, live, await legacyVisibilityByRevision(store, registry));
    return json({ enabled: true, localMode: !!kclLocalRoot(), etag, books: live.library.books.map(book => ({ id: book.id, title: book.title, author: book.author, coverAuthor: livingEditionCredit(book), coverDisplay:projectCoverBook(book as unknown as Record<string,unknown>,FINISHED_STYLE).display, summary: book.summary_short, tradition: book.tradition, state: active[book.id] ? "active" : registry.activeRevisionByBook[book.id] ? "stale" : Object.values(registry.revisions).some(r => r.bookId === book.id && r.status === "approved") ? "approved" : Object.values(registry.revisions).some(r => r.bookId === book.id && r.status === "staged") ? "staged" : "fallback", activeRevision: registry.activeRevisionByBook[book.id] ?? null, active: active[book.id] ?? null })), revisions: Object.values(registry.revisions).map(r => ({ revisionId: r.revisionId, bookId: r.bookId, status: r.status, layout: r.layout, palette: r.palette, styleVersion:r.styleVersion, visualFamily:r.visualFamily, concept: r.concept, illustrationDesign:r.illustrationDesign, finishedDesign:r.finishedDesign, sourceExportId: r.sourceExportId, parentRevision: r.parentRevision, createdAt: r.createdAt })) });
  } catch (error) { if (error instanceof RegistryNotInitialized) return json({error:error.message},409); if (error instanceof UploadSessionMissing) return json({ error: error.message }, 404); console.error("[shiori-cover-admin-get]", error instanceof Error ? error.name : "unknown"); return json({ error: safeError(error) }, 503); }
}
export async function PUT(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  if (!coverEnabled()) return json({ error: "A Borítóműhely ki van kapcsolva." }, 503);
  try {
    const url = new URL(request.url), id = url.searchParams.get("id") ?? "";
    if (!validId(id)) return json({ error: "Érvénytelen session." }, 400);
    const length = Number(request.headers.get("content-length"));
    if (!Number.isSafeInteger(length) || length < 1 || length > MAX_CHUNK) return json({ error: "A chunk mérete nem megfelelő." }, 413);
    const reader = request.body?.getReader(); if (!reader) return json({ error: "Hiányzó chunk." }, 400);
    const chunks: Uint8Array[] = []; let size = 0;
    try { while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_CHUNK || size > length) return json({ error: "Túlméretes chunk." }, 413); chunks.push(value); } } finally { reader.releaseLock(); }
    if (size !== length) return json({ error: "Chunk méreteltérés." }, 400);
    const result = await putChunk(serverCoverStore(), id, Number(request.headers.get("x-chunk-index")), Number(request.headers.get("x-chunk-offset")), request.headers.get("x-chunk-sha256") ?? "", Buffer.concat(chunks.map(c => Buffer.from(c))));
    return json(result);
  } catch (error) { return json({ error: safeError(error) }, 409); }
}
export async function POST(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  if (!coverEnabled()) return json({ error: "A Borítóműhely ki van kapcsolva." }, 503);
  try {
    const raw = await request.text(); if (Buffer.byteLength(raw) > 50_000) return json({ error: "Túl nagy admin kérés." }, 413);
    const payload = strict(parseStrictJson(Buffer.from(raw)), ["action", "selection", "totalBytes", "zipSha", "id", "preflightId", "etag", "confirm", "revisionIds", "expectedActive", "styleVersion", "transport"]);
    const action = payload.action, store = serverCoverStore();
    if (action === "init") { strict(payload, ["action", "confirm"]); if (payload.confirm !== "INICIALIZÁLÁS") throw new Error("Megerősítés szükséges."); await initRegistry(store); return json({ ok: true }); }
    if (action === "export") {
      strict(payload, ["action", "selection", "styleVersion", "transport"]); const live = await readLiveCoverCatalog();
      const selection = payload.selection as Parameters<typeof createStartup>[2];
      if (!Array.isArray(selection) || selection.some(item => !item || Object.keys(item).some(k => !["bookId", "preferredLayout", "preferredPalette", "visualBrief", "preferredVisualFamily"].includes(k)))) throw new Error("Érvénytelen könyvválasztás.");
      const styleVersion=payload.styleVersion===undefined ? undefined : payload.styleVersion;
      if(styleVersion!==undefined && styleVersion!==LIVING_STYLE && styleVersion!==ILLUSTRATION_STYLE && styleVersion!==FINISHED_STYLE && styleVersion!=="shiori-cover-classic-v1") throw new Error("Érvénytelen stílusverzió.");
      if(payload.transport!==undefined && payload.transport!=="json" && payload.transport!=="zip") throw new Error("Érvénytelen exportformátum.");
      const result=await createStartup(store,live,selection,styleVersion,payload.transport==="json");
      if(!result.stream) return new Response(Uint8Array.from(result.startupBytes),{headers:{...headers,"Content-Type":"application/json","Content-Disposition":`attachment; filename="shiori-cover-${result.startup.exportId}.json"`,"X-Shiori-Export-Id":result.startup.exportId,"X-Shiori-Startup-Sha":result.startupSha}});
      return new Response(Readable.toWeb(result.stream as unknown as Readable) as unknown as ReadableStream<Uint8Array>, { headers: { ...headers, "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="shiori-cover-${result.startup.exportId}.zip"` } });
    }
    if (action === "upload-create") { strict(payload, ["action", "totalBytes", "zipSha"]); const session = await createUpload(store, payload.totalBytes as number, payload.zipSha as string); return json({ id: session.id, maxChunk: MAX_CHUNK, totalBytes: session.totalBytes }); }
    if (action === "upload-cancel") { strict(payload, ["action", "id"]); await cancelUpload(store, payload.id as string); return json({ ok: true }); }
    if (action === "complete") { strict(payload, ["action", "id"]); const result = await completeUpload(store, await readLiveCoverCatalog(), payload.id as string); return json({ preflightId: result.id, exportId: result.exportId, proposals: result.prepared.length, skipped: result.skipped.length }); }
    if (action === "import") { strict(payload, ["action", "preflightId", "etag", "confirm"]); if (payload.confirm !== "IMPORTÁLÁS") throw new Error("Import megerősítés szükséges."); const result = await importPreflight(store, await readLiveCoverCatalog(), payload.preflightId as string, payload.etag as string); return json({ ok: true, ...result }); }
    if (["approve", "reject", "activate", "rollback"].includes(String(action))) {
      strict(payload, ["action", "revisionIds", "expectedActive", "etag", "confirm"]);
      const confirmations: Record<string, string> = { approve: "JÓVÁHAGYÁS", reject: "ELUTASÍTÁS", activate: "AKTIVÁLÁS", rollback: "VISSZAÁLLÍTÁS" };
      if (payload.confirm !== confirmations[String(action)] || !Array.isArray(payload.revisionIds) || payload.revisionIds.length < 1 || payload.revisionIds.length > 12 || payload.revisionIds.some(id => typeof id !== "string" || !SHA.test(id))) throw new Error("Érvénytelen revízió vagy megerősítés.");
      const result = await applyTransition(store, await readLiveCoverCatalog(), payload.etag as string, action as "approve" | "reject" | "activate" | "rollback", payload.revisionIds as string[], (payload.expectedActive ?? {}) as Record<string, string | null>);
      return json({ ok: true, ...result });
    }
    return json({ error: "Ismeretlen művelet." }, 400);
  } catch (error) { console.error("[shiori-cover-admin-post]", error instanceof Error ? error.name : "unknown"); return json({ error: safeError(error), outcomeUnknown: /uncertain|bizonytalan/i.test(String(error)) }, 409); }
}
