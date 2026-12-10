import { BIBLIOGRAPHY_FIELDS } from "./shioriBibliography.ts";
import { SpiritJsonImportError } from "./spiritJsonImport.ts";
import type { StartupContext } from "./kclStartupManifest.ts";

export const SHIORI_TASKS = {
  edit_books: { label: "Kijelölt könyvek gondozása", instruction: "Csak a kijelölt könyvek szerkesztői mezőit módosítsd. A többi könyv referencia." },
  bibliography: { label: "Bibliográfiai ellenőrzés", instruction: "Csak a kijelölt könyvek bibliográfiai mezőit módosítsd, igazolt konkrét kiadás alapján." },
  new_book: { label: "Új könyv felvétele", instruction: "Egy új könyvet javasolj, új stabil ASCII slug azonosítóval; a meglévő rekordokat ne módosítsd." },
  organize: { label: "Könyvtári rendszerezés", instruction: "Témák, címkék, kapcsolatok és olvasási utak rendezése; új könyvet ne adj hozzá." },
  audit: { label: "Teljes katalógusaudit", instruction: "A teljes katalógust ellenőrizd; csak igazolt, szükséges változásokat javasolj." },
} as const;
export type ShioriTaskKind = keyof typeof SHIORI_TASKS;
export const shioriNeedsTargets = (kind: ShioriTaskKind) => kind === "edit_books" || kind === "bibliography";
export const isShioriTaskKind = (value: unknown): value is ShioriTaskKind => typeof value === "string" && Object.hasOwn(SHIORI_TASKS, value);
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const fail = (message: string): never => { throw new SpiritJsonImportError(message); };

export function shioriTaskScope(kind: unknown, targets: unknown, books: { id: string; related?: string[] }[]) {
  if (!isShioriTaskKind(kind)) return fail("Ismeretlen Shiori feladat.");
  if (!Array.isArray(targets) || targets.some(id => typeof id !== "string") || targets.length > 500 || new Set(targets).size !== targets.length) return fail("Érvénytelen könyvkijelölés.");
  const ids = targets as string[];
  const known = new Set(books.map(b => b.id));
  if (shioriNeedsTargets(kind) ? !ids.length || ids.some(id => !known.has(id)) : ids.length !== 0) return fail("A feladathoz nem megfelelő a könyvkijelölés.");
  const selected = new Set(ids);
  const relatedIds = books.filter(b => !selected.has(b.id) && (books.some(x => selected.has(x.id) && x.related?.includes(b.id)) || b.related?.some(id => selected.has(id)))).map(b => b.id);
  return { kind, targetIds: ids, relatedIds };
}

/** The native Result schema is unchanged. The saved task narrows its allowed scope. */
export function assertShioriTaskResult(context: StartupContext, source: unknown, currentIds: string[]) {
  if (context.module !== "shiori" || !isShioriTaskKind(context.task) || !record(source) || source.format !== "shiori.result.v1" || source.baseSha !== context.baseSha || !record(source.changes)) return fail("A Result nem ehhez a Startup feladathoz tartozik.");
  const changes = source.changes;
  const kind = context.task;
  const targets = new Set(context.targetIds);
  const existing = new Set(currentIds);
  if ((shioriNeedsTargets(kind) || kind === "new_book") && Object.keys(changes).some(key => key !== "books")) return fail("Ez a feladat csak könyvrekordokat módosíthat.");
  if (changes.books !== undefined && !Array.isArray(changes.books)) return fail("A feladathoz könyvobjektumok tömbje szükséges.");
  const rows = (changes.books ?? []) as unknown[];
  if (kind === "new_book" && rows.length !== 1) return fail("Az újkönyv-feladat pontosan egy új könyvet fogad.");
  const bibliography = new Set<string>(["id", ...BIBLIOGRAPHY_FIELDS.map(f => f.key)]);
  const organizing = new Set(["id", "themes", "tags", "related", "primary_category_id", "cover_tag_ids"]);
  for (const row of rows) {
    if (!record(row) || typeof row.id !== "string") return fail("Hiányzó könyvazonosító.");
    if (Object.hasOwn(row, "status") || Object.hasOwn(row, "notes")) return fail("Személyes mező nem része a feladatnak.");
    if (shioriNeedsTargets(kind) && !targets.has(row.id)) return fail("A Result kijelölésen kívüli könyvet módosít.");
    if (kind === "new_book" && existing.has(row.id)) return fail("Az új könyv azonosítója már létezik.");
    if (kind === "bibliography" && Object.keys(row).some(key => !bibliography.has(key))) return fail("A bibliográfiai feladat nem módosíthat más könyvmezőt.");
    if (kind === "organize" && (!existing.has(row.id) || Object.keys(row).some(key => !organizing.has(key)))) return fail("A rendszerezési feladat csak meglévő könyvek besorolását és kapcsolatait módosíthatja.");
  }
}
