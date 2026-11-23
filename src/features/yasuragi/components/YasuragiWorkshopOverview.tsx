"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { PracticeDraftSummary } from "../lib/practice-draft-store";
import type { PracticeV2DraftSummary } from "../lib/practice-v2-draft-store";
import YasuragiWorkshopNav from "./YasuragiWorkshopNav";
import styles from "../styles/YasuragiWorkshopOverview.module.css";

type Format = "v1" | "v2";
type FormatFilter = "all" | Format;
type DraftRow = {
  format: Format;
  draftId: string;
  practiceId: string;
  title: string;
  createdAt: string;
  version: string;
  durationSec: number;
  nodeCount: number;
};
type ListResponse<T> = { ok?: boolean; error?: string; items?: T[]; nextCursor?: string | null };
const ENDPOINT: Record<Format, string> = {
  v1: "/api/admin/yasuragi/practices",
  v2: "/api/admin/yasuragi/practices/v2",
};
const EMPTY_RECORD = { v1: false, v2: false };
const formatMinutes = (sec: number) => sec > 0 ? `${Math.round(sec / 60)} perc` : "Időtartam nincs megadva";
const formatCreated = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Dátum nem elérhető" : date.toLocaleString("hu-HU", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
};
function toRows(format: "v1", items: PracticeDraftSummary[]): DraftRow[];
function toRows(format: "v2", items: PracticeV2DraftSummary[]): DraftRow[];
function toRows(format: Format, items: PracticeDraftSummary[] | PracticeV2DraftSummary[]): DraftRow[] {
  return items.map(item => ({
    format,
    draftId: item.draftId,
    practiceId: item.practiceId,
    title: item.title,
    createdAt: item.createdAt,
    version: item.version,
    durationSec: format === "v1" ? (item as PracticeDraftSummary).durationSec : (item as PracticeV2DraftSummary).typicalDurationSec,
    nodeCount: item.nodeCount,
  }));
}

