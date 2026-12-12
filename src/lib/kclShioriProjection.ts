import "server-only";
import { readKclShiori } from "./kclShioriStore.ts";
import { publicShioriJson } from "./shioriPrivateState.ts";
import { workspaceCoverStore } from "@/features/shiori/covers/store";
import { activeView, legacyVisibilityByRevision, readRegistry, RegistryNotInitialized } from "@/features/shiori/covers/workflow";
import { PREFIX, REGISTRY_PATH, coverVisibilitySha, projectCoverBook, sha256 } from "@/features/shiori/covers/core";
import { assessShioriCover, diffShioriBooks } from "./kclShioriDiff.ts";
import { readRepoShiori } from "./kclShioriRepo.ts";
import type { SpiritLibrary } from "./spiritSchema.ts";
import { approvedKclMigrationImport } from "./kclMigrationApproval";
import { readKclOwnerAdoption } from "./kclOwnerAdoption";
import { fileWorkspace } from "./kclWorkspace";

type ProjectedFile = { path: string; bytes: Buffer; sha256: string };
const file = (path: string, bytes: Buffer): ProjectedFile => ({ path, bytes, sha256: sha256(bytes) });

/** Freeze a public Shiori candidate in memory. This function never writes to the repo or remote. */
export async function projectKclShiori(root: string) {
  const snapshot = await readKclShiori(root);
  const store = workspaceCoverStore(root);
  const { registry, etag } = await readRegistry(store);
  const live = { library: snapshot.library, sha256: snapshot.sha256, schemaCompatible: true };
  const legacyVisibility = await legacyVisibilityByRevision(store, registry);
  const active = activeView(registry, live, legacyVisibility);
  const catalogueIds = new Set(snapshot.library.books.map(book => book.id));
  for (const bookId of Object.keys(registry.activeRevisionByBook)) {
    if (!catalogueIds.has(bookId) || !active[bookId]) throw new Error(`Shiori active cover requires review: ${bookId}`);
  }
  const assets = new Map<string, ProjectedFile>();
  const covers = [] as Array<{ bookId: string; revisionId: string; styleVersion: string; layout: string; palette: string; displaySha: string; visibilitySha: string; coverPath: string; thumbnailPath: string }>;
  for (const source of snapshot.library.books) {
    const view = active[source.id];
    if (!view) continue;
    const revision = registry.revisions[view.revisionId];
    const { book, display } = projectCoverBook(source as unknown as Record<string, unknown>, revision.styleVersion);
    const coverPath = `content/shiori/covers/${revision.assets.composed}.png`;
    const thumbnailPath = `content/shiori/covers/${revision.assets.thumbnail}.webp`;
    for (const [role, hash, ext, publicPath] of [["composed", revision.assets.composed, "png", coverPath], ["thumbnail", revision.assets.thumbnail, "webp", thumbnailPath]] as const) {
      const saved = await store.read(`${PREFIX}assets/${role}/${hash}.${ext}`, 20_000_000);
      if (!saved || sha256(saved.bytes) !== hash) throw new Error(`Shiori active cover asset missing or corrupt: ${source.id}`);
      assets.set(`public/${publicPath}`, file(`public/${publicPath}`, saved.bytes));
    }
    covers.push({ bookId: source.id, revisionId: revision.revisionId, styleVersion: revision.styleVersion, layout: revision.layout, palette: revision.palette, displaySha: revision.displaySha, visibilitySha: revision.visibilitySha ?? legacyVisibility[revision.revisionId] ?? coverVisibilitySha(book, display), coverPath: `/${coverPath}`, thumbnailPath: `/${thumbnailPath}` });
  }
  covers.sort((a, b) => a.bookId.localeCompare(b.bookId, "hu"));
  const files = [
    file("data/content/shiori/covers.json", Buffer.from(`${JSON.stringify({ format: "kcl.shiori.covers.v1", covers }, null, 2)}\n`, "utf8")),
    file("data/content/shiori/library.json", Buffer.from(publicShioriJson(snapshot.library), "utf8")),
    ...[...assets.values()].sort((a, b) => a.path.localeCompare(b.path)),
  ];
  const current = await readKclShiori(root);
  const currentRegistry = await store.read(REGISTRY_PATH, 5_000_000);
  if (current.workspaceSha !== snapshot.workspaceSha || !currentRegistry || currentRegistry.etag !== etag) {
    throw new Error("Shiori workspace changed during projection");
  }
  const approval = snapshot.fullInventoryVerified && snapshot.evidenceReceiptSha && snapshot.sourceExportSha
    ? await approvedKclMigrationImport(root, "shiori", snapshot.evidenceReceiptSha, snapshot.sourceExportSha) : false;
  const expectedSource = process.env.KCL_SHIORI_TRUSTED_SOURCE_ID;
  const adoption = await readKclOwnerAdoption(root);
  const registryFile = adoption ? await fileWorkspace(root).read(`private/${REGISTRY_PATH}`, 5_000_000) : null;
  // The signed receipt anchors the initial workspace. Native CAS edits and cover transitions
  // may then advance the accepted local source without re-signing the migration baseline.
  const ownerAdopted = !!adoption && snapshot.source === "fixture" && !!registryFile;
  return { source: snapshot.source, acceptedSha: snapshot.sha256, files, covers,
    readyForRelease: !!approval && !!expectedSource && expectedSource === snapshot.sourceIdentity || ownerAdopted };
}

