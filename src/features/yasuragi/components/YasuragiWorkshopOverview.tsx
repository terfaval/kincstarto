"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { PracticeV2DraftSummary } from "../lib/practice-v2-draft-store";
import YasuragiWorkshopNav from "./YasuragiWorkshopNav";
import styles from "../styles/YasuragiWorkshopOverview.module.css";

type ListResponse = { ok?: boolean; error?: string; items?: PracticeV2DraftSummary[]; nextCursor?: string | null };
const API = "/api/admin/yasuragi/practices/v2";
const formatCreated = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Dátum nem elérhető" : date.toLocaleString("hu-HU", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
};

/** Current-workflow only dashboard; older private formats are preserved but not promoted. */
export default function YasuragiWorkshopOverview() {
  const [items, setItems] = useState<PracticeV2DraftSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const load = useCallback(async (after: string | null = null) => {
    setLoading(true);
    try {
      const uri = after ? `${API}?cursor=${encodeURIComponent(after)}` : API;
      const response = await fetch(uri, { cache: "no-store", credentials: "same-origin" });
      const result = await response.json() as ListResponse;
      if (!response.ok || !result.ok || !result.items) throw new Error(result.error ?? "A gyakorláslista nem olvasható.");
      setItems(previous => {
        const old = after ? previous : [];
        const seen = new Set(old.map(item => item.draftId));
        return [...old, ...result.items!.filter(item => !seen.has(item.draftId))];
      });
      setCursor(result.nextCursor ?? null);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Olvasási hiba.");
    } finally { setLoaded(true); setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("hu-HU");
    return items.filter(item => !query || `${item.title} ${item.practiceId} ${item.version}`.toLocaleLowerCase("hu-HU").includes(query))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.draftId.localeCompare(b.draftId));
  }, [items, search]);

  return <main className={styles.page}>
    <YasuragiWorkshopNav format="overview" />
    <header className={styles.heading}>
      <span className={styles.eyebrow}>YASURAGI · MŰHELY</span>
      <h1>Gyakorlások és ászanák</h1>
      <p>A GPT megtervezi a gyakorlást; itt importálhatod, ellenőrizheted, finomíthatod a szöveget és az időzítést. Az ászanák adatlapjai és képei a saját munkaterületükön kezelhetők.</p>
    </header>
    <section className={styles.quickGrid} aria-label="Műhely gyorsműveletek">
      <div className={styles.quickCard}>
        <span className={styles.cardKicker}>01 · GYAKORLÁSOK</span>
        <h2>GPT-import és tervezetek</h2>
        <p>JSON előellenőrzése, projektmegőrzés, új privát verzió és finomhangolás.</p>
        <Link className={styles.quickAction} href="/admin/yasuragi/practices/v2#import">Gyakorlások megnyitása →</Link>
      </div>
      <div className={styles.quickCard}>
        <span className={styles.cardKicker}>02 · ÁSZANATÁR</span>
        <h2>Adatlapok és képek</h2>
        <p>Pózinformációk, képfeltöltés és képcsere a meglévő, ellenőrzött szerkesztőkkel.</p>
        <Link className={styles.quickAction} href="/admin/yasuragi/asanas">Ászanatár megnyitása →</Link>
      </div>
      <div className={styles.quickCard}>
        <span className={styles.cardKicker}>03 · GPT AUTHORING</span>
        <h2>Aktuális Authoring Kit</h2>
        <p>A jelenlegi ászanatárból előállított v2 szerződés. Ezt add a GPT-nek a következő gyakorláshoz.</p>
        <a className={styles.quickAction} href="/api/admin/yasuragi/authoring-kit/v2">Authoring Kit letöltése ↓</a>
      </div>
    </section>
    <section className={styles.recent} aria-label="Mentett gyakorlástervezetek">
      <div className={styles.sectionHead}><div><h2>Mentett gyakorlások</h2><p>Aktuális tervezetverziók, csak olvasó áttekintés.</p></div>
        <Link href="/admin/yasuragi/practices/v2" className={styles.open}>Teljes kezelőfelület →</Link></div>
      <div className={styles.toolbar}>
        <div className={styles.searchGroup}>
          <label htmlFor="yasuragi-workshop-search">Keresés a betöltött tervezetekben</label>
          <input id="yasuragi-workshop-search" type="search" placeholder="Cím vagy gyakorlásazonosító" value={search} onChange={event => setSearch(event.target.value)} />
        </div>
        <button type="button" onClick={() => { void load(); }} disabled={loading}>Frissítés</button>
      </div>
      <div className={styles.summary} aria-live="polite"><p>{loaded ? `${items.length} betöltött tervezet · ${visible.length} találat` : "Tervezetek betöltése…"}</p></div>
      {error && <div className={styles.errorArea} role="alert">{error}</div>}
      {visible.length > 0 ? <ul className={styles.list}>{visible.map(item => <li key={item.draftId} className={styles.draft}>
        <div className={styles.recordText}><strong>{item.title}</strong>
          <span className={styles.description}>{item.practiceId} · körülbelül {Math.round(item.typicalDurationSec / 60)} perc · {item.nodeCount} egység</span>
          <small>{formatCreated(item.createdAt)} · {item.version} · privát tervezet</small>
        </div>
        <Link className={styles.open} href={`/admin/yasuragi/practices/v2?draft=${encodeURIComponent(item.draftId)}`} aria-label={`${item.title} tervezet megnyitása`}>Megnyitás →</Link>
      </li>)}</ul> : loaded && !error ? <div className={styles.empty}>{search.trim() ? "Nincs találat a betöltött tervezetek között." : "Még nincs mentett gyakorlás. A GPT-importtal kezdhetsz új tervezetet."}</div> : null}
      {cursor && <div className={styles.pagination}><button type="button" disabled={loading} onClick={() => { void load(cursor); }}>További tervezetek</button></div>}
      <p className={styles.note}>A lista csak az eddig betöltött verziókat mutatja. A tervezetek nem azonosak a szakmailag ellenőrzött vagy publikált gyakorlásokkal. A korábbi formátumú rekordokat nem töröltük és nem migráltuk automatikusan.</p>
    </section>
  </main>;
}
