import "server-only";
import { readSpiritJsonBlob } from "@/lib/spiritJsonBlob";
import { privateShioriReady, readShioriPrivateBlob } from "@/lib/shioriPrivateBlob";
import { publicShioriHasPersonalFields } from "@/lib/shioriPrivateState";
import { coverEnabled, serverCoverStore } from "./store.ts";
import { activeView, legacyVisibilityByRevision, readRegistry, RegistryNotInitialized, type LiveCatalog } from "./workflow.ts";
import { coverVisibilitySha, projectCoverBook } from "./core.ts";
import type { SpiritLibrary } from "@/lib/spiritSchema";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { readKclShiori } from "@/lib/kclShioriStore";
import { readRepoShiori } from "@/lib/kclShioriRepo";
import { publicShioriJson } from "@/lib/shioriPrivateState";
import { sha256 } from "./core.ts";
import { isLivingStyle, livingPalettes, livingSpinePalette } from "./styles.ts";

export async function readPublicCoverCatalog(): Promise<LiveCatalog> {
  const localRoot = kclLocalRoot();
  if (localRoot) {
    const local = await readKclShiori(localRoot);
    return { library: local.library, sha256: local.sha256, schemaCompatible: true };
  }
  if (process.env.KCL_SHIORI_REPO_READ === "1") {
    const release = await readRepoShiori();
    return { library: release.library, sha256: release.sha256, schemaCompatible: true };
  }
  if (!privateShioriReady()) throw new Error("A Shiori privát split még nem kész.");
  const live = await readSpiritJsonBlob();
  if (!live.schemaCompatible || publicShioriHasPersonalFields(JSON.parse(live.raw))) throw new Error("A hiteles katalógus nem kompatibilis vagy személyes mezőt tartalmaz.");
  return { library: live.library, sha256: live.sha256, schemaCompatible: live.schemaCompatible };
}
export async function readLiveCoverCatalog(): Promise<LiveCatalog> {
  if (process.env.KCL_SHIORI_REPO_READ === "1") throw new Error("KCL repo módban nincs szerkesztői katalógus.");
  const live = await readPublicCoverCatalog();
  if (!kclLocalRoot()) await readShioriPrivateBlob();
  return live;
}
/** Fail-closed public view: only minimal, current active URLs, never registry contents. */
export async function coverViewForPage(pageLibrary: SpiritLibrary) {
  if (!coverEnabled()) return {};
  try {
    if (process.env.KCL_SHIORI_REPO_READ === "1") {
      const release = await readRepoShiori();
      if (sha256(publicShioriJson(pageLibrary)) !== release.sha256) return {};
      return Object.fromEntries(release.covers.map(cover => [cover.bookId, {
        revisionId: cover.revisionId,
        url: `/api/shiori/cover?bookId=${encodeURIComponent(cover.bookId)}&revisionId=${cover.revisionId}&size=cover`,
        thumbnailUrl: `/api/shiori/cover?bookId=${encodeURIComponent(cover.bookId)}&revisionId=${cover.revisionId}&size=thumbnail`,
        ...(isLivingStyle(cover.styleVersion) && Object.hasOwn(livingPalettes, cover.palette) ? { styleVersion: cover.styleVersion, ...livingSpinePalette(cover.palette) } : {}),
      }]));
    }
    const live = await readPublicCoverCatalog();
    const store = serverCoverStore();
    const { registry } = await readRegistry(store);
    const active = activeView(registry, live, await legacyVisibilityByRevision(store, registry));
    const freshById = new Map(live.library.books.map(b => [b.id, b]));
    for (const book of pageLibrary.books) {
      const current = freshById.get(book.id);
      if (!current) { delete active[book.id]; continue; }
      const style = registry.revisions[registry.activeRevisionByBook[book.id]]?.styleVersion;
      const a = projectCoverBook(book as unknown as Record<string, unknown>, style), b = projectCoverBook(current as unknown as Record<string, unknown>, style);
      if (coverVisibilitySha(a.book, a.display) !== coverVisibilitySha(b.book, b.display)) delete active[book.id];
    }
    return active;
  } catch (error) {
    if (!(error instanceof RegistryNotInitialized)) console.error("[shiori-cover-view]", error instanceof Error ? error.name : "unknown");
    return {};
  }
}
