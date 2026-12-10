"use client";

import { useEffect, useState } from "react";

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
    if (busy || disabled || !window.confirm(`Befagyasztod a ${modules.join(", ")} modul pontos, ellenőrzött jelöltjét?\n${candidateSha}`)) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch("/api/admin/kcl/release", { method: "POST",
        headers: { "Content-Type": "application/json", "X-KCL-Release-Confirmed": "freeze" },
        body: JSON.stringify({ modules, expectedCandidateSha: candidateSha }) });
      const result = await response.json() as { state?: string; error?: string };
      if (!response.ok || !result.state) throw new Error(result.error ?? "A jelölt nem fagyasztható be.");
      setState(result.state);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "A jelölt nem fagyasztható be."); }
    finally { setBusy(false); }
  }
  return <div>
    <button type="button" onClick={freeze} disabled={disabled || busy || state !== null}>
      {busy ? "Ellenőrzés és mentés…" : state ? "Befagyasztott jelölt" : "Jelölt befagyasztása"}
    </button>
    {state && <p role="status">Tartós jelölt: <code>{candidateSha}</code> · {state}. A Git-index és a remote változatlan. <a href={`/admin/kcl-release?candidateSha=${candidateSha}`}>Jelölt megnyitása</a></p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
