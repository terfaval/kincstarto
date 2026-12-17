import "server-only";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import yazl from "yazl";
import { buildStartupZip } from "@/lib/kclStartupZip";
import type { StartupFile, StartupContext } from "@/lib/kclStartupManifest";
import type { SpiritLibrary } from "@/lib/spiritSchema";
import { PREFIX, SHA, STYLE_VERSION, activeCoverForBook, assertRegistry, coverInputSha, coverVisibilitySha, displaySha, projectCoverBook, revisionId, transitionRegistry, type CoverRegistry, type CoverRevision } from "./core.ts";
import { parseStrictJson, validateStartup, validateResult, verifyDescriptor, inspectReviewMarkdown, openCoverZip, type Descriptor } from "./package.ts";
import { LIVING_STYLE, ILLUSTRATION_STYLE, FINISHED_STYLE, validFinishedDesign, type FinishedDesign, isLivingStyle, validIllustrationDesign, type IllustrationDesign, livingPalettes, livingSpinePalette, validFamilyPalette, type ActiveCoverView } from "./styles.ts";
import { openDirectPayload } from "./direct-reader.ts";
import { defaultLivingTypography, encodeLivingContrastReport, decodeLivingContrastReport, type LivingTypography, type LivingContrastReport, type StoredLivingContrastReport } from "./styles.ts";
import { saveImmutable, type CoverStore } from "./store.ts";

const resources = join(process.cwd(), "src/features/shiori/covers/resources");
const styleBytes = readFileSync(join(resources, "style-spec.json"));
const instructionsBytes = readFileSync(join(resources, "instructions.md"));
const referenceBytes = readFileSync(join(resources, "approved-shelf.png"));
function styleResources(version: string) {
  if(version===STYLE_VERSION) return {styleBytes,instructionsBytes,referenceBytes};
  if(version===FINISHED_STYLE) return {styleBytes:readFileSync(join(resources,"style-spec-finished.json")),instructionsBytes:readFileSync(join(resources,"instructions-finished.md")),referenceBytes:null};
  if(version===ILLUSTRATION_STYLE) return {styleBytes:readFileSync(join(resources,"style-spec-living-v3.json")),instructionsBytes:readFileSync(join(resources,"instructions-living-v3.md")),referenceBytes:null};
  if(version===LIVING_STYLE) return {styleBytes:readFileSync(join(resources,"style-spec-living-v2.json")),instructionsBytes:readFileSync(join(resources,"instructions-living-v2.md")),referenceBytes:null};
  throw new Error("Unknown cover style");
}
const descriptor = (path: string, bytes: Uint8Array): Descriptor => ({ path, bytes: bytes.length, sha256: (awaitHash(bytes)) });
function awaitHash(bytes: Uint8Array) { return requireHash(bytes); }
import { sha256 as requireHash, REGISTRY_PATH } from "./core.ts";
export type LiveCatalog = { library: SpiritLibrary; sha256: string; schemaCompatible: boolean };
export type Selection = { bookId: string; preferredLayout: "B" | "D" | "F"; preferredPalette: string; visualBrief: string; preferredVisualFamily?: string };
export type StartupSlot = { slotId: string; book: ReturnType<typeof projectCoverBook>["book"]; display: ReturnType<typeof projectCoverBook>["display"]; coverInputSha: string; expectedActiveRevision: string | null; preferredLayout: "B" | "D" | "F"; preferredPalette: string; existingArtwork: Descriptor | null; visualBrief: string; preferredVisualFamily?: string };
export type Startup = { format: "shiori.cover-startup.v1" | "shiori.cover-startup.v2" | "shiori.cover-startup.v3" | "shiori.cover-startup.v4"; exportId: string; baseSha: string; styleVersion: string; origin: "live"; createdAt: string; styleSpec: Descriptor; instructions: Descriptor; references: Descriptor[]; books: StartupSlot[] };
export type Ledger = { version: 1; startupSha: string; startup: Startup };
const exportPath = (id: string) => `${PREFIX}exports/${id}.json`;
const preflightPath = (id: string) => `${PREFIX}preflights/${id}.json`;
const assetPath = (role: string, sha: string, ext: string) => `${PREFIX}assets/${role}/${sha}.${ext}`;