/** Read-only overview. Original versioned APIs still own all draft, review and release operations. */
export default function YasuragiWorkshopOverview() {
  const [rows, setRows] = useState<Record<Format, DraftRow[]>>({ v1: [], v2: [] });
  const [cursor, setCursor] = useState<Record<Format, string | null>>({ v1: null, v2: null });
  const [loading, setLoading] = useState<Record<Format, boolean>>({ ...EMPTY_RECORD });
  const [loaded, setLoaded] = useState<Record<Format, boolean>>({ ...EMPTY_RECORD });
  const [errors, setErrors] = useState<Record<Format, string>>({ v1: "", v2: "" });
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FormatFilter>("all");

  const load = useCallback(async (format: Format, after: string | null = null) => {
    setLoading(current => ({ ...current, [format]: true }));
    try {
      const uri = after ? `${ENDPOINT[format]}?cursor=${encodeURIComponent(after)}` : ENDPOINT[format];
      const response = await fetch(uri, { cache: "no-store", credentials: "same-origin" });
      const result = await response.json() as ListResponse<PracticeDraftSummary | PracticeV2DraftSummary>;
      if (!response.ok || !result.ok || !result.items) throw new Error(result.error ?? "A tervezetlista nem olvasható.");
      const incoming = format === "v1"
        ? toRows("v1", result.items as PracticeDraftSummary[])
        : toRows("v2", result.items as PracticeV2DraftSummary[]);
      setRows(current => {
        const previous = after ? current[format] : [];
        const seen = new Set(previous.map(item => item.draftId));
        return { ...current, [format]: [...previous, ...incoming.filter(item => !seen.has(item.draftId))] };
      });
      setCursor(current => ({ ...current, [format]: result.nextCursor ?? null }));
      setErrors(current => ({ ...current, [format]: "" }));
    } catch (cause) {
      setErrors(current => ({ ...current, [format]: cause instanceof Error ? cause.message : "Olvasási hiba." }));
    } finally {
      setLoaded(current => ({ ...current, [format]: true }));
      setLoading(current => ({ ...current, [format]: false }));
    }
  }, []);
  useEffect(() => { void load("v1"); void load("v2"); }, [load]);

  const visible = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("hu-HU");
    return [...rows.v1, ...rows.v2]
      .filter(item => (filter === "all" || item.format === filter) && (!query || `${item.title} ${item.practiceId} ${item.version}`.toLocaleLowerCase("hu-HU").includes(query)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.draftId.localeCompare(b.draftId));
  }, [rows, search, filter]);
  const allLoaded = loaded.v1 && loaded.v2;

  return <main className={styles.page}>
    <YasuragiWorkshopNav format="overview" />
    <header className={styles.heading}>
      <span className={styles.eyebrow}>YASURAGI · MŰHELY</span>
      <h1>Gyakorlástervezetek</h1>
      <p>Egy közös hely a gyakorlások áttekintésére. A v1 és v2 formátum külön szerkesztőben, külön privát tárban marad; innen nem történik mentés, jóváhagyás vagy publikálás.</p>
    </header>
    <section className={styles.toolbar} aria-label="Tervezetek keresése és szűrése">
      <div className={styles.searchGroup}>
        <label htmlFor="yasuragi-workshop-search">Keresés a betöltött tervezetekben</label>
        <input id="yasuragi-workshop-search" type="search" placeholder="Cím vagy gyakorlásazonosító" value={search} onChange={event => setSearch(event.target.value)} />
      </div>
      <div className={styles.filterGroup} role="group" aria-label="Formátum szerinti szűrés">
        {([ ["all", "Összes"], ["v1", "V1"], ["v2", "V2"] ] as const).map(([value, name]) => <button key={value} type="button" className={filter === value ? styles.activeFilter : ""} aria-pressed={filter === value} onClick={() => setFilter(value)}>{name}</button>)}
      </div>
    </section>
    <div className={styles.summary} aria-live="polite">
      <p>{allLoaded ? `${rows.v1.length + rows.v2.length} betöltött tervezet · ${visible.length} találat` : "Tervezetek betöltése…"}</p>
      <button type="button" onClick={() => { void load("v1"); void load("v2"); }} disabled={loading.v1 || loading.v2}>Listák frissítése</button>
    </div>
    {(errors.v1 || errors.v2) && <div className={styles.errorArea} role="alert">
      {errors.v1 && <p><strong>V1:</strong> {errors.v1}</p>}
      {errors.v2 && <p><strong>V2:</strong> {errors.v2}</p>}
      <p>A másik formátum elérhető adatai ettől még megtekinthetők.</p>
    </div>}
    {visible.length > 0 ? <ul className={styles.list}>{visible.map(item => <li key={`${item.format}-${item.draftId}`} className={styles.draft}>
      <div className={styles.record}>
        <span className={styles.format} data-format={item.format}>{item.format.toUpperCase()}</span>
        <div className={styles.recordText}>
          <strong>{item.title}</strong>
          <span className={styles.description}>{item.practiceId} · {formatMinutes(item.durationSec)} · {item.nodeCount} egység</span>
          <small>{formatCreated(item.createdAt)} · {item.version} · privát tervezet</small>
        </div>
      </div>
      <Link className={styles.open} href={`${item.format === "v1" ? "/admin/yasuragi/practices" : "/admin/yasuragi/practices/v2"}?draft=${encodeURIComponent(item.draftId)}`} aria-label={`${item.title} – ${item.format.toUpperCase()} tervezet megnyitása`}>Megnyitás <span aria-hidden="true">→</span></Link>
    </li>)}</ul> : allLoaded && !errors.v1 && !errors.v2 ? <div className={styles.empty}>{search.trim() || filter !== "all" ? "Nincs találat a jelenleg betöltött tervezetek között." : "Egyelőre nincs mentett tervezet. Új gyakorlást a megfelelő formátum szerkesztőjében adhatsz hozzá."}</div> : null}
    <div className={styles.pagination}>
      {(["v1", "v2"] as const).map(format => cursor[format] ? <button type="button" key={format} disabled={loading[format]} onClick={() => { void load(format, cursor[format]); }}>{loading[format] ? "Betöltés…" : `További ${format.toUpperCase()} tervezetek`}</button> : null)}
    </div>
    <p className={styles.note}>A keresés és a találatszám az eddig betöltött oldalakat fedi le; a további tervezetek a fenti gombokkal tölthetők be. A lista nem állítja, hogy a tervezetek publikálhatók vagy szakmailag jóváhagyottak.</p>
  </main>;
}
