/** Optional edition-level metadata; missing values are deliberately not inferred. */
export const BIBLIOGRAPHY_FIELDS = [
  { key: "author_display_short", label: "Borítón megjelenő név (nem írja át a szerzőséget)" },
  { key: "publisher", label: "Kiadó" },
  { key: "year", label: "Kiadás éve" },
  { key: "translator", label: "Fordító" },
  { key: "original_title", label: "Eredeti cím" },
  { key: "original_year", label: "Első megjelenés éve" },
  { key: "edition", label: "Kiadás megjelölése" },
  { key: "isbn", label: "ISBN" },
  { key: "page_count", label: "Oldalszám" },
] as const;
export type BibliographyKey = typeof BIBLIOGRAPHY_FIELDS[number]["key"];
export type Bibliography = Partial<Record<Exclude<BibliographyKey, "page_count">, string>> & { page_count?: number };
export type BibliographyInput = Record<BibliographyKey, string>;

export function bibliographyInput(book: Bibliography): BibliographyInput {
  return Object.fromEntries(BIBLIOGRAPHY_FIELDS.map(({key}) => [key, String(book[key] ?? "")])) as BibliographyInput;
}

export function bibliographyPatch(book: Bibliography & {id: string}, input: BibliographyInput) {
  const patch: {id: string} & Partial<Record<BibliographyKey, string | number | null>> = { id: book.id };
  for (const {key, label} of BIBLIOGRAPHY_FIELDS) {
    const raw = input[key].trim();
    if (input[key] === String(book[key] ?? "") || raw === String(book[key] ?? "")) continue;
    if (!raw) { patch[key] = null; continue; }
    if (key === "page_count") {
      if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) < 1) throw new Error(`${label}: pozitív egész szám szükséges.`);
      if (Number(raw) !== book[key]) patch[key] = Number(raw);
    } else {
      if (raw.length > 500) throw new Error(`${label}: legfeljebb 500 karakter.`);
      patch[key] = raw;
    }
  }
  return patch;
}

export function bibliographyLine(book: Bibliography): string {
  return [book.publisher, book.year, book.page_count ? `${book.page_count} oldal` : undefined].filter(Boolean).join(" · ");
}