export class RegistryNotInitialized extends Error { constructor(){ super("A Borítóműhely registry nincs inicializálva."); } }
export async function readRegistry(store: CoverStore) {
  const record = await store.read(REGISTRY_PATH, 5_000_000);
  if (!record) throw new RegistryNotInitialized();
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
  if(isLivingStyle(ledger.startup.styleVersion) && ledger.startup.books.some(slot=>!validFamilyPalette(slot.preferredVisualFamily,slot.preferredPalette,ledger.startup.styleVersion))) throw new Error("Invalid ledger family/palette");
  if (requireHash(bytes) !== ledger.startupSha) throw new Error("Corrupt export ledger hash");
  return ledger;
}
export async function createStartup(store: CoverStore, live: LiveCatalog, selection: Selection[], styleVersion = STYLE_VERSION, jsonOnly = false) {
  const [{ inspectMaster }, { inspectIllustration }, { inspectFinishedCover }] = await Promise.all([
    import("./renderer.ts"), import("./illustration-renderer.ts"), import("./finished-renderer.ts"),
  ]);
  if (!live.schemaCompatible || !SHA.test(live.sha256)) throw new Error("A hiteles katalógus nem kompatibilis.");
  if (!Array.isArray(selection) || selection.length < 1 || selection.length > 12 || new Set(selection.map(s => s.bookId)).size !== selection.length) throw new Error("1–12 egyedi könyv választható.");
  const { registry } = await readRegistry(store), byId = new Map(live.library.books.map(b => [b.id, b]));
  const {styleBytes,instructionsBytes,referenceBytes}=styleResources(styleVersion);
  const living=isLivingStyle(styleVersion),illustration=styleVersion===ILLUSTRATION_STYLE,finished=styleVersion===FINISHED_STYLE;
  if(illustration && (selection.length!==1||!jsonOnly)) throw new Error("A v3 csak egykönyves közvetlen műhelyben használható.");
  if(finished && (selection.length!==1||!jsonOnly)) throw new Error("A kész front csak egykönyves közvetlen műhelyben használható.");
  const style = JSON.parse(styleBytes.toString("utf8")) as { palettes: Record<string, unknown> };
  const books: StartupSlot[] = [];
  for (const [index, choice] of selection.entries()) {
    if (!choice || !(finished?["F"]:["B","D"]).includes(choice.preferredLayout) || !Object.hasOwn(style.palettes, choice.preferredPalette) || typeof choice.visualBrief !== "string" || choice.visualBrief.length > 2000) throw new Error("Érvénytelen layout, paletta vagy brief.");
    if(living && !validFamilyPalette(choice.preferredVisualFamily,choice.preferredPalette,styleVersion)) throw new Error("Érvénytelen vizuális család/paletta.");
    const source = byId.get(choice.bookId); if (!source) throw new Error(`Ismeretlen könyv: ${choice.bookId}`);
    const { book, display } = projectCoverBook(source as unknown as Record<string, unknown>, styleVersion);
    const slotId = `s${String(index + 1).padStart(3, "0")}`;
    const currentId = registry.activeRevisionByBook[book.id] ?? null;
    let existingArtwork: Descriptor | null = null;
    if (currentId) {
      const current = registry.revisions[currentId]; if (!current || current.status !== "active") throw new Error("Sérült aktív borító.");
      if(finished ? current.styleVersion===FINISHED_STYLE : current.styleVersion!==FINISHED_STYLE && (current.styleVersion===ILLUSTRATION_STYLE)===illustration){
      const path = assetPath("master", current.assets.master, "png");
      const stored = await store.read(path, 20_000_000);
      if (!stored || requireHash(stored.bytes) !== current.assets.master) throw new Error("Hiányzó aktív master.");
      if(finished) await inspectFinishedCover(stored.bytes); else if(illustration && current.layout!=="F") await inspectIllustration(stored.bytes,current.layout); else await inspectMaster(stored.bytes);
      existingArtwork = descriptor(`existing-covers/${slotId}.png`, stored.bytes);
      }
    }
    books.push({ slotId, book, display, coverInputSha: coverInputSha(book, display), expectedActiveRevision: currentId, preferredLayout: choice.preferredLayout, preferredPalette: choice.preferredPalette, existingArtwork, visualBrief: choice.visualBrief.trim() || (finished?"Könyvspecifikus, teljes szerkesztői frontborító.":`Könyvspecifikus, feliratmentes festmény a ${living ? "Living Cloth" : "Classic Cloth"} stílusban.`), ...(living ? {preferredVisualFamily:choice.preferredVisualFamily} : {}) });
  }
  const startup: Startup = { format: finished ? "shiori.cover-startup.v4" : illustration ? "shiori.cover-startup.v3" : living ? "shiori.cover-startup.v2" : "shiori.cover-startup.v1", exportId: randomUUID().replaceAll("-", ""), baseSha: live.sha256, styleVersion, origin: "live", createdAt: new Date().toISOString(), styleSpec: descriptor("style-spec.json", styleBytes), instructions: descriptor("instructions.md", instructionsBytes), references: referenceBytes ? [descriptor("references/approved-shelf.png", referenceBytes)] : [], books };
  validateStartup(startup);
  const startupBytes = Buffer.from(JSON.stringify(startup), "utf8"), startupSha = requireHash(startupBytes);
  const ledger: Ledger = { version: 1, startupSha, startup };
  await store.create(exportPath(startup.exportId), Buffer.from(JSON.stringify(ledger)), "application/json");
  const confirmed = await readLedger(store, startup.exportId);
  if (confirmed.startupSha !== startupSha) throw new Error("Live export ledger write uncertain");
  // JSON and ZIP are reconstructed from the same authoritative ledger; no re-export needed.
  return {startup,startupSha,startupBytes,stream:jsonOnly ? null : await startupZip(store,confirmed)};
}
export async function startupZip(store: CoverStore, ledger: Ledger) {
  const {startup}=ledger;
  if(startup.styleVersion===ILLUSTRATION_STYLE||startup.styleVersion===FINISHED_STYLE) throw new Error("V3/kész front ZIP export nem támogatott.");
  const {styleBytes,instructionsBytes,referenceBytes}=styleResources(startup.styleVersion);
  const startupBytes=Buffer.from(JSON.stringify(startup),"utf8");
  if(requireHash(startupBytes)!==ledger.startupSha) throw new Error("Startup SHA mismatch");
  verifyDescriptor(startup.styleSpec,styleBytes); verifyDescriptor(startup.instructions,instructionsBytes);
  const files:[string,Buffer][]=[["startup.json",startupBytes],["style-spec.json",styleBytes],["instructions.md",instructionsBytes]];
  if(referenceBytes) {if(startup.references.length!==1) throw new Error("Startup reference mismatch");verifyDescriptor(startup.references[0],referenceBytes);files.push(["references/approved-shelf.png",referenceBytes]);}
  else if(startup.references.length) throw new Error("Unexpected Startup reference");
  const zip=new yazl.ZipFile();
  for(const [path,bytes] of files) zip.addBuffer(bytes,path,{mtime:new Date("2000-01-01T00:00:00Z")});
  for(const slot of startup.books) if(slot.existingArtwork) {
    const art=slot.existingArtwork;
    zip.addReadStreamLazy(art.path,{size:art.bytes,mtime:new Date("2000-01-01T00:00:00Z")},cb=>{
      void store.read(assetPath("master",art.sha256,"png"),20_000_000).then(saved=>{
        if(!saved) throw new Error("Existing master missing");verifyDescriptor(art,saved.bytes);cb(null,Readable.from([saved.bytes]));
      }).catch(error=>cb(error,Readable.from([])));
    });
  }
  zip.end();return zip.outputStream;
}

