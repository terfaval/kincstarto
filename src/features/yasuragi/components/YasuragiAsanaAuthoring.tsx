"use client";

import { useState } from "react";
import styles from "../styles/YasuragiAsanaAuthoring.module.css";

type Update = { poseId: string; nameHu: string; fields: string[]; comparison: { key: string; before: unknown; after: unknown }[]; state: "ready" | "invalid"; reasons: string[]; warnings: string[] };
type Proposal = { poseId: string; nameHu: string; nameEn: string; state: "ready" | "collision" | "invalid" | "unsafe"; reasons: string[]; illustrationBrief: string };
type Preview = { ok: true; baseRevision: string; updates: Update[]; proposals: Proposal[]; unchanged: number; ready: boolean; mode: "preview_only"; saved: false };
const PATH = "/api/admin/yasuragi/asanas/authoring";
const MAX_BYTES = 500_000;

/** Shiori-style GPT workflow, preview-only in U07b: no implicit edits or approval. */
export default function YasuragiAsanaAuthoring({ revision, onNavigate }: {
  revision: string | null; onNavigate: (poseId: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const stale = Boolean(preview && preview.baseRevision !== revision);
  const choose = (next: File | null) => { setFile(next); setPreview(null); setError(""); };
  async function inspect() {
    if (!file || !revision || busy) return;
    setPreview(null); setError("");
    if (file.size < 1 || file.size > MAX_BYTES || !file.name.toLowerCase().endsWith(".json")) {
      setError("Legfeljebb 500 KB méretű JSON-fájl tölthető be."); return;
    }
    setBusy(true);
    try {
      const raw = await file.text();
      if (new TextEncoder().encode(raw).length > MAX_BYTES) throw new Error("A JSON túl nagy.");
      const response = await fetch(PATH, { method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" }, body: raw });
      const result = await response.json().catch(() => null) as (Preview & { error?: string }) | { error?: string } | null;
      if (!response.ok || !result || !("ok" in result) || !result.ok || !("updates" in result)) {
        throw new Error(result && "error" in result ? result.error || "Az ellenőrzés sikertelen." : "Az ellenőrzés sikertelen.");
      }
      setPreview(result as Preview);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "A fájl nem ellenőrizhető."); }
    finally { setBusy(false); }
  }

  return <details className={styles.authoring}>
    <summary><span>GPT ászana-authoring</span><small>Startup Kit → Result JSON → változás-előnézet</small></summary>
    <div className={styles.body}>
      <p>Az aktuális ászanatárból töltsd le a Startup Kitet, majd add át a GPT-nek. A visszakapott Result JSON-t itt csak előellenőrizzük. Ez a lépés nem ment adatlapot és nem cserél képet.</p>
      <div className={styles.controls}>
        <a href={PATH} download="yasuragi-asana-startup-v1.json" className={styles.button}>Asana Startup Kit letöltése ↓</a>
        <label className={styles.fileLabel}>Result JSON kiválasztása
          <input type="file" accept="application/json,.json" onChange={(e) => choose(e.target.files?.[0] ?? null)} disabled={busy} />
        </label>
        <button type="button" onClick={() => void inspect()} disabled={busy || !file || !revision}>{busy ? "Ellenőrzés…" : "Változások előnézete"}</button>
      </div>
      {file && <p className={styles.muted}>Kiválasztott fájl: {file.name}</p>}
      {!revision && <p className={styles.warning}>Az aktuális ászanatár revíziója nem áll rendelkezésre. Előbb frissítsd a katalógust.</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {stale && <p className={styles.warning} role="status">Az ászanatár időközben változott. Tölts le új Startup Kitet, és ellenőrizd újra a Resultot.</p>}
      {preview && !stale && <div className={styles.results} aria-live="polite">
        <div className={styles.resultHeader}>
          <strong>Változásterv · {preview.updates.length} módosított · {preview.proposals.length} új javaslat</strong>
          <span>{preview.ready ? "Előellenőrzés rendben" : "Javítást igényel"}</span>
        </div>
        <p className={styles.muted}>Változatlan: {preview.unchanged}. Az előnézet nem ír a katalógusba; az adatok és illusztrációk nem változtak.</p>
        {preview.updates.map((entry) => <div className={styles.result} key={entry.poseId}>
          <div className={styles.resultLine}><strong>{entry.nameHu}</strong><span>{entry.state === "ready" ? "Ellenőrizhető" : "Hibás"}</span></div>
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
          <button type="button" onClick={() => onNavigate(entry.poseId)}>Adatlap megnyitása</button>
        </div>)}
        {preview.proposals.map((entry) => <div className={styles.result} key={entry.poseId}>
          <div className={styles.resultLine}><strong>{entry.nameHu}</strong><span>Új ászana · {entry.state}</span></div>
          <p>{entry.poseId} · Illusztrációs brief: {entry.illustrationBrief}</p>
          {entry.reasons.map((reason, index) => <p className={styles.errorText} key={index}>{reason}</p>)}
        </div>)}
        {!preview.updates.length && !preview.proposals.length && <p>Nincs módosítási javaslat.</p>}
        <p className={styles.warning}>U07b: előnézet kizárólag. Az új vagy módosított ászanák átvétele, képfeltöltése és szakmai jóváhagyása külön művelet lesz.</p>
      </div>}
    </div>
  </details>;
}
