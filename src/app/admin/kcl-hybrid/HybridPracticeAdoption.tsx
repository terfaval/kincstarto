"use client";

import Link from "next/link";
import { useState } from "react";
import styles from "./sync.module.css";

const DRAFT = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
const SHA = /^[a-f0-9]{64}$/;
export default function HybridPracticeAdoption() {
  const [draftId, setDraftId] = useState("");
  const [expectedSha256, setExpectedSha256] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [previewHref, setPreviewHref] = useState<string | null>(null);
  async function adopt() {
    setBusy(true); setMessage(""); setPreviewHref(null);
    try {
      const response = await fetch("/api/admin/kcl/hybrid/yasuragi/practice", { method: "POST",
        headers: { "Content-Type": "application/json" }, credentials: "same-origin",
        body: JSON.stringify({ draftId, expectedSha256 }) });
      const body: unknown = await response.json();
      if (!body || typeof body !== "object") throw new Error("Az átvétel eredménye nem olvasható.");
      const result = body as Record<string, unknown>;
      if (!response.ok || result.ok !== true || typeof result.revisionId !== "string" ||
        typeof result.previewHref !== "string" || !result.previewHref.startsWith("/admin/yasuragi/practices/v2/preview/hybrid/"))
        throw new Error(typeof result.error === "string" ? result.error : "Az átvétel nem igazolható.");
      setMessage(`Ellenőrzött helyi revízió: ${result.revisionId}`);
      setPreviewHref(result.previewHref);
      setConfirmed(false);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Az átvétel nem igazolható."); }
    finally { setBusy(false); }
  }
  return <section className={styles.adoption} aria-label="Natív Yasuragi tervezet helyi átvétele">
    <h2>Yasuragi gyakorlás átvétele</h2>
    <p>A már elmentett natív v2 tervezetet másolja a helyi HYB munkatárba. Kiadás és online feltöltés nem történik.</p>
    <div className={styles.adoptionFields}>
      <label>Natív tervezet azonosítója<input value={draftId} onChange={event => setDraftId(event.target.value.trim())} disabled={busy} autoComplete="off" /></label>
      <label>Natív tartalmi SHA-256<input value={expectedSha256} onChange={event => setExpectedSha256(event.target.value.trim().toLowerCase())} disabled={busy} autoComplete="off" /></label>
    </div>
    <label className={styles.confirm}><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={busy} />Jóváhagyom a helyi HYB revízió létrehozását.</label>
    <button type="button" disabled={busy || !confirmed || !DRAFT.test(draftId) || !SHA.test(expectedSha256)} onClick={() => void adopt()}>
      {busy ? "Átvétel és visszaellenőrzés…" : "Helyi átvétel"}
    </button>
    <p role="status">{message}</p>
    {previewHref && <Link href={previewHref}>Privát gyakorláspróba →</Link>}
  </section>;
}