/** Outer KCL envelope for the native one-book direct contract; original ledger bytes remain authoritative. */
export async function singleCoverStartupPackage(store: CoverStore, ledger: Ledger) {
  const { startup } = ledger;
  const finished = startup.styleVersion === FINISHED_STYLE;
  if ((!finished && startup.styleVersion !== ILLUSTRATION_STYLE) || startup.books.length !== 1) throw new Error("Csak a kész front vagy a v3 egykönyves export csomagolható.");
  const slot = startup.books[0];
  const { styleBytes, instructionsBytes, referenceBytes } = styleResources(startup.styleVersion);
  const nativeBytes = Buffer.from(JSON.stringify(startup), "utf8");
  if (requireHash(nativeBytes) !== ledger.startupSha) throw new Error("Startup SHA mismatch");
  verifyDescriptor(startup.styleSpec, styleBytes); verifyDescriptor(startup.instructions, instructionsBytes);
  if (referenceBytes || startup.references.length) throw new Error("Unexpected Startup reference");
  const resultFormat = finished ? "shiori.cover-direct.v3" : "shiori.cover-direct.v2";
  const context: StartupContext = { taskId: startup.exportId, module: "shiori", task: finished ? "finished_cover" : "cover_illustration", createdAt: startup.createdAt, baseSha: startup.baseSha, targetIds: [slot.book.id], relatedIds: [], context: `Egy könyv: ${slot.book.title}. ${startup.styleVersion}; natív ledger: ${startup.exportId}.`, nativeFormat: startup.format, resultFormat, imageSlots: [slot.slotId], limitations: ["A natív JSON bájtjai változatlanok. A külső ZIP nem natív Result ZIP.", "A feliratok és a Hanko ellenőrzése, illetve a natív képátvétel és aktiválás a Borítóműhelyben történik."] };
  const files: StartupFile[] = [
    {path:"TASK.md",role:"task-brief",bytes:Buffer.from(`# Shiori – ${slot.book.title}\n\nExport: ${startup.exportId}\nStartup SHA-256: ${ledger.startupSha}\nKéphely: ${slot.slotId}\n\n${finished ? "Teljes, fedett, álló kész frontborító PNG." : "Önálló, feliratmentes illusztráció PNG a natív layout szerint."}\nA startup.json a natív szerződés, az instructions.md és style-spec.json az irányadó stílusanyag. A schemas/ mappa az aktuális natív sémákat tartalmazza. A GPT-ben készített PNG-t ugyanahhoz az exporthoz vedd át a Borítóműhelyben; a natív Resultot az app az eredeti ledgerből állítja elő. A korábbi master, ha szerepel, referencia, nem új elfogadás.\n`)},
    {path:"startup.json",role:"native-startup",bytes:nativeBytes},
    {path:"style-spec.json",role:"style-spec",bytes:styleBytes},
    {path:"instructions.md",role:"native-instructions",bytes:instructionsBytes},
    {path:"schemas/startup.schema.json",role:"native-startup-schema",bytes:readFileSync(join(resources,finished?"cover-startup-finished.schema.json":"cover-startup-v3.schema.json"))},
    {path:"schemas/result.schema.json",role:"native-result-schema",bytes:readFileSync(join(resources,finished?"cover-finished-direct.schema.json":"cover-illustration-direct.schema.json"))},
  ];
  if (slot.existingArtwork) {
    const art = slot.existingArtwork;
    const saved = await store.read(assetPath("master",art.sha256,"png"),20_000_000);
    if (!saved) throw new Error("Existing master missing");
    verifyDescriptor(art,saved.bytes);
    files.push({path:art.path,role:"existing-artwork",bytes:saved.bytes});
  }
  return buildStartupZip(context,files);
}

