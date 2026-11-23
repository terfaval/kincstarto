"use client";
import { useEffect, useState } from "react";
import type { SavedPracticeV2Draft } from "../lib/practice-v2-draft-store";
import type { V2EditorialGate, V2EditorialAttestations } from "../lib/practice-v2-review";
import type { V2ReviewReceipt } from "../lib/practice-v2-review-store";
import styles from "../styles/YasuragiV2DraftAdmin.module.css";

const API = "/api/admin/yasuragi/practices/v2/review";
type ResponseData = {
  ok?: boolean;
  error?: string;
  gate?: V2EditorialGate;
  draftSha256?: string;
  receipt?: V2ReviewReceipt | null;
  receiptCurrent?: boolean;
};
const emptyChecks = (): V2EditorialAttestations => ({ scriptReviewed: false, movementReviewed: false, previewChecked: false });

/** An explicit, manual editorial attestation. This is never a publishing control. */
export default function YasuragiV2ReviewPanel({ draft }: { draft: SavedPracticeV2Draft }) {
  const [result, setResult] = useState<ResponseData | null>(null);
  const [checks, setChecks] = useState<V2EditorialAttestations>(emptyChecks);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const draftId = draft.draftId;
  useEffect(() => {
    let alive = true;
    setResult(null); setChecks(emptyChecks()); setError(""); setMessage("");
    void (async () => {
      try {
        const response = await fetch(`${API}?draft=${encodeURIComponent(draftId)}`, { credentials: "same-origin", cache: "no-store" });
        const data = await response.json() as ResponseData;
        if (!response.ok || !data.ok || !data.gate) throw new Error(data.error ?? "A v2 jóváhagyási kapu nem olvasható.");
        if (alive) setResult(data);
      } catch (cause) { if (alive) setError(cause instanceof Error ? cause.message : "Ellenőrzési hiba."); }
    })();
    return () => { alive = false; };
  }, [draftId]);

  async function refresh() {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(`${API}?draft=${encodeURIComponent(draftId)}`, { credentials: "same-origin", cache: "no-store" });
      const data = await response.json() as ResponseData;
      if (!response.ok || !data.ok || !data.gate) throw new Error(data.error ?? "A kapu nem frissíthető.");
      setResult(data);
    } catch (cause) { setResult(null); setError(cause instanceof Error ? cause.message : "Frissítési hiba."); }
    finally { setBusy(false); }
  }
  async function signoff() {
    if (!result?.gate?.eligible || !result.draftSha256 || !Object.values(checks).every(Boolean) || busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(API, { method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({
          action: "signoff", draftId, expectedSha256: result.draftSha256,
          expectedLibrarySha256: result.gate.librarySha256, attestations: checks,
        }),
      });
      const data = await response.json() as ResponseData;
      if (!response.ok || !data.ok) throw new Error(data.error ?? "A jóváhagyás mentése nem sikerült.");
      // Verify the receipt from the authoritative private store, not the POST response.
      const freshResponse = await fetch(`${API}?draft=${encodeURIComponent(draftId)}`, { credentials: "same-origin", cache: "no-store" });
      const fresh = await freshResponse.json() as ResponseData;
      if (!freshResponse.ok || !fresh.ok || !fresh.gate || !fresh.receiptCurrent)
        throw new Error("A jóváhagyás friss visszaolvasása nem igazolt. Ellenőrizd az előzményt; ne ismételd automatikusan.");
      setResult(fresh);
      setChecks(emptyChecks());
      setMessage("Szerkesztői jóváhagyási nyugta rögzítve és visszaolvasva. Ez nem publikálás.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "A jóváhagyás nem igazolható. Ne ismételd automatikusan."); }
    finally { setBusy(false); }
  }

  return <section className={styles.panel} aria-label="V2 szerkesztői jóváhagyás">
    <div className={styles.row}><h2>V2 szerkesztői ellenőrzés</h2><button type="button" disabled={busy} onClick={() => { void refresh(); }}>Frissítés</button></div>
    <p className={styles.hint}>Csak a mentett, változatlan v2 tervezet és az élő ászanatár aktuális állapota alapján. A jóváhagyás nem tesz semmit nyilvánossá.</p>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {message && <p className={styles.message} role="status">{message}</p>}
    {!result?.gate && !error && <p>Jóváhagyási kapu betöltése…</p>}
    {result?.gate && <>
      <p><strong>{result.receiptCurrent ? "Érvényes korábbi jóváhagyás" : result.gate.eligible ? "Jóváhagyásra alkalmas" : "Jóváhagyást blokkoló hiányok"}</strong></p>
      <p className={styles.hint}>Hivatkozott pózok: {result.gate.requiredPoseCount} kötelező, {result.gate.optionalPoseCount} további · Élő könyvtár SHA: {result.gate.librarySha256.slice(0, 12)}</p>
      {result.gate.blockers.length > 0 && <ul>{result.gate.blockers.map((b, i) => <li key={`${b.code}-${i}`}>{b.label}</li>)}</ul>}
      <label className={styles.check}><input type="checkbox" checked={checks.scriptReviewed} onChange={e => setChecks(v => ({ ...v, scriptReviewed: e.target.checked }))} /> A teljes szöveget és minden elérhető útvonalat áttekintettem.</label>
      <label className={styles.check}><input type="checkbox" checked={checks.movementReviewed} onChange={e => setChecks(v => ({ ...v, movementReviewed: e.target.checked }))} /> A mozdulatokat, alternatívákat és biztonságos átvezetéseket szakmailag ellenőriztem.</label>
      <label className={styles.check}><input type="checkbox" checked={checks.previewChecked} onChange={e => setChecks(v => ({ ...v, previewChecked: e.target.checked }))} /> Az összes elérhető ágat manuálisan kipróbáltam az admin előnézetben.</label>
      <div className={styles.actions}><button type="button" disabled={busy || result.receiptCurrent || !result.gate.eligible || !Object.values(checks).every(Boolean)} onClick={() => { void signoff(); }}>Szerkesztői jóváhagyás rögzítése</button></div>
      <p className={styles.hint}>Publikálás: TILTVA. A v2 publikus lejátszó, a kiadási infrastruktúra és a borítók nyilvános ellenőrzése még hiányzik.</p>
    </>}
  </section>;
}
