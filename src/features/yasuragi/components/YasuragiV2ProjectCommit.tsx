"use client";

import { useState } from "react";
import type { SavedV2AuthoringProject } from "../lib/practice-v2-authoring-project";
import styles from "../styles/YasuragiV2DraftAdmin.module.css";

const API = "/api/admin/yasuragi/practices/v2/authoring-commit";
type Review = {
  ready: boolean;
  issues: string[];
  proposals: { poseId: string; name: string; state: "received" | "missing" | "collision" | "invalid" }[];
  missingRequiredIds: string[];
  missingOptionalIds: string[];
  baselineDraftId: string | null;
  newestDraftId: string | null;
  practiceId: string;
  practiceTitle: string;
  practiceVersion: string;
  nodeCount: number;
  imagePreviewAvailable: boolean;
  reviewSha256: string;
};
type ResponseBody = { ok?: boolean; error?: string; review?: Review; draftId?: string; issues?: string[] };

/** U04 keeps the archived project immutable; only explicit verified save creates a v2 draft. */
export default function YasuragiV2ProjectCommit({ project, onSaved }: { project: SavedV2AuthoringProject; onSaved: (draftId: string) => void }) {
  const [review, setReview] = useState<Review | null>(null);
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function perform(action: "review" | "save") {
    if (busy || (action === "save" && (!approved || !review?.ready))) return;
    if (action === "save" && !window.confirm("Új, privát v2 tervezetverziót mentesz ebből a GPT-projektből. A korábbi verzió és az ászanatár változatlan marad. Folytatod?")) return;
    setBusy(true); setError("");
    if (action === "review") { setReview(null); setApproved(false); }
    try {
      const response = await fetch(API, { method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, projectId: project.projectId, projectSha256: project.sha256,
          ...(action === "save" ? { reviewSha256: review!.reviewSha256, confirm: true } : {}) }),
      });
      const data = await response.json() as ResponseBody;
      if (!response.ok || !data.ok) throw new Error([data.error, ...(data.issues ?? [])].filter(Boolean).join(" ") || "A v2 változat mentése nem sikerült.");
      if (action === "review") {
        if (!data.review) throw new Error("Hiányzó ellenőrzési eredmény.");
        setReview(data.review);
      } else {
        setReview(null); setApproved(false);
        if (!data.draftId) throw new Error("A mentés visszaigazolása nem teljes. Ellenőrizd a privát tervezetlistát.");
        onSaved(data.draftId);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "A v2 projekt ellenőrzése sikertelen.");
      if (action === "save") { setReview(null); setApproved(false); }
    } finally { setBusy(false); }
  }

  return <section className={styles.projectCommit} aria-label="GPT projekt gyakorlásának v2 mentése">
    <h3>Gyakorlásverzió mentése · U04</h3>
    <p className={styles.hint}>A GPT-projektből csak új, privát v2 tervezet készülhet. A már átvett draft ászanák elfogadhatók függőségként, de a hiányzó képek továbbra is blokkolhatják a lejátszást és a publikálást.</p>
    <button type="button" onClick={() => { void perform("review"); }} disabled={busy}>{busy ? "Ellenőrzés…" : review ? "Ellenőrzés frissítése" : "Mentés előtti ellenőrzés"}</button>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {review && <div className={styles.projectCommitReview} aria-live="polite">
      <strong>{review.ready ? "Menthető privát tervezetként" : "A mentés még nem engedélyezett"}</strong>
      <p>{review.practiceTitle} · {review.practiceVersion} · {review.nodeCount} egység</p>
      <p className={styles.hint}>{review.baselineDraftId ? "Alapverzió: " + review.baselineDraftId : "Új gyakorlás, korábbi v2 tervezet nélkül"} · {review.imagePreviewAvailable ? "Képes előnézet elérhető" : "Képes előnézet még nem teljes"}</p>
      <ul>{review.proposals.map(item => <li key={item.poseId}>{item.name} ({item.poseId}): {{ received: "már átvéve", missing: "még nincs átvéve", collision: "ütközés", invalid: "hibás adat" }[item.state]}</li>)}</ul>
      {review.missingRequiredIds.length > 0 && <p className={styles.error}>Hiányzó kötelező pózok: {review.missingRequiredIds.join(", ")}</p>}
      {review.missingOptionalIds.length > 0 && <p className={styles.hint}>Hiányzó opcionális pózok: {review.missingOptionalIds.join(", ")}</p>}
      {review.issues.length > 0 && <ul>{review.issues.map((item, index) => <li key={index}>{item}</li>)}</ul>}
      {review.ready && <>
        <label className={styles.intakeCheck}><input type="checkbox" checked={approved} onChange={event => setApproved(event.target.checked)} />
          Ellenőriztem a gyakorlás címét, verzióját, alapverzióját és az átvett ászanákat. Új privát tervezetet szeretnék menteni.</label>
        <button type="button" disabled={!approved || busy} onClick={() => { void perform("save"); }}>Új v2 tervezetverzió mentése</button>
      </>}
    </div>}
  </section>;
}
