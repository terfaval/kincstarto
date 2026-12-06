import "server-only";
import { readSpiritJsonBlob } from "@/lib/spiritJsonBlob";
import { privateShioriReady, readShioriPrivateBlob } from "@/lib/shioriPrivateBlob";
import { publicShioriHasPersonalFields } from "@/lib/shioriPrivateState";
import { coverEnabled, serverCoverStore } from "./store.ts";
import { activeView, readRegistry, RegistryNotInitialized, type LiveCatalog } from "./workflow.ts";
import { coverInputSha, projectCoverBook } from "./core.ts";
import type { SpiritLibrary } from "@/lib/spiritSchema";

export async function readPublicCoverCatalog(): Promise<LiveCatalog> {
  if (!privateShioriReady()) throw new Error("A Shiori privát split még nem kész.");
  const live = await readSpiritJsonBlob();
  if (!live.schemaCompatible || publicShioriHasPersonalFields(JSON.parse(live.raw))) throw new Error("A hiteles katalógus nem kompatibilis vagy személyes mezőt tartalmaz.");
  return { library: live.library, sha256: live.sha256, schemaCompatible: live.schemaCompatible };
}
export async function readLiveCoverCatalog(): Promise<LiveCatalog> {
  const live = await readPublicCoverCatalog();
  await readShioriPrivateBlob();
  return live;
}
/** Fail-closed public view: only minimal, current active URLs, never registry contents. */
export async function coverViewForPage(pageLibrary: SpiritLibrary) {
  if (!coverEnabled()) return {};
  try {
    const live = await readPublicCoverCatalog();
    const { registry } = await readRegistry(serverCoverStore());
    const active = activeView(registry, live);
    const freshById = new Map(live.library.books.map(b => [b.id, b]));
    for (const book of pageLibrary.books) {
      const current = freshById.get(book.id);
      if (!current) { delete active[book.id]; continue; }
      const a = projectCoverBook(book as unknown as Record<string, unknown>), b = projectCoverBook(current as unknown as Record<string, unknown>);
      if (coverInputSha(a.book, a.display) !== coverInputSha(b.book, b.display)) delete active[book.id];
    }
    return active;
  } catch (error) {
    if (!(error instanceof RegistryNotInitialized)) console.error("[shiori-cover-view]", error instanceof Error ? error.name : "unknown");
    return {};
  }
}
