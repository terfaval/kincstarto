import { LIVING_STYLE, ILLUSTRATION_STYLE, FINISHED_STYLE, validFinishedDesign, type FinishedDesign, isLivingStyle, validIllustrationDesign, type IllustrationDesign, livingEditionCredit, validFamilyPalette, validLivingTypography, type LivingTypography } from "./styles.ts";
import { createHash } from "node:crypto";

export const STYLE_VERSION = "shiori-cover-classic-v1";
export const PREFIX = "spirit/cover-studio/v1/";
export const REGISTRY_PATH = `${PREFIX}registry.json`;
export const SHA = /^[a-f0-9]{64}$/;
export const sha256 = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");

/** Python json.dumps(sort_keys=True,separators=(',',':'),ensure_ascii=False) for this contract's data. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "boolean" || typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new Error("Canonical JSON requires a safe integer");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(obj[key])}`).join(",")}}`;
  }
  throw new Error("Unsupported canonical JSON value");
}

// Matches the normative cover-startup.book allowlist; keep editorial and reading-state schemas separate.
export const BOOK_FIELDS = ["id", "title", "author", "author_display_short", "translator", "original_title", "original_year", "publisher", "year", "edition", "isbn", "page_count", "tradition", "level", "language", "format", "summary_short", "summary_long", "recommendation", "themes", "tags", "related", "prerequisites", "cautions"] as const;
export type CoverBook = Record<string, unknown> & { id: string; title: string; author: string };
export type CoverDisplay = { title: string; author: string | null; translator: string | null };
export function projectCoverBook(source: Record<string, unknown>, styleVersion = STYLE_VERSION): { book: CoverBook; display: CoverDisplay } {
  const book: Record<string, unknown> = {};
  for (const key of BOOK_FIELDS) if (source[key] !== undefined && source[key] !== null) book[key] = source[key];
  if (typeof book.id !== "string" || typeof book.title !== "string" || typeof book.author !== "string") throw new Error("Incomplete cover book");
  const authorText = isLivingStyle(styleVersion) ? livingEditionCredit(book as CoverBook) : typeof book.author_display_short === "string" ? book.author_display_short : book.author;
  const author = /^(ismeretlen|unknown)( szerző| author)?$/i.test(authorText.trim()) ? null : authorText;
  const translator = typeof book.translator === "string" && !authorText.includes("ford.") ? book.translator : null;
  return { book: book as CoverBook, display: { title: book.title, author, translator } };
}
export const coverInputSha = (book: CoverBook, display: CoverDisplay) => sha256(Buffer.from(canonicalJson({ book, display }), "utf8"));
export const displaySha = (display: CoverDisplay) => sha256(Buffer.from(canonicalJson(display), "utf8"));
// Only fields that identify the edition or appear on the accepted cover belong here.
// The full coverInputSha remains the freshness guard for in-flight imports.
const EDITION_FIELDS = ["id", "publisher", "year", "edition", "isbn", "language", "format"] as const;
export function coverVisibilitySha(book: CoverBook, display: CoverDisplay) {
  const edition: Record<string, unknown> = {};
  for (const key of EDITION_FIELDS) if (book[key] !== undefined && book[key] !== null) edition[key] = book[key];
  return sha256(Buffer.from(canonicalJson({ edition, display }), "utf8"));
}

export type ImmutableRevision = { bookId: string; artworkSha: string; coverInputSha: string; displaySha: string; visibilitySha?: string; layout: "B" | "D" | "F"; palette: string; styleVersion: string; rendererVersion: string; visualFamily?: string; typography?: LivingTypography; illustrationDesign?:IllustrationDesign; finishedDesign?:FinishedDesign };
export const revisionId = (revision: ImmutableRevision) => sha256(Buffer.from(canonicalJson({
  bookId: revision.bookId, artworkSha: revision.artworkSha, coverInputSha: revision.coverInputSha,
  displaySha: revision.displaySha, ...(revision.visibilitySha ? { visibilitySha: revision.visibilitySha } : {}), layout: revision.layout, palette: revision.palette,
  styleVersion: revision.styleVersion, rendererVersion: revision.rendererVersion,
  ...(revision.styleVersion === FINISHED_STYLE ? {visualFamily:revision.visualFamily,finishedDesign:revision.finishedDesign} : revision.styleVersion === ILLUSTRATION_STYLE ? {visualFamily:revision.visualFamily,illustrationDesign:revision.illustrationDesign} : revision.styleVersion === LIVING_STYLE ? { visualFamily: revision.visualFamily, ...(revision.typography ? {typography:revision.typography} : {}) } : {}),
}), "utf8"));
export type CoverStatus = "staged" | "approved" | "active" | "superseded" | "rejected";
export type CoverRevision = ImmutableRevision & { revisionId: string; status: CoverStatus; parentRevision: string | null; sourceExportId: string; createdAt: string; assets: { master: string; importedPreview?: string; composed: string; preview: string; thumbnail: string }; concept?: string };
export type CoverRegistry = { version: 1; revisions: Record<string, CoverRevision>; activeRevisionByBook: Record<string, string>; receipts: Record<string, { resultSha: string; revisionIds: string[]; skipped: { slotId: string; reason: string }[] }> };
export const emptyRegistry = (): CoverRegistry => ({ version: 1, revisions: {}, activeRevisionByBook: {}, receipts: {} });
export function assertRegistry(value: unknown): CoverRegistry {
  if (!value || typeof value !== "object") throw new Error("Invalid cover registry");
  const r = value as CoverRegistry;
  if (r.version !== 1 || !r.revisions || !r.activeRevisionByBook || !r.receipts || Array.isArray(r.revisions)) throw new Error("Invalid cover registry");
  for (const [id, revision] of Object.entries(r.revisions)) {
    if (revision.styleVersion !== STYLE_VERSION && !isLivingStyle(revision.styleVersion)) throw new Error("Unknown cover revision style");
    if (revision.styleVersion===FINISHED_STYLE ? (!validFinishedDesign(revision.finishedDesign)||revision.layout!=="F"||revision.typography!==undefined||revision.illustrationDesign!==undefined) : (revision.finishedDesign!==undefined||revision.layout==="F")) throw new Error("Invalid finished cover design");
    if (revision.styleVersion===ILLUSTRATION_STYLE ? (!validIllustrationDesign(revision.illustrationDesign)||revision.typography!==undefined) : revision.illustrationDesign!==undefined) throw new Error("Invalid illustration design");
    if (isLivingStyle(revision.styleVersion)) {
      if (revision.typography!==undefined && !validLivingTypography(revision.typography)) throw new Error("Invalid typography");
      if (!validFamilyPalette(revision.visualFamily, revision.palette, revision.styleVersion) || !revision.rendererVersion.startsWith(revision.styleVersion===FINISHED_STYLE?"shiori-render-curated-v1-":revision.styleVersion===ILLUSTRATION_STYLE?"shiori-render-living-v3-":"shiori-render-living-v2-")) throw new Error("Invalid Living Cloth family/palette/renderer");
      if (!revision.assets || revision.assets.master !== revision.artworkSha || [revision.assets.master,revision.assets.composed,revision.assets.preview,revision.assets.thumbnail].some(x=>typeof x!=="string"||!SHA.test(x)) || (revision.assets.importedPreview!==undefined&&!SHA.test(revision.assets.importedPreview))) throw new Error("Invalid Living Cloth assets");
    }
    if (!SHA.test(id) || revision.revisionId !== id || revisionId(revision) !== id || !["staged", "approved", "active", "superseded", "rejected"].includes(revision.status)) throw new Error("Corrupt cover revision");
    if (revision.visibilitySha !== undefined && !SHA.test(revision.visibilitySha)) throw new Error("Invalid cover visibility hash");
  }
  for (const [bookId, id] of Object.entries(r.activeRevisionByBook)) if (r.revisions[id]?.bookId !== bookId || r.revisions[id]?.status !== "active") throw new Error("Corrupt active cover pointer");
  return r;
}
export function activeCoverForBook(registry: CoverRegistry, book: CoverBook, display: CoverDisplay, legacyVisibility: Record<string, string> = {}): CoverRevision | null {
  const r = registry.revisions[registry.activeRevisionByBook[book.id]];
  const visibility = r && (r.visibilitySha ?? legacyVisibility[r.revisionId]);
  return r?.status === "active" && r.bookId === book.id && r.displaySha === displaySha(display) && (visibility ? visibility === coverVisibilitySha(book, display) : r.coverInputSha === coverInputSha(book, display)) ? r : null;
}
export type Transition = { action: "approve" | "reject" | "activate" | "rollback"; revisionIds: string[]; expectedActive?: Record<string, string | null> };
export function transitionRegistry(registry: CoverRegistry, transition: Transition): CoverRegistry {
  const next: CoverRegistry = structuredClone(assertRegistry(registry));
  if (!transition.revisionIds.length || new Set(transition.revisionIds).size !== transition.revisionIds.length) throw new Error("Invalid revision selection");
  for (const id of transition.revisionIds) {
    const revision = next.revisions[id];
    if (!revision) throw new Error("Unknown revision");
    const active = next.activeRevisionByBook[revision.bookId] ?? null;
    if ((transition.action === "activate" || transition.action === "rollback") && transition.expectedActive?.[revision.bookId] !== active) throw new Error("Active cover conflict");
    if (transition.action === "approve" && revision.status !== "staged") throw new Error("Only staged can be approved");
    if (transition.action === "reject" && !["staged", "approved"].includes(revision.status)) throw new Error("Only unactivated can be rejected");
    if (transition.action === "activate" && revision.status !== "approved") throw new Error("Only approved can be activated");
    if (transition.action === "activate" && revision.parentRevision !== active) throw new Error("Source active revision is stale");
    if (transition.action === "rollback" && revision.status !== "superseded") throw new Error("Only historical active can be restored");
  }
  if (["activate", "rollback"].includes(transition.action) && new Set(transition.revisionIds.map(id => next.revisions[id].bookId)).size !== transition.revisionIds.length) throw new Error("Multiple revisions for one book");
  for (const id of transition.revisionIds) {
    const revision = next.revisions[id];
    if (transition.action === "approve") revision.status = "approved";
    if (transition.action === "reject") revision.status = "rejected";
    if (transition.action === "activate" || transition.action === "rollback") {
      const current = next.activeRevisionByBook[revision.bookId];
      if (current) next.revisions[current].status = "superseded";
      revision.status = "active";
      next.activeRevisionByBook[revision.bookId] = id;
    }
  }
  return next;
}
