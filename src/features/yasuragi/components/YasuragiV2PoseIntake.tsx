"use client";

import { useCallback, useEffect, useState } from "react";
import type { SavedV2AuthoringProject } from "../lib/practice-v2-authoring-project";
import type { V2PoseIntakeItem } from "../lib/practice-v2-pose-intake";
import styles from "../styles/YasuragiV2DraftAdmin.module.css";

const API = "/api/admin/yasuragi/practices/v2/pose-intake";
type Preview = { ok?: boolean; error?: string; projectId?: string; projectSha256?: string; revision?: string; items?: V2PoseIntakeItem[] };
type Creation = { ok?: boolean; error?: string; poseId?: string };
const stateText: Record<V2PoseIntakeItem["state"], string> = {
  ready: "Átvehető új tervezet", collision: "Már létező ID vagy slug", invalid: "Adatlap javítandó", unsafe: "Nem biztonságos állapot",
};

/** Separate, opt-in workflow; never triggered by opening a project or by preflight. */
export default function YasuragiV2PoseIntake({ project }: { project: SavedV2AuthoringProject }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [approved, setApproved] = useState(false);
  const [submitted, setSubmitted] = useState<string[]>([]);
  const load = useCallback(async () => {
    setBusy(true); setError(""); setApproved(false);
    try {
      const response = await fetch(`${API}?project=${encodeURIComponent(project.projectId)}`, { credentials: "same-origin", cache: "no-store" });
      const value = await response.json() as Preview;
      if (!response.ok || !value.ok || !value.items || !value.revision || value.projectSha256 !== project.sha256)
        throw new Error(value.error ?? "Az ászanák aktuális ellenőrzése nem sikerült.");
      setPreview(value);
    } catch (cause) { setPreview(null); setError(cause instanceof Error ? cause.message : "Ellenőrzési hiba."); }
    finally { setBusy(false); }
  }, [project.projectId, project.sha256]);
  useEffect(() => { void load(); }, [load]);
  const selected = preview?.items?.find(item => item.poseId === selectedId);
  async function create() {
    if (busy || !approved || !selected || selected.state !== "ready" || !preview?.revision || submitted.includes(selected.poseId)) return;
    if (!window.confirm(`Új, jóváhagyatlan ászanatervezet felvétele a közös ászanatárba?\n\n${selected.nameHu} (${selected.poseId})\n\nKép és jóváhagyás nélkül; a v2 gyakorlás nem módosul.`)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(API, { method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: project.projectId, projectSha256: project.sha256,
          poseId: selected.poseId, expectedRevision: preview.revision, confirm: true }),
      });
      const value = await response.json() as Creation;
      if (!response.ok || !value.ok) throw new Error(value.error ?? "Az ászanaátvétel nem sikerült.");
      setSubmitted(previous => [...previous, selected.poseId]);
      setApproved(false);
      setMessage(`Az új ászanatervezet létrejött: ${selected.poseId}. Kép, validálás, gyakorlásmentés és publikáció nem történt. Másik póz előtt frissítsd az ellenőrzést.`);
      // Do not immediately trust a possibly stale Blob catalogue read; require explicit refresh.
      setPreview(null);
    } catch (cause) { setApproved(false); setPreview(null); setError(cause instanceof Error ? cause.message : "Az átvétel kimenetele bizonytalan. Ellenőrizd az ászanatárat; ne próbáld újra automatikusan."); }
    finally { setBusy(false); }
  }
  return <section className={styles.intake} aria-label="Megőrzött GPT-projekt ászanajavaslatai">
    <div className={styles.row}><h3>Ászanajavaslatok átvétele</h3><button type="button" onClick={() => { void load(); }} disabled={busy}>Aktuális ászanatár ellenőrzése</button></div>
    <p className={styles.hint}>Projekt: <code>{project.projectId}</code> · {project.source.poseProposals.length} javaslat. Egyenként, külön megerősítéssel vehetők fel új, jóváhagyatlan adatlapként.</p>
    {busy && <p role="status" className={styles.hint}>Ellenőrzés vagy mentés folyamatban…</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    {message && <p className={styles.message} role="status">{message}</p>}
    {preview && <div className={styles.list}>{preview.items?.map(item => <article key={item.poseId} className={styles.intakeItem}>
      <div><strong>{item.nameHu}</strong><small>{item.nameEn} · <code>{item.poseId}</code> · {stateText[item.state]}</small></div>
      <button type="button" disabled={busy || submitted.includes(item.poseId)} onClick={() => { setSelectedId(item.poseId); setApproved(false); }} aria-pressed={selectedId === item.poseId}>{submitted.includes(item.poseId) ? "Átvéve" : "Részletek"}</button>
    </article>)}</div>}
    {selected && preview && <div className={styles.intakeDetail}>
      <h4>{selected.nameHu} · {stateText[selected.state]}</h4>
      <p><strong>Slug:</strong> <code>{selected.slug}</code></p>
      <details><summary>Illusztrációs brief (csak tájékoztatás)</summary><p className={styles.hint}>{selected.illustrationBrief}</p></details>
      {selected.reasons.length > 0 && <ul>{selected.reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>}
      {selected.state === "ready" && !submitted.includes(selected.poseId) && <>
        <label className={styles.intakeCheck}><input type="checkbox" checked={approved} onChange={event => setApproved(event.target.checked)} disabled={busy} /> Ellenőriztem a kiválasztott ászanajavaslatot, és csak új, jóváhagyatlan adatlapot szeretnék felvenni.</label>
        <button type="button" disabled={busy || !approved} onClick={() => { void create(); }}>Kiválasztott új ászanatervezet felvétele</button>
      </>}
    </div>}
    <p className={styles.hint}>Az átvétel nem tölt fel képet, nem validál, és nem ment vagy publikál v2 gyakorlást. Ütközés esetén nincs felülírás.</p>
  </section>;
}
