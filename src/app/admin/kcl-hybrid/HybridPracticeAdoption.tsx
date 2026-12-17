"use client";

import Link from "next/link";
import { useState } from "react";
import styles from "./sync.module.css";
import type { PracticeV2DraftSummary } from "@/features/yasuragi/lib/practice-v2-draft-store";

const DRAFT = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
const SHA = /^[a-f0-9]{64}$/;
export default function HybridPracticeAdoption({ drafts, listAvailable, hasMore }: {
  drafts: PracticeV2DraftSummary[]; listAvailable: boolean; hasMore: boolean;
}) {
  const [draftId, setDraftId] = useState("");
  const [expectedSha256, setExpectedSha256] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [previewHref, setPreviewHref] = useState<string | null>(null);
  function chooseDraft(id: string) {
    const selected = drafts.find(item => item.draftId === id);
    setDraftId(selected?.draftId ?? "");
    setExpectedSha256(selected?.sha256 ?? "");
    setConfirmed(false); setPreviewHref(null);
  }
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
      <label>Mentett natív tervezet
        <select value={draftId} onChange={event => chooseDraft(event.target.value)} disabled={busy || !listAvailable}>
          <option value="">Válassz tervezetet</option>
          {drafts.map(item => <option key={item.draftId} value={item.draftId}>{item.title} · {item.createdAt}</option>)}
        </select>
      </label>
      <label>Natív tervezet azonosítója<input value={draftId} onChange={event => setDraftId(event.target.value.trim())} disabled={busy} autoComplete="off" /></label>
      <label>Natív tartalmi SHA-256<input value={expectedSha256} onChange={event => setExpectedSha256(event.target.value.trim().toLowerCase())} disabled={busy} autoComplete="off" /></label>
    </div>
    {!listAvailable && <p role="status">A natív tervezetlista jelenleg nem olvasható.</p>}
    {hasMore && <p>A lista első oldala látható. Régebbi tervezethez használd a kézi azonosítót.</p>}
    <label className={styles.confirm}><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={busy} />Jóváhagyom a helyi HYB revízió létrehozását.</label>
    <button type="button" disabled={busy || !confirmed || !DRAFT.test(draftId) || !SHA.test(expectedSha256)} onClick={() => void adopt()}>
      {busy ? "Átvétel és visszaellenőrzés…" : "Helyi átvétel"}
    </button>
    <p role="status">{message}</p>
    {previewHref && <Link href={previewHref}>Privát gyakorláspróba →</Link>}
  </section>;
}
