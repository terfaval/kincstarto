import "server-only";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import yazl from "yazl";
import type { SpiritLibrary } from "@/lib/spiritSchema";
import { PREFIX, SHA, STYLE_VERSION, activeCoverForBook, assertRegistry, coverInputSha, displaySha, projectCoverBook, revisionId, transitionRegistry, type CoverRegistry, type CoverRevision } from "./core.ts";
import { parseStrictJson, validateStartup, validateResult, verifyDescriptor, inspectReviewMarkdown, openCoverZip, type Descriptor } from "./package.ts";
import { inspectImportedPreview, inspectMaster, renderCover, RENDERER_VERSION } from "./renderer.ts";
import { saveImmutable, type CoverStore } from "./store.ts";

const resources = join(process.cwd(), "src/features/shiori/covers/resources");
const styleBytes = readFileSync(join(resources, "style-spec.json"));
const instructionsBytes = readFileSync(join(resources, "instructions.md"));
const referenceBytes = readFileSync(join(resources, "approved-shelf.png"));
const descriptor = (path: string, bytes: Uint8Array): Descriptor => ({ path, bytes: bytes.length, sha256: (awaitHash(bytes)) });
function awaitHash(bytes: Uint8Array) { return requireHash(bytes); }
import { sha256 as requireHash, REGISTRY_PATH } from "./core.ts";
export type LiveCatalog = { library: SpiritLibrary; sha256: string; schemaCompatible: boolean };
export type Selection = { bookId: string; preferredLayout: "B" | "D"; preferredPalette: string; visualBrief: string };
export type StartupSlot = { slotId: string; book: ReturnType<typeof projectCoverBook>["book"]; display: ReturnType<typeof projectCoverBook>["display"]; coverInputSha: string; expectedActiveRevision: string | null; preferredLayout: "B" | "D"; preferredPalette: string; existingArtwork: Descriptor | null; visualBrief: string };
export type Startup = { format: "shiori.cover-startup.v1"; exportId: string; baseSha: string; styleVersion: string; origin: "live"; createdAt: string; styleSpec: Descriptor; instructions: Descriptor; references: Descriptor[]; books: StartupSlot[] };
export type Ledger = { version: 1; startupSha: string; startup: Startup };
const exportPath = (id: string) => `${PREFIX}exports/${id}.json`;
const preflightPath = (id: string) => `${PREFIX}preflights/${id}.json`;
const assetPath = (role: string, sha: string, ext: string) => `${PREFIX}assets/${role}/${sha}.${ext}`;

