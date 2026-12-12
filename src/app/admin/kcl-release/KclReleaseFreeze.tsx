"use client";

import { useEffect, useState } from "react";
import { releaseModuleName, releaseStateLabel } from "@/lib/kclReleaseUx";
import styles from "./release.module.css";

type Props = { candidateSha: string; modules: string[]; disabled: boolean };

/** Freeze is an explicit workspace operation; it does not stage or commit content. */
export default function KclReleaseFreeze({ candidateSha, modules, disabled }: Props) {
  const [state, setState] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    fetch(`/api/admin/kcl/release?candidateSha=${encodeURIComponent(candidateSha)}`, { cache: "no-store" })
      .then(async response => response.ok ? response.json() as Promise<{ state: string }> : null)
      .then(result => { if (active && result) setState(result.state); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [candidateSha]);
  async function freeze() {
    if (busy || disabled || !window.confirm(`Elmented a kiválasztott terek kiadási előnézetét?\n${modules.map(releaseModuleName).join(", ")}\nEz még nem változtat az online Kincstartón.`)) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch("/api/admin/kcl/release", { method: "POST",
        headers: { "Content-Type": "application/json", "X-KCL-Release-Confirmed": "freeze" },
        body: JSON.stringify({ modules, expectedCandidateSha: candidateSha }) });
      const result = await response.json() as { state?: string; error?: string };
      if (!response.ok || !result.state) throw new Error(result.error ?? "A kiadási előnézet nem menthető.");
      setState(result.state);
    } catch (failure) {
      const saved = await fetch(`/api/admin/kcl/release?candidateSha=${encodeURIComponent(candidateSha)}`, { cache: "no-store" })
        .then(async response => response.ok ? response.json() as Promise<{ state: string }> : null).catch(() => null);
      if (saved?.state) setState(saved.state);
      else setError(failure instanceof Error ? failure.message : "A kiadási előnézet nem menthető.");
    }
    finally { setBusy(false); }
  }
  return <div>
    <button className={styles.primary} type="button" onClick={freeze} disabled={disabled || busy || state !== null}>
      {busy ? "Ellenőrzés és mentés…" : state ? "Kiadási előnézet elmentve" : "Kiadási előnézet mentése"}
    </button>
    {state && <p role="status">{releaseStateLabel(state)}. <a href={`/admin/kiadasok?candidateSha=${candidateSha}`}>Kiadás folytatása →</a></p>}
    {error && <><p role="alert">A mentés nem sikerült. Frissítsd az előnézetet és próbáld újra.</p><details><summary>Technikai részletek</summary><p>{error}</p></details></>}
  </div>;
}