/** Review the local accepted source against the released repo before creating a candidate. */
export async function reviewKclShiori(root: string, repo = process.cwd()) {
  const snapshot = await readKclShiori(root);
  const store = workspaceCoverStore(root);
  const { registry, etag } = await readRegistry(store);
  const legacyVisibility = await legacyVisibilityByRevision(store, registry);
  let baseline: Awaited<ReturnType<typeof readRepoShiori>> | null = null;
  try { baseline = await readRepoShiori(repo); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  const currentBooks = JSON.parse(publicShioriJson(snapshot.library)).books as Array<Record<string, unknown> & { id: string; title: string; author: string }>;
  const baselineBooks = baseline ? JSON.parse(publicShioriJson(baseline.library)).books as typeof currentBooks : [];
  const diff = diffShioriBooks(baselineBooks, currentBooks);
  const changed = new Set(diff.map(row => row.bookId));
  const covers = currentBooks.map(book => {
    const activeId = registry.activeRevisionByBook[book.id] ?? null;
    const revision = activeId ? registry.revisions[activeId] : null;
    const identity = revision ? { ...revision, visibilitySha: revision.visibilitySha ?? legacyVisibility[revision.revisionId] } : null;
    return { bookId: book.id, changed: changed.has(book.id), activeRevision: activeId, ...assessShioriCover(book, identity) };
  });
  const removedActive = Object.keys(registry.activeRevisionByBook).filter(bookId => !currentBooks.some(book => book.id === bookId));
  const reviewActive = covers.filter(item => item.activeRevision && item.state !== "unchanged");
  const blocked = reviewActive.length > 0 || removedActive.length > 0;
  const releaseBlockers: string[] = [];
  if (reviewActive.length) releaseBlockers.push(`${reviewActive.length} aktív borító felülvizsgálandó.`);
  if (removedActive.length) releaseBlockers.push(`${removedActive.length} eltávolított könyvhöz még aktív borító tartozik.`);
  const pendingCovers = Object.values(registry.revisions).filter(item => item.status === "staged" || item.status === "approved")
    .map(item => ({ bookId: item.bookId, revisionId: item.revisionId, status: item.status }));
  const priorCovers = new Map((baseline?.covers ?? []).map(item => [item.bookId, item.revisionId]));
  const activeChanges = baseline ? [...new Set([...priorCovers.keys(), ...Object.keys(registry.activeRevisionByBook)])].sort().flatMap(bookId => {
    const before = priorCovers.get(bookId) ?? null, after = registry.activeRevisionByBook[bookId] ?? null;
    return before === after ? [] : [{ bookId, before, after }];
  }) : null;
  const current = await readKclShiori(root), currentRegistry = await store.read(REGISTRY_PATH, 5_000_000);
  if (current.workspaceSha !== snapshot.workspaceSha || !currentRegistry || currentRegistry.etag !== etag) throw new Error("Shiori workspace changed during review");
  const candidate = blocked ? null : await projectKclShiori(root);
  if (!candidate?.readyForRelease) releaseBlockers.unshift(snapshot.fullInventoryVerified
    ? "A Shiori teljes aláírt forrása megvan, de a jóváhagyott importnyugta vagy a külön konfigurált forrásazonosság hiányzik."
    : "A Shiori teljes könyv+borító forrásának független migrációs bizonyítéka hiányzik; a tárolt source címke önmagában nem elegendő.");
  if (candidate) {
    const finalSnapshot = await readKclShiori(root), finalRegistry = await store.read(REGISTRY_PATH, 5_000_000);
    if (candidate.acceptedSha !== snapshot.sha256 || finalSnapshot.workspaceSha !== snapshot.workspaceSha || finalRegistry?.etag !== etag)
      throw new Error("Shiori workspace changed between review and projection");
  }
  return { baselineSha: baseline?.sha256 ?? null, acceptedSha: snapshot.sha256, diff, covers, blocked, candidate,
    releaseBlockers, pendingCovers, removedActive, activeChanges,
    books: currentBooks.map(book => ({ id: book.id, title: book.title })) };
}

/** Native import preview uses the same cover identity before it accepts a catalogue edit. */
export async function previewKclShioriEdit(root: string, before: SpiritLibrary, after: SpiritLibrary) {
  const store = workspaceCoverStore(root);
  const saved = await readRegistry(store).catch(error => { if (error instanceof RegistryNotInitialized) return null; throw error; });
  const registry = saved?.registry ?? { version: 1 as const, revisions: {}, activeRevisionByBook: {}, receipts: {} };
  const etag = saved?.etag ?? null;
  const legacyVisibility = saved ? await legacyVisibilityByRevision(store, registry) : {};
  const oldBooks = JSON.parse(publicShioriJson(before)).books as Array<Record<string, unknown> & { id: string; title: string; author: string }>;
  const newBooks = JSON.parse(publicShioriJson(after)).books as typeof oldBooks;
  const diff = diffShioriBooks(oldBooks, newBooks);
  const changed = new Set(diff.map(row => row.bookId));
  const covers = newBooks.filter(book => changed.has(book.id)).map(book => {
    const activeId = registry.activeRevisionByBook[book.id] ?? null;
    const revision = activeId ? registry.revisions[activeId] : null;
    const identity = revision ? { ...revision, visibilitySha: revision.visibilitySha ?? legacyVisibility[revision.revisionId] } : null;
    return { bookId: book.id, activeRevision: activeId, ...assessShioriCover(book, identity) };
  });
  const currentRegistry = await store.read(REGISTRY_PATH, 5_000_000);
  if ((currentRegistry?.etag ?? null) !== etag) throw new Error("Shiori cover registry changed during preview");
  return { diff, covers };
}
