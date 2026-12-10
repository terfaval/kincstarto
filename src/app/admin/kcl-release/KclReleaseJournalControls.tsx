"use client";

import { useCallback, useEffect, useState } from "react";

type JournalView = { candidateSha: string; state: string; modules: string[]; branch: string; head: string;
  commit: string | null; rollbackOf: string | null; gitAvailable: boolean; recoveryReason: string | null };
type Action = "commit" | "recover" | "push" | "reconcile" | "prepare-rollback";
const labels: Record<Action, string> = {
  commit: "Helyi tartalomcommit", recover: "Megszakított helyi művelet helyreállítása",
  push: "Külön push jóváhagyása", reconcile: "Távoli push állapot ellenőrzése",
  "prepare-rollback": "Kiválasztott modulok visszaállító jelöltje",
};

export default function KclReleaseJournalControls({ candidateSha }: { candidateSha: string }) {
  const [journal, setJournal] = useState<JournalView | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [newCandidate, setNewCandidate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    const response = await fetch(`/api/admin/kcl/release?candidateSha=${encodeURIComponent(candidateSha)}`, { cache: "no-store" });
    const value = await response.json() as JournalView & { error?: string };
    if (!response.ok) throw new Error(value.error ?? "A journal nem olvasható.");
    setJournal(value);
    setChosen(previous => previous.length ? previous.filter(module => value.modules.includes(module)) : value.modules);
  }, [candidateSha]);
  useEffect(() => { let active = true; refresh().catch(failure => {
    if (active) setError(failure instanceof Error ? failure.message : "A journal nem olvasható.");
  }); return () => { active = false; }; }, [refresh]);
  async function act(action: Action) {
    if (!journal || busy || !journal.gitAvailable) return;
    if (action === "prepare-rollback" && !chosen.length) { setError("Jelölj ki legalább egy modult."); return; }
    const target = action === "push" ? journal.commit : journal.head;
    if (!window.confirm(`${labels[action]}?\nJelölt: ${candidateSha}\nÁg: ${journal.branch}\nGit: ${target ?? "nincs"}\nModulok: ${(action === "prepare-rollback" ? chosen : journal.modules).join(", ")}`)) return;
    setBusy(true); setError(null);
    try {
      const body: Record<string, unknown> = { action, candidateSha };
      if (action === "commit" || action === "push" || action === "prepare-rollback")
        body.expectedCommit = action === "commit" ? journal.head : journal.commit;
      if (action === "prepare-rollback") body.modules = chosen;
      const response = await fetch("/api/admin/kcl/release/transaction", { method: "POST",
        headers: { "Content-Type": "application/json", "X-KCL-Release-Confirmed": action }, body: JSON.stringify(body) });
      const result = await response.json() as { candidateSha?: string; error?: string };
      if (!response.ok) throw new Error(result.error ?? "A művelet nem igazolható.");
      if (action === "prepare-rollback" && result.candidateSha) setNewCandidate(result.candidateSha);
      await refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "A művelet nem igazolható."); }
    finally { setBusy(false); }
  }
  if (!journal) return <p role={error ? "alert" : "status"}>{error ?? "Journal betöltése…"}</p>;
  const available: Action[] = journal.state === "frozen" ? ["commit"] :
    journal.state === "applying" || journal.state === "recovery-required" ? ["recover"] :
    journal.state === "local-committed" || journal.state === "push-failed" ? ["push"] :
    journal.state === "push-pending" ? ["reconcile"] : journal.state === "pushed" ? ["prepare-rollback"] : [];
  return <section aria-label="Tartós kiadási journal">
    <h2>Tartós jelölt</h2>
    <dl><dt>Azonosító</dt><dd><code>{candidateSha}</code></dd><dt>Állapot</dt><dd>{journal.state}</dd>
      <dt>Modulok</dt><dd>{journal.modules.join(", ")}</dd><dt>Git alap</dt><dd><code>{journal.branch} · {journal.head}</code></dd>
      {journal.commit && <><dt>Helyi kiadási commit</dt><dd><code>{journal.commit}</code></dd></>}
      {journal.rollbackOf && <><dt>Visszaállítás forrása</dt><dd><code>{journal.rollbackOf}</code></dd></>}</dl>
    {journal.recoveryReason && <p role="alert">Megszakítás: {journal.recoveryReason}</p>}
    {!journal.gitAvailable && <p role="status">A Git-műveletek zárva vannak. Helyi mód, külön tranzakciós opt-in és jóváhagyott remote/ág szükséges.</p>}
    {available.includes("prepare-rollback") && <fieldset><legend>Visszaállítandó modulok</legend>{journal.modules.map(module =>
      <label key={module}><input type="checkbox" checked={chosen.includes(module)} onChange={event =>
        setChosen(current => event.target.checked ? [...current, module] : current.filter(value => value !== module))} />{module}</label>)}</fieldset>}
    {available.map(action => <button key={action} type="button" disabled={busy || !journal.gitAvailable} onClick={() => act(action)}>{labels[action]}</button>)}
    {newCandidate && <p role="status">Új visszaállító jelölt: <a href={`/admin/kcl-release?candidateSha=${newCandidate}`}><code>{newCandidate}</code></a>. Külön commit és push szükséges.</p>}
    {error && <p role="alert">{error} Frissítsd a journal állapotát újrapróbálás előtt.</p>}
    <p>A push nem igazolja a telepített állapotot. Az éles forrásváltás külön operátori döntés.</p>
  </section>;
}
