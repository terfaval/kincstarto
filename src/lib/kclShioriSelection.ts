import type { SpiritLibrary } from "./spiritSchema";
import { planUnified, startup } from "./shioriUnified.ts";
import { SpiritJsonImportError } from "./spiritJsonImport.ts";
import { startupHash, startupJson } from "./kclStartupManifest.ts";

type Group = "books" | "tag_labels" | "thematic_pills" | "paths";
export type ShioriSelectionUnit = { id: string; group: Group; recordId: string; field: string | null; label?: string; before?: unknown; after?: unknown };
type Row = Record<string, unknown>;
const unit = (group: Group, recordId: string, field: string | null = null): ShioriSelectionUnit => ({
  id: JSON.stringify([group, recordId, field]), group, recordId, field,
});

/** Derive effective units only from the native planner, never from client claims.
 * New books and theme/path records are indivisible. Array-valued book fields are atomic. */
export function shioriSelectionUnits(current: SpiritLibrary, fullPlan: ReturnType<typeof planUnified>): ShioriSelectionUnit[] {
  const { summary, candidate } = fullPlan;
  // The native Startup projection removes personal fields from preview data as well.
  const previous = startup(current, "").library;
  const next = startup(candidate, "").library;
  const oldBooks = new Map(previous.books.map(b => [b.id, b]));
  const newBooks = new Map(next.books.map(b => [b.id, b]));
  const bookValue = (book: unknown, field: string) => (book as Row | undefined)?.[field] ?? null;
  return [
    ...next.books.filter(b => !oldBooks.has(b.id)).map(b => ({ ...unit("books", b.id), label: b.title, before: null, after: b })),
    ...(summary.bookFields as { id: string; fields: string[] }[]).flatMap(b => b.fields.map(field => ({ ...unit("books", b.id, field), label: newBooks.get(b.id)?.title, before: bookValue(oldBooks.get(b.id), field), after: bookValue(newBooks.get(b.id), field) }))),
    ...(summary.tagLabels as string[]).map(id => ({ ...unit("tag_labels", id), before: previous.tag_labels?.[id] ?? null, after: next.tag_labels?.[id] ?? null })),
    ...(summary.pills as string[]).map(id => ({ ...unit("thematic_pills", id), label: next.thematic_pills.find(p => p.slug === id)?.label, before: previous.thematic_pills.find(p => p.slug === id) ?? null, after: next.thematic_pills.find(p => p.slug === id) ?? null })),
    ...(summary.paths as string[]).map(id => ({ ...unit("paths", id), label: next.paths?.find(p => p.id === id)?.title, before: previous.paths?.find(p => p.id === id) ?? null, after: next.paths?.find(p => p.id === id) ?? null })),
  ];
}

/** The original Result must already have passed the native planner and task scope.
 * Preserve native null/omission semantics, including nested array and record values. */
export function selectShioriResult(source: unknown, units: ShioriSelectionUnit[], requested: unknown) {
  const allowed = new Set(units.map(u => u.id));
  if (requested !== undefined && (!Array.isArray(requested) || requested.some(id => typeof id !== "string" || !allowed.has(id)) || new Set(requested).size !== requested.length)) {
    throw new SpiritJsonImportError("A módosítások kijelölése érvénytelen. Készíts új teljes előnézetet.");
  }
  const wanted = requested === undefined ? allowed : new Set(requested as string[]);
  const selectedIds = units.filter(u => wanted.has(u.id)).map(u => u.id);
  const original = source as Row & { changes: Row };
  const changes: Row = {};
  const rows = (original.changes.books ?? []) as Row[];
  const books = rows.flatMap(row => {
    const id = row.id as string;
    if (wanted.has(unit("books", id).id)) return [row];
    const fields = Object.entries(row).filter(([field]) => wanted.has(unit("books", id, field).id));
    return fields.length ? [{ id, ...Object.fromEntries(fields) }] : [];
  });
  if (books.length) changes.books = books;
  const labels = Object.entries((original.changes.tag_labels ?? {}) as Row).filter(([id]) => wanted.has(unit("tag_labels", id).id));
  if (labels.length) changes.tag_labels = Object.fromEntries(labels);
  for (const [group, key] of [["thematic_pills", "slug"], ["paths", "id"]] as const) {
    const picked = ((original.changes[group] ?? []) as Row[]).filter(row => wanted.has(unit(group, row[key] as string).id));
    if (picked.length) changes[group] = picked;
  }
  return { selectedIds, source: { ...original, changes } };
}

export function shioriSelectionPreviewSha(input: { source: unknown; selectedIds: string[]; taskId?: string; baseSha: string; baseEtag: string; coverReview?: unknown }) {
  return startupHash(startupJson(input));
}
