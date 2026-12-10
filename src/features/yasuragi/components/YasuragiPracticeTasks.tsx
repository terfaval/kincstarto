"use client";
import { useCallback, useEffect, useState } from "react";
import type { PracticeStartupMeta } from "@/lib/kclYasuragiAuthoringCore";
import styles from "../styles/YasuragiV2DraftAdmin.module.css";
const API = "/api/admin/kcl/yasuragi/authoring";
type Props = { target: { draftId: string; title: string } | null; selected: PracticeStartupMeta | null; onSelect: (task: PracticeStartupMeta | null) => void; disabled: boolean; onBusy: (busy: boolean) => void };
export default function YasuragiPracticeTasks({ target, selected, onSelect, disabled, onBusy }: Props) {
  const [tasks, setTasks] = useState<PracticeStartupMeta[]>([]);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const response = await fetch(API, { cache: "no-store", credentials: "same-origin" });
      const data = await response.json() as { tasks?: PracticeStartupMeta[]; total?: number; error?: string };
      if (!response.ok || !data.tasks) throw new Error(data.error ?? "A feladatok nem olvashatók.");
      setTasks(data.tasks); setTotal(data.total ?? data.tasks.length); setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Feladatlista-hiba."); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  async function create() {
    if (busy || disabled) return;
    setBusy(true); onBusy(true); setError("");
    try {
      const response = await fetch(API, { method: "POST", cache: "no-store", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: target ? "revision" : "new", draftId: target?.draftId ?? null }) });
      const data = await response.json() as { task?: PracticeStartupMeta; error?: string };
      if (!response.ok || !data.task) throw new Error(data.error ?? "A Startup nem készült el.");
      onSelect(data.task); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Startup-hiba."); }
    finally { setBusy(false); onBusy(false); }
  }
  return <section className={styles.taskBox} aria-label="Mentett gyakorlásfeladatok">
    <h3>{target ? `Átdolgozás: ${target.title}` : "Új gyakorlás"}</h3>
    <p className={styles.hint}>A teljes natív Authoring Kit és az elérhető gyakorlásindex mentett ZIP-ben. Átdolgozásnál a kiválasztott teljes gyakorlás is a csomagba kerül.</p>
    <button type="button" disabled={busy || disabled} onClick={() => { void create(); }}>Startup ZIP előkészítése</button>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {selected && <div className={styles.report}>
      <strong>{selected.title}</strong><p>{selected.kind === "new" ? "Új gyakorlás" : "Mentett verzió átdolgozása"} · {new Date(selected.createdAt).toLocaleString("hu-HU")}</p>
      <a className={styles.previewLink} href={`${API}?task=${encodeURIComponent(selected.taskId)}`}>Mentett Startup ZIP letöltése ↓</a>
      <p className={styles.hint}>A visszatérő natív Resultot lent töltsd fel. A szerver ellenőrzi a mentett Startupot, a gyakorlásazonosságot és az aktuális helyi alapverziót. A tervezetmentés nem tulajdonosi elfogadás vagy kiadás.</p>
      <details><summary>Export terjedelme és korlátai</summary><ul>{selected.limitations.map(item => <li key={item}>{item}</li>)}</ul></details>
      <button type="button" disabled={disabled || busy} onClick={() => onSelect(null)}>Feladatkontextus elengedése</button>
    </div>}
    <details className={styles.report}>
      <summary>Mentett Startupok ({tasks.length}/{total})</summary>
      <button type="button" disabled={busy || disabled} onClick={() => { void refresh(); }}>Lista frissítése</button>
      {tasks.map(task => <div key={task.taskId} className={styles.item}>
        <div><strong>{task.title}</strong><small>{task.kind === "new" ? "Új" : "Átdolgozás"} · {new Date(task.createdAt).toLocaleString("hu-HU")}</small></div>
        <button type="button" disabled={busy || disabled} onClick={() => onSelect(task)}>Folytatás</button>
      </div>)}
      {!tasks.length && <p className={styles.hint}>Nincs mentett Startup.</p>}
      {total > tasks.length && <p className={styles.hint}>A legutóbbi 30 feladat látható.</p>}
    </details>
  </section>;
}