export async function readRegistry(store: CoverStore) {
  const record = await store.read(REGISTRY_PATH, 5_000_000);
  if (!record) throw new Error("A Borítóműhely registry nincs inicializálva.");
  return { registry: assertRegistry(parseStrictJson(record.bytes)), etag: record.etag };
}
export async function initRegistry(store: CoverStore) {
  if (await store.read(REGISTRY_PATH, 5_000_000)) throw new Error("A Borítóműhely registry már létezik.");
  const bytes = Buffer.from(JSON.stringify({ version: 1, revisions: {}, activeRevisionByBook: {}, receipts: {} }));
  return store.create(REGISTRY_PATH, bytes, "application/json");
}
export async function readLedger(store: CoverStore, id: string): Promise<Ledger> {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw new Error("Invalid export ID");
  const saved = await store.read(exportPath(id), 2_000_000); if (!saved) throw new Error("Nincs hiteles live export ledger.");
  const ledger = parseStrictJson(saved.bytes) as Ledger;
  if (ledger.version !== 1 || ledger.startup?.exportId !== id || ledger.startup.origin !== "live" || !SHA.test(ledger.startupSha)) throw new Error("Corrupt export ledger");
  const bytes = Buffer.from(JSON.stringify(ledger.startup));
  validateStartup(ledger.startup);
  if (requireHash(bytes) !== ledger.startupSha) throw new Error("Corrupt export ledger hash");
  return ledger;
}
export async function createStartup(store: CoverStore, live: LiveCatalog, selection: Selection[]) {
  if (!live.schemaCompatible || !SHA.test(live.sha256)) throw new Error("A hiteles katalógus nem kompatibilis.");
  if (!Array.isArray(selection) || selection.length < 1 || selection.length > 12 || new Set(selection.map(s => s.bookId)).size !== selection.length) throw new Error("1–12 egyedi könyv választható.");
  const { registry } = await readRegistry(store), byId = new Map(live.library.books.map(b => [b.id, b]));
  const style = JSON.parse(styleBytes.toString("utf8")) as { palettes: Record<string, unknown> };
  const existing: { path: string; storePath: string; bytes: number; sha: string }[] = [];
  const books: StartupSlot[] = [];
  for (const [index, choice] of selection.entries()) {
    if (!choice || !["B", "D"].includes(choice.preferredLayout) || !Object.hasOwn(style.palettes, choice.preferredPalette) || typeof choice.visualBrief !== "string" || choice.visualBrief.length > 2000) throw new Error("Érvénytelen layout, paletta vagy brief.");
    const source = byId.get(choice.bookId); if (!source) throw new Error(`Ismeretlen könyv: ${choice.bookId}`);
    const { book, display } = projectCoverBook(source as unknown as Record<string, unknown>);
    const slotId = `s${String(index + 1).padStart(3, "0")}`;
    const currentId = registry.activeRevisionByBook[book.id] ?? null;
    let existingArtwork: Descriptor | null = null;
    if (currentId) {
      const current = registry.revisions[currentId]; if (!current || current.status !== "active") throw new Error("Sérült aktív borító.");
      const path = assetPath("master", current.assets.master, "png");
      const stored = await store.read(path, 20_000_000);
      if (!stored || requireHash(stored.bytes) !== current.assets.master) throw new Error("Hiányzó aktív master.");
      await inspectMaster(stored.bytes);
      existingArtwork = descriptor(`existing-covers/${slotId}.png`, stored.bytes);
      existing.push({ path: existingArtwork.path, storePath: path, bytes: stored.bytes.length, sha: current.assets.master });
    }
    books.push({ slotId, book, display, coverInputSha: coverInputSha(book, display), expectedActiveRevision: currentId, preferredLayout: choice.preferredLayout, preferredPalette: choice.preferredPalette, existingArtwork, visualBrief: choice.visualBrief.trim() || "Könyvspecifikus, feliratmentes festmény a Classic Cloth stílusban." });
  }
  const startup: Startup = { format: "shiori.cover-startup.v1", exportId: randomUUID().replaceAll("-", ""), baseSha: live.sha256, styleVersion: STYLE_VERSION, origin: "live", createdAt: new Date().toISOString(), styleSpec: descriptor("style-spec.json", styleBytes), instructions: descriptor("instructions.md", instructionsBytes), references: [descriptor("references/approved-shelf.png", referenceBytes)], books };
  validateStartup(startup);
  const startupBytes = Buffer.from(JSON.stringify(startup), "utf8"), startupSha = requireHash(startupBytes);
  const ledger: Ledger = { version: 1, startupSha, startup };
  await store.create(exportPath(startup.exportId), Buffer.from(JSON.stringify(ledger)), "application/json");
  const confirmed = await readLedger(store, startup.exportId);
  if (confirmed.startupSha !== startupSha) throw new Error("Live export ledger write uncertain");
  const zip = new yazl.ZipFile();
  for (const [path, bytes] of [["startup.json", startupBytes], ["style-spec.json", styleBytes], ["instructions.md", instructionsBytes], ["references/approved-shelf.png", referenceBytes]] as [string, Buffer][]) zip.addBuffer(bytes, path, { mtime: new Date("2000-01-01T00:00:00Z") });
  for (const art of existing) zip.addReadStreamLazy(art.path, { size: art.bytes, mtime: new Date("2000-01-01T00:00:00Z") }, cb => {
    void store.read(art.storePath, 20_000_000).then(saved => {
      if (!saved || requireHash(saved.bytes) !== art.sha) throw new Error("Existing master changed");
      cb(null, Readable.from([saved.bytes]));
    }).catch(error => cb(error, Readable.from([])));
  });
  zip.end();
  return { startup, startupSha, stream: zip.outputStream };
}

