"use client";

import { useCallback, useEffect, useState } from "react";
import { releaseModuleName, releaseStateLabel } from "@/lib/kclReleaseUx";
import styles from "./release.module.css";

type JournalView = { candidateSha: string; state: string; modules: string[]; branch: string; head: string;
  commit: string | null; rollbackOf: string | null; gitAvailable: boolean; recoveryReason: string | null };
type Action = "commit" | "recover" | "push" | "reconcile" | "prepare-rollback";
const labels: Record<Action, string> = {
  commit: "Kiadás rögzítése helyben", recover: "Megszakadt kiadás helyreállítása",
  push: "Küldés az online Kincstartóba", reconcile: "Küldés állapotának ellenőrzése",
  "prepare-rollback": "Visszaállítás előkészítése",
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
    const explanation = action === "push" ? "Ez elküldi a már helyben rögzített kiadást a jóváhagyott távoli repóba. A telepítés külön ellenőrzendő." : action === "commit" ? "Ez helyben rögzíti az ellenőrzött tartalmat. Még nem küld semmit online." : action === "prepare-rollback" ? "Ez csak előkészíti a visszaállítást; a tényleges kiadáshoz külön jóváhagyás szükséges." : "A rendszer ellenőrzi és rendezi a mentett kiadási állapotot.";
    if (!window.confirm(`${labels[action]}?\n${(action === "prepare-rollback" ? chosen : journal.modules).map(releaseModuleName).join(", ")}\n${explanation}`)) return;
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
  if (!journal) return <><p role={error ? "alert" : "status"}>{error ? "A mentett kiadás most nem nyitható meg." : "Mentett kiadás ellenőrzése…"}</p>{error && <details><summary>Technikai részletek</summary><p>{error}</p></details>}</>;
  const available: Action[] = journal.state === "frozen" ? ["commit"] :
    journal.state === "applying" || journal.state === "recovery-required" ? ["recover"] :
    journal.state === "local-committed" || journal.state === "push-failed" ? ["push"] :
    journal.state === "push-pending" ? ["reconcile"] : journal.state === "pushed" ? ["prepare-rollback"] : [];
  return <section aria-label="Mentett kiadás">
    <h2>{journal.modules.map(releaseModuleName).join(" · ")}</h2>
    <p className={styles.metrics}>{releaseStateLabel(journal.state)}</p>
    {journal.state === "frozen" && <p>A kiadás előnézete elmentve. A következő lépés a helyi rögzítés.</p>}
    {(journal.state === "local-committed" || journal.state === "push-failed") && <p>A tartalom helyben rögzítve. Csak külön jóváhagyással küldhető online.</p>}
    {journal.state === "pushed" && <p>A kiadást elküldtük. Az online telepítés állapota még nem igazolt.</p>}
    {journal.recoveryReason && <p role="alert">A korábbi művelet megszakadt. Ellenőrzés szükséges.</p>}
    {!journal.gitAvailable && <p role="status">A kiadási műveletek még nincsenek engedélyezve ezen a helyi példányon. A mentett kiadás ettől megmarad.</p>}
    {available.includes("prepare-rollback") && <fieldset><legend>Visszaállítandó terek</legend>{journal.modules.map(module =>
      <label key={module}><input type="checkbox" checked={chosen.includes(module)} onChange={event =>
        setChosen(current => event.target.checked ? [...current, module] : current.filter(value => value !== module))} />{releaseModuleName(module)}</label>)}</fieldset>}
    {available.map(action => <button className={styles.primary} key={action} type="button" disabled={busy || !journal.gitAvailable} onClick={() => act(action)}>{labels[action]}</button>)}
    {newCandidate && <p role="status"><a href={`/admin/kiadasok?candidateSha=${newCandidate}`}>Előkészített visszaállítás megnyitása →</a>. Külön helyi rögzítés és küldés szükséges.</p>}
    {error && <p role="alert">A művelet nem igazolható. Frissítsd a kiadás állapotát újrapróbálás előtt.</p>}
    <details><summary>Technikai részletek</summary><dl className={styles.facts}><dt>Azonosító</dt><dd><code>{candidateSha}</code></dd><dt>Állapot</dt><dd>{journal.state}</dd>
      <dt>Modulok</dt><dd>{journal.modules.join(", ")}</dd><dt>Git alap</dt><dd><code>{journal.branch} · {journal.head}</code></dd>
      {journal.commit && <><dt>Helyi kiadási commit</dt><dd><code>{journal.commit}</code></dd></>}
      {journal.rollbackOf && <><dt>Visszaállítás forrása</dt><dd><code>{journal.rollbackOf}</code></dd></>}</dl>
      {journal.recoveryReason && <p>{journal.recoveryReason}</p>}{error && <p>{error}</p>}
      <p>A push nem igazolja a telepített állapotot. Az éles forrásváltás külön operátori döntés.</p></details>
  </section>;
}
