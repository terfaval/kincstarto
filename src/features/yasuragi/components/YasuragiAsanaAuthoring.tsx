"use client";

import { useRef, useState } from "react";
import styles from "../styles/YasuragiAsanaAuthoring.module.css";

type Update = { poseId: string; nameHu: string; fields: string[]; comparison: { key: string; before: unknown; after: unknown }[]; state: "ready" | "invalid"; reasons: string[]; warnings: string[] };
type Proposal = { poseId: string; nameHu: string; nameEn: string; state: "ready" | "collision" | "invalid" | "unsafe"; reasons: string[]; illustrationBrief: string };
type Preview = { ok: true; baseRevision: string; updates: Update[]; proposals: Proposal[]; unchanged: number; ready: boolean; mode: "preview_only"; saved: false };
type ApplyResponse = { ok?: boolean; revision?: string; updated?: string[]; created?: string[]; error?: string; error_code?: string };
const PATH = "/api/admin/yasuragi/asanas/authoring";
const APPLY_PATH = `${PATH}/apply`;
const MAX_BYTES = 500_000;

/** Preview remains read-only. A distinct U07c action explicitly applies a selected, revalidated subset. */
export default function YasuragiAsanaAuthoring({ revision, onNavigate, canApply, onApplied }: {
  revision: string | null; onNavigate: (poseId: string) => void;
  canApply: boolean; onApplied: () => Promise<void>;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [source, setSource] = useState<unknown>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [acknowledge, setAcknowledge] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);

  const stale = Boolean(preview && preview.baseRevision !== revision);
  const eligible = preview ? [
    ...preview.updates.filter((entry) => entry.state === "ready").map((entry) => entry.poseId),
    ...preview.proposals.filter((entry) => entry.state === "ready").map((entry) => entry.poseId),
  ] : [];
  const choose = (next: File | null) => {
    setFile(next); setSource(null); setPreview(null); setSelected([]); setAcknowledge(false); setError(""); setSuccess("");
  };
  const toggle = (id: string, checked: boolean) => {
    setSelected((old) => checked ? [...old, id] : old.filter((item) => item !== id)); setAcknowledge(false);
  };
  async function inspect() {
    if (!file || !revision || busy) return;
    setPreview(null); setSource(null); setSelected([]); setAcknowledge(false); setError(""); setSuccess("");
    if (file.size < 1 || file.size > MAX_BYTES || !file.name.toLowerCase().endsWith(".json")) {
      setError("Legfeljebb 500 KB méretű JSON-fájl tölthető be."); return;
    }
    setBusy(true);
    try {
      const raw = await file.text();
      if (new TextEncoder().encode(raw).length > MAX_BYTES) throw new Error("A JSON túl nagy.");
      const parsed: unknown = JSON.parse(raw);
      const response = await fetch(PATH, { method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" }, body: raw });
      const result = await response.json().catch(() => null) as (Preview & { error?: string }) | { error?: string } | null;
      if (!response.ok || !result || !("ok" in result) || !result.ok || !("updates" in result)) {
        throw new Error(result && "error" in result ? result.error || "Az ellenőrzés sikertelen." : "Az ellenőrzés sikertelen.");
      }
      setSource(parsed); setPreview(result as Preview);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "A fájl nem ellenőrizhető."); }
    finally { setBusy(false); }
  }

  async function applySelected() {
    if (busy || stale || !canApply || !revision || !source || !preview || selected.length === 0 || !acknowledge ||
      selected.some((id) => !eligible.includes(id))) return;
    if (!window.confirm(`${selected.length} kiválasztott ászana szerkesztői módosításait mented az aktuális katalógusba? A művelet egyetlen revízióvédett mentés, de nem szakmai jóváhagyás és nem publikáció.`)) return;
    setBusy(true); setError(""); setSuccess("");
    try {
      const response = await fetch(APPLY_PATH, { method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ result: source,
          expectedRevision: preview.baseRevision, selectedPoseIds: selected, confirm: true }) });
      const result = await response.json().catch(() => null) as ApplyResponse | null;
      if (!response.ok || !result?.ok || !result.revision) throw new Error(result?.error || "A mentés nem sikerült.");
      const summary = `${result.updated?.length ?? 0} adatlap módosítva, ${result.created?.length ?? 0} új tervezet.`;
      setFile(null); if (fileInput.current) fileInput.current.value = "";
      setSource(null); setPreview(null); setSelected([]); setAcknowledge(false);
      await onApplied();
      setSuccess(`A kiválasztott változások mentve: ${summary} A képek és a jóváhagyási állapotok változatlanok.`);
    } catch (cause) { setError(`${cause instanceof Error ? cause.message : "Ismeretlen mentési hiba."} Ütközés vagy bizonytalan eredmény esetén frissítsd a katalógust, ne ismételd vakon a mentést.`); }
    finally { setBusy(false); }
  }

  return <details className={styles.authoring}>
    <summary><span>GPT ászana-authoring</span><small>Startup Kit → Result JSON → előnézet → ellenőrzött alkalmazás</small></summary>
    <div className={styles.body}>
      <p>Az aktuális ászanatárból töltsd le a Startup Kitet, add át a GPT-nek, majd töltsd vissza a Result JSON-t. A változásokat előbb összehasonlítjuk; csak a kifejezetten kiválasztott adatlapok módosulnak.</p>
      <div className={styles.controls}>
        <a href={PATH} download="yasuragi-asana-startup-v1.json" className={styles.button}>Asana Startup Kit letöltése ↓</a>
        <label className={styles.fileLabel}>Result JSON kiválasztása
          <input ref={fileInput} type="file" accept="application/json,.json" onChange={(e) => choose(e.target.files?.[0] ?? null)} disabled={busy} />
        </label>
        <button type="button" onClick={() => void inspect()} disabled={busy || !file || !revision}>{busy ? "Ellenőrzés…" : "Változások előnézete"}</button>
      </div>
      {file && <p className={styles.muted}>Kiválasztott fájl: {file.name}</p>}
      {!revision && <p className={styles.warning}>Az aktuális ászanatár revíziója nem áll rendelkezésre. Előbb frissítsd a katalógust.</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {success && <p className={styles.success} role="status">{success}</p>}
      {stale && <p className={styles.warning} role="status">Az ászanatár időközben változott. Tölts le új Startup Kitet, és ellenőrizd újra a Resultot.</p>}
      {preview && !stale && <div className={styles.results} aria-live="polite">
        <div className={styles.resultHeader}>
          <strong>Változásterv · {preview.updates.length} módosított · {preview.proposals.length} új javaslat</strong>
          <span>{preview.ready ? "Előellenőrzés rendben" : "Néhány tétel javítást igényel"}</span>
        </div>
        <p className={styles.muted}>Változatlan: {preview.unchanged}. Az előnézet továbbra is csak olvas: nem módosít adatot vagy képet.</p>
        {preview.updates.map((entry) => <div className={styles.result} key={entry.poseId}>
          <div className={styles.resultLine}><strong>{entry.nameHu}</strong><span>{entry.state === "ready" ? "Ellenőrizhető" : "Hibás"}</span></div>
          <label className={styles.selectRow}><input type="checkbox" checked={selected.includes(entry.poseId)}
            disabled={busy || !canApply || entry.state !== "ready"} onChange={(event) => toggle(entry.poseId, event.target.checked)} />
            <span>Adatlap módosításának kiválasztása</span></label>
          <p>Érintett mezők: {entry.fields.join(", ")}</p>
          <details className={styles.diff}><summary>Régi és javasolt értékek</summary>
            {entry.comparison.map((field) => <div className={styles.diffRow} key={field.key}>
              <strong>{field.key}</strong>
              <div><span>Jelenlegi</span><pre>{typeof field.before === "string" ? field.before : JSON.stringify(field.before, null, 2)}</pre></div>
              <div><span>Javaslat</span><pre>{typeof field.after === "string" ? field.after : JSON.stringify(field.after, null, 2)}</pre></div>
            </div>)}
          </details>
          {entry.reasons.map((reason, index) => <p className={styles.errorText} key={index}>{reason}</p>)}
          {entry.warnings.map((reason, index) => <p className={styles.muted} key={index}>Figyelmeztetés: {reason}</p>)}
          <button type="button" onClick={() => onNavigate(entry.poseId)} disabled={busy}>Adatlap megnyitása</button>
        </div>)}
        {preview.proposals.map((entry) => <div className={styles.result} key={entry.poseId}>
          <div className={styles.resultLine}><strong>{entry.nameHu}</strong><span>Új ászana · {entry.state}</span></div>
          <label className={styles.selectRow}><input type="checkbox" checked={selected.includes(entry.poseId)}
            disabled={busy || !canApply || entry.state !== "ready"} onChange={(event) => toggle(entry.poseId, event.target.checked)} />
            <span>Új, képnélküli tervezet felvétele</span></label>
          <p>{entry.poseId} · Illusztrációs brief: {entry.illustrationBrief}</p>
          {entry.reasons.map((reason, index) => <p className={styles.errorText} key={index}>{reason}</p>)}
        </div>)}
        {!preview.updates.length && !preview.proposals.length && <p>Nincs módosítási javaslat.</p>}
        {eligible.length > 0 && <div className={styles.applyBox}>
          <div className={styles.controls}>
            <button type="button" disabled={!canApply || busy} onClick={() => { setSelected(eligible); setAcknowledge(false); }}>Mindegyik átvehető kiválasztása</button>
            <button type="button" disabled={busy} onClick={() => { setSelected([]); setAcknowledge(false); }}>Kijelölés törlése</button>
          </div>
          <p>{selected.length} kiválasztva · egyetlen revízióvédett katalógusmentés. A kihagyott tételek változatlanok maradnak.</p>
          <label className={styles.selectRow}><input type="checkbox" checked={acknowledge} disabled={busy || !canApply || selected.length === 0}
            onChange={(event) => setAcknowledge(event.target.checked)} />
            <span>Átnéztem a kiválasztott tartalmat; a mentés nem szakmai validálás és nem publikálás.</span></label>
          {!canApply && <p className={styles.warning}>A kézi adatlap- vagy képszerkesztés még nincs lezárva. Előbb mentsd vagy vesd el a helyi módosításokat.</p>}
          <button type="button" className={styles.applyButton} disabled={busy || !canApply || !revision || stale || selected.length === 0 || !acknowledge}
            onClick={() => void applySelected()}>{busy ? "Mentés…" : `Kiválasztott ${selected.length} ászana alkalmazása`}</button>
        </div>}
        <p className={styles.warning}>A mentés a képeket, státuszokat, szakmai jóváhagyást és publikációt nem módosítja. Új ászana csak képnélküli, nem validált tervezet lehet.</p>
      </div>}
    </div>
  </details>;
}