type Proposal = { slotId: string; bookId: string; coverInputSha: string; expectedActiveRevision: string | null; outcome: "proposal"; layout: "B" | "D"; palette: string; concept: string; artwork: Descriptor; preview: Descriptor; reviewNotes?: string };
type Skipped = { slotId: string; bookId: string; coverInputSha: string; expectedActiveRevision: string | null; outcome: "skipped"; reason: string };
type Result = { format: string; exportId: string; baseSha: string; styleVersion: string; origin: string; startupSha: string; covers: (Proposal | Skipped)[]; review: Descriptor };
export type Prepared = { slotId: string; bookId: string; revision: CoverRevision; paths: Record<string, string> };
export type Preflight = { version: 1; id: string; exportId: string; resultSha: string; startupSha: string; baseSha: string; registryEtag: string; prepared: Prepared[]; skipped: { slotId: string; reason: string }[]; createdAt: string };
function assertFresh(live: LiveCatalog, registry: CoverRegistry, ledger: Ledger) {
  if (!live.schemaCompatible || live.sha256 !== ledger.startup.baseSha) throw new Error("A katalógus módosult; új export szükséges.");
  const byId = new Map(live.library.books.map(b => [b.id, b]));
  for (const slot of ledger.startup.books) {
    const current = byId.get(slot.book.id); if (!current) throw new Error(`Hiányzó könyv: ${slot.book.id}`);
    const projected = projectCoverBook(current as unknown as Record<string, unknown>);
    if (coverInputSha(projected.book, projected.display) !== slot.coverInputSha || displaySha(projected.display) !== displaySha(slot.display) || (registry.activeRevisionByBook[slot.book.id] ?? null) !== slot.expectedActiveRevision) throw new Error(`Elavult borítóinput vagy aktív pointer: ${slot.book.id}`);
  }
}
export async function preflightResult(store: CoverStore, live: LiveCatalog, zipPath: string, resultSha: string, id = randomUUID().replaceAll("-", "")): Promise<Preflight> {
  const existing = await findPreflight(store, id);
  if (existing) { if (existing.resultSha !== resultSha) throw new Error("Preflight hash conflict"); return existing; }
  const archive = await openCoverZip(zipPath);
  try {
    const result = parseStrictJson(await archive.read("result.json")); validateResult(result);
    const manifest = result as Result;
    if (manifest.origin !== "live" || manifest.styleVersion !== STYLE_VERSION) throw new Error("Offline vagy eltérő stílusú Result.");
    const ledger = await readLedger(store, manifest.exportId), { registry, etag } = await readRegistry(store);
    if (manifest.baseSha !== ledger.startup.baseSha || manifest.startupSha !== ledger.startupSha) throw new Error("Result identity mismatch");
    assertFresh(live, registry, ledger);
    const expectedFiles = new Set(["result.json", "review.md"]); const prepared: Prepared[] = [], skipped: Preflight["skipped"] = [];
    if (manifest.covers.length !== ledger.startup.books.length) throw new Error("Result slot count mismatch");
    const bySlot = new Map(ledger.startup.books.map(slot => [slot.slotId, slot])); const seen = new Set<string>();
    for (const item of manifest.covers) {
      const slot = bySlot.get(item.slotId);
      if (!slot || seen.has(item.slotId) || item.bookId !== slot.book.id || item.coverInputSha !== slot.coverInputSha || item.expectedActiveRevision !== slot.expectedActiveRevision) throw new Error(`Result slot mismatch: ${item.slotId}`);
      seen.add(item.slotId);
      if (item.outcome === "skipped") { skipped.push({ slotId: item.slotId, reason: item.reason }); continue; }
      const artPath = `covers/${item.slotId}.png`, previewPath = `previews/${item.slotId}.webp`;
      if (item.artwork.path !== artPath || item.preview.path !== previewPath) throw new Error(`Result asset path mismatch: ${item.slotId}`);
      expectedFiles.add(artPath); expectedFiles.add(previewPath);
      const master = await archive.read(artPath), importedPreview = await archive.read(previewPath);
      verifyDescriptor(item.artwork, master); verifyDescriptor(item.preview, importedPreview);
      await inspectMaster(master); await inspectImportedPreview(importedPreview);
      const rendered = await renderCover(master, slot.display, item.layout, item.palette);
      const saved = {
        master: await saveImmutable(store, "master", master, "png", "image/png"),
        importedPreview: await saveImmutable(store, "imported-preview", importedPreview, "webp", "image/webp"),
        composed: await saveImmutable(store, "composed", rendered.composed, "png", "image/png"),
        preview: await saveImmutable(store, "preview", rendered.preview, "webp", "image/webp"),
        thumbnail: await saveImmutable(store, "thumbnail", rendered.thumbnail, "webp", "image/webp"),
      };
      const immutable = { bookId: slot.book.id, artworkSha: saved.master.hash, coverInputSha: slot.coverInputSha, displaySha: displaySha(slot.display), layout: item.layout, palette: item.palette, styleVersion: STYLE_VERSION, rendererVersion: RENDERER_VERSION };
      const revision: CoverRevision = { ...immutable, revisionId: revisionId(immutable), status: "staged", parentRevision: slot.expectedActiveRevision, sourceExportId: manifest.exportId, createdAt: new Date().toISOString(), concept: item.concept, assets: { master: saved.master.hash, importedPreview: saved.importedPreview.hash, composed: saved.composed.hash, preview: saved.preview.hash, thumbnail: saved.thumbnail.hash } };
      prepared.push({ slotId: item.slotId, bookId: item.bookId, revision, paths: Object.fromEntries(Object.entries(saved).map(([role, asset]) => [role, asset.path])) });
    }
    if (archive.files.size !== expectedFiles.size || [...archive.files].some(name => !expectedFiles.has(name))) throw new Error("Unexpected Result ZIP file");
    const reviewBytes = await archive.read("review.md");
    verifyDescriptor(manifest.review, reviewBytes); inspectReviewMarkdown(reviewBytes);
    if (manifest.review.path !== "review.md") throw new Error("Review path mismatch");
    const preflight: Preflight = { version: 1, id, exportId: manifest.exportId, resultSha, startupSha: manifest.startupSha, baseSha: manifest.baseSha, registryEtag: etag, prepared, skipped, createdAt: new Date().toISOString() };
    try { await store.create(preflightPath(preflight.id), Buffer.from(JSON.stringify(preflight)), "application/json"); }
    catch (error) {
      const saved = await findPreflight(store, id);
      if (!saved || saved.resultSha !== resultSha) throw error;
      return saved;
    }
    return preflight;
  } finally { archive.close(); }
}
export async function findPreflight(store: CoverStore, id: string): Promise<Preflight | null> {
  if (!/^[a-f0-9]{32}$/.test(id)) throw new Error("Invalid preflight ID");
  const saved = await store.read(preflightPath(id), 5_000_000); if (!saved) return null;
  const value = parseStrictJson(saved.bytes) as Preflight;
  if (value.version !== 1 || value.id !== id || !SHA.test(value.resultSha)) throw new Error("Corrupt preflight");
  return value;
}
export async function readPreflight(store: CoverStore, id: string): Promise<Preflight> {
  const saved = await findPreflight(store, id);
  if (!saved) throw new Error("Unknown preflight");
  return saved;
}
export async function importPreflight(store: CoverStore, live: LiveCatalog, preflightId: string, expectedEtag: string) {
  const preflight = await readPreflight(store, preflightId), ledger = await readLedger(store, preflight.exportId);
  const { registry, etag } = await readRegistry(store);
  const receipt = registry.receipts[preflight.exportId];
  if (receipt) {
    if (receipt.resultSha !== preflight.resultSha) throw new Error("Egy exporthoz másik Result már importálva van.");
    return { replay: true, receipt };
  }
  if (etag !== expectedEtag || etag !== preflight.registryEtag || ledger.startupSha !== preflight.startupSha || ledger.startup.baseSha !== preflight.baseSha) throw new Error("A preflight elavult; új export szükséges.");
  assertFresh(live, registry, ledger);
  const next = structuredClone(registry);
  for (const prepared of preflight.prepared) {
    for (const [role, path] of Object.entries(prepared.paths)) {
      const saved = await store.read(path, 20_000_000), hash = prepared.revision.assets[role as keyof CoverRevision["assets"]];
      if (!saved || requireHash(saved.bytes) !== hash) throw new Error(`Preflight asset integrity failure: ${prepared.slotId}`);
    }
    const prior = next.revisions[prepared.revision.revisionId];
    if (prior) {
      const { bookId, artworkSha, coverInputSha, displaySha, layout, palette, styleVersion, rendererVersion } = prepared.revision;
      if (revisionId({ bookId, artworkSha, coverInputSha, displaySha, layout, palette, styleVersion, rendererVersion }) !== prior.revisionId ||
          Object.entries(prepared.revision.assets).some(([role, hash]) => prior.assets[role as keyof CoverRevision["assets"]] !== hash)) throw new Error(`Revízióazonosító konfliktus: ${prepared.slotId}`);
      continue;
    }
    next.revisions[prepared.revision.revisionId] = prepared.revision;
  }
  next.receipts[preflight.exportId] = { resultSha: preflight.resultSha, revisionIds: preflight.prepared.map(p => p.revision.revisionId), skipped: preflight.skipped };
  const bytes = Buffer.from(JSON.stringify(next));
  const committed = await store.cas(REGISTRY_PATH, etag, bytes, "application/json");
  if (requireHash(committed.bytes) !== requireHash(bytes)) throw new Error("Registry commit uncertain");
  return { replay: false, receipt: next.receipts[preflight.exportId] };
}
export async function applyTransition(store: CoverStore, live: LiveCatalog, expectedEtag: string, action: "approve" | "reject" | "activate" | "rollback", revisionIds: string[], expectedActive: Record<string, string | null> = {}) {
  const { registry, etag } = await readRegistry(store);
  if (etag !== expectedEtag) throw new Error("A registry időközben változott.");
  if (["activate", "rollback"].includes(action)) {
    const byId = new Map(live.library.books.map(b => [b.id, b]));
    for (const id of revisionIds) {
      const revision = registry.revisions[id], source = revision && byId.get(revision.bookId);
      if (!revision || !source) throw new Error("Aktiválás: könyv vagy revízió hiányzik.");
      if (action === "activate" && revision.parentRevision !== (registry.activeRevisionByBook[revision.bookId] ?? null)) throw new Error("Az export expectedActiveRevision értéke elavult; új export szükséges.");
      const projected = projectCoverBook(source as unknown as Record<string, unknown>);
      if (revision.coverInputSha !== coverInputSha(projected.book, projected.display) || revision.displaySha !== displaySha(projected.display)) throw new Error("Elavult címsor vagy könyvinput; új export szükséges.");
      const ledger = await readLedger(store, revision.sourceExportId);
      if (action === "activate" && ledger.startup.baseSha !== live.sha256) throw new Error("A katalógus baseSha változott; új export szükséges.");
      const composed = await store.read(assetPath("composed", revision.assets.composed, "png"), 20_000_000);
      if (!composed || requireHash(composed.bytes) !== revision.assets.composed) throw new Error("Aktív borító asset hiányzik.");
    }
  }
  const next = transitionRegistry(registry, { action, revisionIds, expectedActive });
  const bytes = Buffer.from(JSON.stringify(next));
  await store.cas(REGISTRY_PATH, etag, bytes, "application/json");
  const verified = await readRegistry(store);
  for (const id of revisionIds) if (verified.registry.revisions[id].status !== next.revisions[id].status || verified.registry.activeRevisionByBook[next.revisions[id].bookId] !== next.activeRevisionByBook[next.revisions[id].bookId]) throw new Error("Registry outcome uncertain");
  return { etag: verified.etag, revisions: revisionIds.map(id => verified.registry.revisions[id]) };
}
export function activeView(registry: CoverRegistry, live: LiveCatalog) {
  const byId: Record<string, { revisionId: string; url: string }> = {};
  for (const source of live.library.books) {
    const { book, display } = projectCoverBook(source as unknown as Record<string, unknown>);
    const revision = activeCoverForBook(registry, book, display);
    if (revision) byId[book.id] = { revisionId: revision.revisionId, url: `/api/shiori/cover?bookId=${encodeURIComponent(book.id)}&revisionId=${revision.revisionId}&size=cover` };
  }
  return byId;
}
