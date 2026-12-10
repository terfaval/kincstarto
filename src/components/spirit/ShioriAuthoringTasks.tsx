"use client";
import { useState } from "react";
import { SHIORI_TASKS, shioriNeedsTargets, type ShioriTaskKind } from "@/lib/kclShioriAuthoringCore";
import type { ShioriListedTask } from "@/lib/kclShioriAuthoring";
import type { StartupContext } from "@/lib/kclStartupManifest";
import styles from "./SpiritJsonTransfer.module.css";
const API = "/api/admin/kcl/shiori-authoring";
type Listing = { localMode: boolean; baseSha: string; books: { id: string; title: string; author: string }[]; tasks: ShioriListedTask[]; total: number };
export default function ShioriAuthoringTasks({ initialBookId, selected, onSelect, disabled, onBusyChange, completedTaskIds }: { completedTaskIds: string[]; initialBookId?: string; selected: StartupContext | null; onSelect: (task: StartupContext | null) => void; disabled: boolean; onBusyChange: (busy: boolean) => void }) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [kind, setKind] = useState<ShioriTaskKind>("edit_books");
  const [targets, setTargets] = useState<string[]>(initialBookId ? [initialBookId] : []);
  const [query, setQuery] = useState("");
  const [busy, setBusyState] = useState(false);
  const setBusy = (value: boolean) => { setBusyState(value); onBusyChange(value); };
  const [error, setError] = useState("");
  async function load() {
    setBusy(true); setError("");
    try {
      const response = await fetch(API, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Betöltési hiba.");
      setListing(data);
      if (data.localMode) setTargets(old => old.filter(id => data.books.some((book: {id:string}) => book.id === id)));
    } catch (e) { setError(e instanceof Error ? e.message : "Betöltési hiba."); }
    finally { setBusy(false); }
  }
  async function download(task: StartupContext) {
    const response = await fetch(`${API}?task=${encodeURIComponent(task.taskId)}`, { cache: "no-store" });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/zip")) throw new Error("A Startup ZIP nem tölthető le. A mentett feladat a listából újra megnyitható.");
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a"); link.href = url; link.download = `shiori-startup-${task.taskId}.zip`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  async function start() {
    if (!listing?.localMode) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, targets: shioriNeedsTargets(kind) ? targets : [], baseSha: listing.baseSha }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "A feladat nem hozható létre.");
      const task: StartupContext = data.task;
      setListing(old => old ? { ...old, tasks: [task, ...old.tasks].slice(0, 30), total: old.total + 1 } : old);
      onSelect(task);
      await download(task);
    } catch (e) { setError(e instanceof Error ? e.message : "Export hiba."); }
    finally { setBusy(false); }
  }
  const completed = (task: ShioriListedTask) => !!task.receipt || completedTaskIds.includes(task.taskId);
  const shown = listing?.localMode ? listing.books.filter(book => `${book.title} ${book.author} ${book.id}`.toLocaleLowerCase("hu").includes(query.toLocaleLowerCase("hu"))) : [];
  return <section className={styles.exportCard}>
    <h3>GPT-szerkesztési feladat</h3>
    <p>Helyi Startup ZIP, mentett feladatazonosság és natív Result-visszaút. A katalógus teljes szerkesztői kontextusa megmarad.</p>
    {initialBookId && !listing && <p>Kijelölt könyv: {initialBookId}</p>}
    <button type="button" className={styles.primaryButton} disabled={disabled || busy} onClick={() => void load()}>{listing ? "Feladatlista frissítése" : "Feladatok megnyitása"}</button>
    {listing && !listing.localMode && <p>A mentett feladatok csak helyi tartalommódban érhetők el. A hagyományos natív export lent található.</p>}
    {listing?.localMode && <>
      <fieldset className={styles.bibEditor} disabled={disabled || busy}>
        <label>Feladat<select value={kind} onChange={event => setKind(event.target.value as ShioriTaskKind)}>{Object.entries(SHIORI_TASKS).map(([id, task]) => <option key={id} value={id}>{task.label}</option>)}</select></label>
        {shioriNeedsTargets(kind) && <>
          <label>Könyvek keresése<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Cím, szerző vagy ID" /></label>
          <div className={styles.authoringTargets} role="group" aria-label="Könyvkijelölés">{shown.map(book => <label key={book.id} className={styles.authoringCheck}><input type="checkbox" checked={targets.includes(book.id)} onChange={event => { const checked = event.target.checked; setTargets(old => checked ? [...old, book.id] : old.filter(id => id !== book.id)); }}/><span>{book.title} — {book.author}</span></label>)}</div>
          <p>{targets.length} kijelölt könyv</p>
        </>}
        <button type="button" className={styles.primaryButton} disabled={shioriNeedsTargets(kind) && targets.length === 0} onClick={() => void start()}>Startup ZIP készítése</button>
      </fieldset>
      <div className={styles.bibEditor}>
        <label>Mentett feladat (legutóbbi 30)<select disabled={disabled || busy} value={selected?.taskId ?? ""} onChange={event => onSelect(listing.tasks.find(task => task.taskId === event.target.value && !completed(task)) ?? null)}><option value="">Nincs kiválasztva – natív JSON mód</option>{listing.tasks.map(task => <option key={task.taskId} value={task.taskId} disabled={completed(task)}>{SHIORI_TASKS[task.task as ShioriTaskKind]?.label} · {task.targetIds.join(", ") || "katalógus"} · {new Date(task.createdAt).toLocaleString("hu-HU")}{completed(task) ? " · lezárva" : task.baseSha !== listing.baseSha ? " · régi alap" : ""}</option>)}</select></label>
        {listing.total > 30 && <p>A teljes feladattörténet a helyi munkatárban megmarad ({listing.total} feladat); a lista a legutóbbi 30-at mutatja.</p>}
        {listing.tasks.some(completed) && <details><summary>Lezárt feladatok</summary>{listing.tasks.filter(completed).map(task => <p key={task.taskId}>{SHIORI_TASKS[task.task as ShioriTaskKind]?.label} · {task.targetIds.join(", ") || "katalógus"}{task.receipt ? ` · ${task.receipt.selectedCount}/${task.receipt.totalCount} átvételi egység` : " · mentve; frissítsd a feladatlistát a nyugtához"} <a href={`${API}?task=${encodeURIComponent(task.taskId)}`}>Eredeti ZIP</a></p>)}</details>}
        {selected && <><p role="status">Kiválasztva: {SHIORI_TASKS[selected.task as ShioriTaskKind]?.label}. {selected.targetIds.join(", ")} {selected.baseSha !== listing.baseSha && "A feladat alapja elavult; új export szükséges."}</p><button type="button" className={styles.primaryButton} disabled={disabled || busy} onClick={async () => { setBusy(true); setError(""); try { await download(selected); } catch (e) { setError(e instanceof Error ? e.message : "Export hiba."); } finally { setBusy(false); } }}>Mentett ZIP letöltése</button></>}
      </div>
    </>}
    {error && <p role="alert" className="admin-message admin-message--error">{error}</p>}
  </section>;
}
