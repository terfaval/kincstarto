import { activeCoverForBook, PREFIX, projectCoverBook, sha256, type CoverRegistry } from "./core.ts";
import type { CoverStore } from "./store.ts";
import type { LiveCatalog } from "./workflow.ts";

export async function resolvePublicCover(store: CoverStore, live: LiveCatalog, registry: CoverRegistry, bookId: string, revisionId: string, size: "cover" | "thumbnail", legacyVisibility: Record<string, string> = {}) {
  const source = live.library.books.find(book => book.id === bookId);
  if (!source) return null;
  const { book, display } = projectCoverBook(source as unknown as Record<string, unknown>, registry.revisions[registry.activeRevisionByBook[bookId]]?.styleVersion);
  const current = activeCoverForBook(registry, book, display, legacyVisibility);
  if (!current || current.revisionId !== revisionId) return null;
  const role = size === "cover" ? "composed" : "thumbnail", hash = current.assets[role], ext = size === "cover" ? "png" : "webp";
  const saved = await store.read(`${PREFIX}assets/${role}/${hash}.${ext}`, 20_000_000);
  if (!saved || sha256(saved.bytes) !== hash) throw new Error("Active cover asset integrity failure");
  return { bytes: saved.bytes, contentType: size === "cover" ? "image/png" : "image/webp" };
}
