import { coverInputSha, coverVisibilitySha, displaySha, projectCoverBook } from "@/features/shiori/covers/core";

type Book = Record<string, unknown> & { id: string; title: string; author: string };
type RevisionIdentity = { bookId: string; styleVersion: string; displaySha: string; visibilitySha?: string; coverInputSha?: string };
export type ShioriBookDiff = { bookId: string; change: "added" | "removed" | "changed"; fields: string[]; values: Record<string, { before: unknown; after: unknown }> };
export type CoverState = "unchanged" | "review" | "new_revision";
export const coverStateLabel: Record<CoverState, string> = {
  unchanged: "Borító változatlanul érvényes",
  review: "Meglévő borító felülvizsgálandó",
  new_revision: "Új borítórevízió szükséges",
};

/** Use the native cover identity, including edition fields, for both editor and release preview. */
export function assessShioriCover(source: Book, revision: RevisionIdentity | null) {
  if (!revision) return { state: "new_revision" as const, label: coverStateLabel.new_revision, reason: "Nincs aktív elfogadott borítórevízió." };
  if (revision.bookId !== source.id) return { state: "new_revision" as const, label: coverStateLabel.new_revision, reason: "Az aktív revízió másik könyvhöz tartozik." };
  const { book, display } = projectCoverBook(source, revision.styleVersion);
  if (revision.displaySha !== displaySha(display)) return { state: "review" as const, label: coverStateLabel.review, reason: "A megjelenített cím vagy kredit változott." };
  const compatible = revision.visibilitySha
    ? revision.visibilitySha === coverVisibilitySha(book, display)
    : revision.coverInputSha === coverInputSha(book, display);
  if (!compatible) return { state: "review" as const, label: coverStateLabel.review, reason: revision.visibilitySha ? "A konkrét kiadásazonosság változott." : "A történeti revízió teljes borítóbemenete változott; kompatibilitás nem igazolt." };
  return { state: "unchanged" as const, label: coverStateLabel.unchanged, reason: "A megjelenített adatok és a kiadásazonosság egyeznek." };
}

/** A public catalogue diff. Input catalogues must already have passed the native public-only validator. */
export function diffShioriBooks(before: readonly Book[], after: readonly Book[]) {
  const old = new Map(before.map(book => [book.id, book]));
  const next = new Map(after.map(book => [book.id, book]));
  return [...new Set([...old.keys(), ...next.keys()])].sort((a, b) => a.localeCompare(b, "hu")).flatMap<ShioriBookDiff>(bookId => {
    const previous = old.get(bookId), current = next.get(bookId);
    if (!previous || !current) return [{ bookId, change: previous ? "removed" as const : "added" as const, fields: Object.keys(previous ?? current!).sort(), values: {} }];
    const values: Record<string, { before: unknown; after: unknown }> = {};
    for (const field of [...new Set([...Object.keys(previous), ...Object.keys(current)])].sort()) {
      const left = previous[field], right = current[field];
      if (JSON.stringify(left) !== JSON.stringify(right)) values[field] = { before: left ?? null, after: right ?? null };
    }
    return Object.keys(values).length ? [{ bookId, change: "changed" as const, fields: Object.keys(values), values }] : [];
  });
}