type Proposal = { slotId: string; bookId: string; coverInputSha: string; expectedActiveRevision: string | null; outcome: "proposal"; layout: "B" | "D" | "F"; palette: string; concept: string; artwork: Descriptor | {filename:string}; preview?: Descriptor; visualFamily?: string; reviewNotes?: string; typography?:LivingTypography; illustrationDesign?:IllustrationDesign; finishedDesign?:FinishedDesign };
type Skipped = { slotId: string; bookId: string; coverInputSha: string; expectedActiveRevision: string | null; outcome: "skipped"; reason: string };
type Result = { format: string; exportId: string; baseSha: string; styleVersion: string; origin: string; startupSha: string; covers: (Proposal | Skipped)[]; review?: Descriptor };
export type Prepared = { slotId: string; bookId: string; revision: CoverRevision; paths: Record<string, string>; contrastReport?:LivingContrastReport };
export type Preflight = { version: 1; id: string; exportId: string; resultSha: string; startupSha: string; baseSha: string; registryEtag: string; prepared: Prepared[]; skipped: { slotId: string; reason: string }[]; createdAt: string };
type StoredPreflight = Omit<Preflight,"prepared"> & { prepared: (Omit<Prepared,"contrastReport"> & {contrastReport?:StoredLivingContrastReport})[] };
function storedPreflight(preflight:Preflight):StoredPreflight {
  return {...preflight,prepared:preflight.prepared.map(({contrastReport,...p})=>({...p,...(contrastReport===undefined?{}:{contrastReport:encodeLivingContrastReport(contrastReport)})}))};
}
function assertFresh(live: LiveCatalog, registry: CoverRegistry, ledger: Ledger) {
  if (!live.schemaCompatible || live.sha256 !== ledger.startup.baseSha) throw new Error("A katalógus módosult; új export szükséges.");
  const byId = new Map(live.library.books.map(b => [b.id, b]));
  for (const slot of ledger.startup.books) {
    const current = byId.get(slot.book.id); if (!current) throw new Error(`Hiányzó könyv: ${slot.book.id}`);
    const projected = projectCoverBook(current as unknown as Record<string, unknown>, ledger.startup.styleVersion);
    if (coverInputSha(projected.book, projected.display) !== slot.coverInputSha || displaySha(projected.display) !== displaySha(slot.display) || (registry.activeRevisionByBook[slot.book.id] ?? null) !== slot.expectedActiveRevision) throw new Error(`Elavult borítóinput vagy aktív pointer: ${slot.book.id}`);
  }
}
export async function preflightResult(store: CoverStore, live: LiveCatalog, zipPath: string, resultSha: string, id = randomUUID().replaceAll("-", "")): Promise<Preflight> {
  const [{ inspectImportedPreview, inspectMaster, renderCover, RENDERER_VERSION, LIVING_RENDERER_VERSION },
    { inspectIllustration, renderIllustrationCover, illustrationRendererVersion },
    { inspectFinishedCover, renderFinishedCover, FINISHED_RENDERER_VERSION }] = await Promise.all([
    import("./renderer.ts"), import("./illustration-renderer.ts"), import("./finished-renderer.ts"),
  ]);
  const existing = await findPreflight(store, id);
  if (existing) { if (existing.resultSha !== resultSha) throw new Error("Preflight hash conflict"); return existing; }
  const directPayload = await openDirectPayload(zipPath);
  const archive = directPayload ?? await openCoverZip(zipPath);
  try {
    const manifestBytes=await archive.read("result.json");
    if(manifestBytes.length>250_000) throw new Error("Result JSON exceeds limit");
    const result = parseStrictJson(manifestBytes); validateResult(result);
    const manifest = result as Result;
    const direct=manifest.format==="shiori.cover-direct.v1"||manifest.format==="shiori.cover-direct.v2"||manifest.format==="shiori.cover-direct.v3", living=isLivingStyle(manifest.styleVersion),illustration=manifest.styleVersion===ILLUSTRATION_STYLE,finished=manifest.styleVersion===FINISHED_STYLE;
    if(finished && (!directPayload||!validFinishedDesign(manifest.covers[0]?.outcome==="proposal"?manifest.covers[0].finishedDesign:undefined))) throw new Error("Érvénytelen kész frontborító.");
    if(illustration && (!directPayload||!validIllustrationDesign(manifest.covers[0]?.outcome==="proposal"?manifest.covers[0].illustrationDesign:undefined))) throw new Error("Érvénytelen v3 közvetlen illusztráció.");
    if (manifest.origin !== "live" || (directPayload && !direct)) throw new Error("Offline vagy eltérő stílusú Result.");
    const ledger = await readLedger(store, manifest.exportId), { registry, etag } = await readRegistry(store);
    if (manifest.styleVersion !== ledger.startup.styleVersion || manifest.baseSha !== ledger.startup.baseSha || manifest.startupSha !== ledger.startupSha) throw new Error("Result identity mismatch");
    assertFresh(live, registry, ledger);
    const expectedFiles = new Set(direct ? ["result.json"] : ["result.json", "review.md"]); const prepared: Prepared[] = [], skipped: Preflight["skipped"] = [];
    if (manifest.covers.length !== ledger.startup.books.length) throw new Error("Result slot count mismatch");
    const bySlot = new Map(ledger.startup.books.map(slot => [slot.slotId, slot])); const seen = new Set<string>();
    for (const item of manifest.covers) {
      const slot = bySlot.get(item.slotId);
      if (!slot || seen.has(item.slotId) || item.bookId !== slot.book.id || item.coverInputSha !== slot.coverInputSha || item.expectedActiveRevision !== slot.expectedActiveRevision) throw new Error(`Result slot mismatch: ${item.slotId}`);
      seen.add(item.slotId);
      if (item.outcome === "skipped") { skipped.push({ slotId: item.slotId, reason: item.reason }); continue; }
      const artPath = `covers/${item.slotId}.png`, previewPath = `previews/${item.slotId}.webp`;
      if(living && !validFamilyPalette(item.visualFamily,item.palette,manifest.styleVersion)) throw new Error(`Invalid visual family/palette: ${item.slotId}`);
      if(direct ? !("filename" in item.artwork) || item.artwork.filename!==`${item.slotId}.png` : !("path" in item.artwork) || item.artwork.path!==artPath || item.preview?.path!==previewPath) throw new Error(`Result asset path mismatch: ${item.slotId}`);
      expectedFiles.add(artPath);
      if(!direct) expectedFiles.add(previewPath);
    }
    if (archive.files.size !== expectedFiles.size || [...archive.files].some(name => !expectedFiles.has(name))) throw new Error("Unexpected Result file");
    if(!direct) { const reviewBytes=await archive.read("review.md"); if(!manifest.review || manifest.review.path!=="review.md") throw new Error("Review path mismatch"); verifyDescriptor(manifest.review,reviewBytes);inspectReviewMarkdown(reviewBytes); }
    for (const item of manifest.covers) {
      if(item.outcome==="skipped") continue;
      const slot=bySlot.get(item.slotId)!;
      const artPath=`covers/${item.slotId}.png`, previewPath=`previews/${item.slotId}.webp`;
      const master=await archive.read(artPath); if(!illustration&&!finished) await inspectMaster(master);
      let importedPreview:Buffer|undefined;
      if(!direct) {
        if(!("path" in item.artwork)||!item.preview) throw new Error("Missing legacy preview");
        importedPreview=await archive.read(previewPath);
        verifyDescriptor(item.artwork,master);verifyDescriptor(item.preview,importedPreview);await inspectImportedPreview(importedPreview);
      }
      if((item.layout==="F")!==finished) throw new Error("Invalid cover layout for style");
      const rendered: {composed:Buffer;preview:Buffer;thumbnail:Buffer;contrastReport?:LivingContrastReport}=finished ? await renderFinishedCover(master,item.finishedDesign!) : item.layout==="F" ? (()=>{throw new Error("Invalid illustration layout");})() : illustration ? await renderIllustrationCover(master,slot.display,item.layout,item.palette,item.illustrationDesign!) : await renderCover(master,slot.display,item.layout,item.palette,manifest.styleVersion,item.typography);
      const saved = {
        master: await saveImmutable(store, "master", master, "png", "image/png"),
        ...(importedPreview ? {importedPreview:await saveImmutable(store,"imported-preview",importedPreview,"webp","image/webp")} : {}),
        composed: await saveImmutable(store, "composed", rendered.composed, "png", "image/png"),
        preview: await saveImmutable(store, "preview", rendered.preview, "webp", "image/webp"),
        thumbnail: await saveImmutable(store, "thumbnail", rendered.thumbnail, "webp", "image/webp"),
      };
      const immutable = { bookId: slot.book.id, artworkSha: saved.master.hash, coverInputSha: slot.coverInputSha, displaySha: displaySha(slot.display), visibilitySha: coverVisibilitySha(slot.book, slot.display), layout: item.layout, palette: item.palette, styleVersion:manifest.styleVersion, rendererVersion:finished ? FINISHED_RENDERER_VERSION : illustration ? illustrationRendererVersion(item.illustrationDesign!) : living ? LIVING_RENDERER_VERSION : RENDERER_VERSION, ...(finished ? {visualFamily:item.visualFamily,finishedDesign:item.finishedDesign} : illustration ? {visualFamily:item.visualFamily,illustrationDesign:item.illustrationDesign} : living ? {visualFamily:item.visualFamily,typography:item.typography??defaultLivingTypography} : {}) };
      const revision: CoverRevision = { ...immutable, revisionId: revisionId(immutable), status: "staged", parentRevision: slot.expectedActiveRevision, sourceExportId: manifest.exportId, createdAt: new Date().toISOString(), concept: item.concept, assets: { master: saved.master.hash, ...(saved.importedPreview ? {importedPreview:saved.importedPreview.hash} : {}), composed: saved.composed.hash, preview: saved.preview.hash, thumbnail: saved.thumbnail.hash } };
      prepared.push({ slotId: item.slotId, bookId: item.bookId, revision, ...("contrastReport" in rendered && rendered.contrastReport ? {contrastReport:rendered.contrastReport}:{}), paths: Object.fromEntries(Object.entries(saved).map(([role, asset]) => [role, asset.path])) });
    }
    const preflight: Preflight = { version: 1, id, exportId: manifest.exportId, resultSha, startupSha: manifest.startupSha, baseSha: manifest.baseSha, registryEtag: etag, prepared, skipped, createdAt: new Date().toISOString() };
    try { await store.create(preflightPath(preflight.id), Buffer.from(JSON.stringify(storedPreflight(preflight))), "application/json"); }
    catch (error) {
      const saved = await findPreflight(store, id);
      if (!saved || saved.resultSha !== resultSha) throw error;
      return saved;
    }
    return preflight;
  } finally { await archive.close(); }
}
export async function findPreflight(store: CoverStore, id: string): Promise<Preflight | null> {
  if (!/^[a-f0-9]{32}$/.test(id)) throw new Error("Invalid preflight ID");
  const saved = await store.read(preflightPath(id), 5_000_000); if (!saved) return null;
  const value = parseStrictJson(saved.bytes) as StoredPreflight;
  if (!value || value.version !== 1 || value.id !== id || !SHA.test(value.resultSha) || !Array.isArray(value.prepared)) throw new Error("Corrupt preflight");
  return {...value,prepared:value.prepared.map(({contrastReport,...p})=>({...p,...(contrastReport===undefined?{}:{contrastReport:decodeLivingContrastReport(contrastReport)})}))};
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
      if (revisionId(prepared.revision) !== prior.revisionId ||
          Object.entries(prepared.revision.assets).some(([role, hash]) => role!=="importedPreview" && prior.assets[role as keyof CoverRevision["assets"]] !== hash) ||
          (prior.assets.importedPreview && prepared.revision.assets.importedPreview && prior.assets.importedPreview !== prepared.revision.assets.importedPreview)) throw new Error(`Revízióazonosító konfliktus: ${prepared.slotId}`);
      continue;
    }
    next.revisions[prepared.revision.revisionId] = prepared.revision;
  }
  next.receipts[preflight.exportId] = { resultSha: preflight.resultSha, revisionIds: preflight.prepared.map(p => p.revision.revisionId), skipped: preflight.skipped };
  assertRegistry(next);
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
      const projected = projectCoverBook(source as unknown as Record<string, unknown>, revision.styleVersion);
      const currentDisplaySha = displaySha(projected.display);
      const compatible = action === "activate"
        ? revision.coverInputSha === coverInputSha(projected.book, projected.display)
        : revision.visibilitySha ? revision.visibilitySha === coverVisibilitySha(projected.book, projected.display) : revision.coverInputSha === coverInputSha(projected.book, projected.display);
      if (!compatible || revision.displaySha !== currentDisplaySha) throw new Error("Elavult címsor vagy könyvinput; új export szükséges.");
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
/** Read-only compatibility for historical revision IDs; a missing or invalid ledger keeps the strict original fallback. */
export async function legacyVisibilityByRevision(store: CoverStore, registry: CoverRegistry, selection?: { bookId: string; revisionId: string }): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const ledgers = new Map<string, Promise<Ledger>>();
  const ids = selection
    ? (Object.hasOwn(registry.activeRevisionByBook, selection.bookId) && registry.activeRevisionByBook[selection.bookId] === selection.revisionId ? [selection.revisionId] : [])
    : Object.values(registry.activeRevisionByBook);
  for (const id of ids) {
    const revision = registry.revisions[id];
    if (!revision || revision.visibilitySha) continue;
    try {
      let ledger = ledgers.get(revision.sourceExportId);
      if (!ledger) { ledger = readLedger(store, revision.sourceExportId); ledgers.set(revision.sourceExportId, ledger); }
      const source = (await ledger).startup;
      const slot = source.books.find(item => item.book.id === revision.bookId && item.coverInputSha === revision.coverInputSha && displaySha(item.display) === revision.displaySha);
      if (source.styleVersion === revision.styleVersion && slot) result[id] = coverVisibilitySha(slot.book, slot.display);
    } catch { /* The historical cover remains subject to its original full-input guard. */ }
  }
  return result;
}
export function activeView(registry: CoverRegistry, live: LiveCatalog, legacyVisibility: Record<string, string> = {}) {
  const byId: Record<string, ActiveCoverView> = {};
  for (const source of live.library.books) {
    const { book, display } = projectCoverBook(source as unknown as Record<string, unknown>, registry.revisions[registry.activeRevisionByBook[source.id]]?.styleVersion);
    const revision = activeCoverForBook(registry, book, display, legacyVisibility);
    if (revision) byId[book.id] = { revisionId: revision.revisionId, url: `/api/shiori/cover?bookId=${encodeURIComponent(book.id)}&revisionId=${revision.revisionId}&size=cover`, thumbnailUrl: `/api/shiori/cover?bookId=${encodeURIComponent(book.id)}&revisionId=${revision.revisionId}&size=thumbnail`, ...(isLivingStyle(revision.styleVersion) && Object.hasOwn(livingPalettes,revision.palette) ? {styleVersion:revision.styleVersion, ...livingSpinePalette(revision.palette)} : {}) };
  }
  return byId;
}
