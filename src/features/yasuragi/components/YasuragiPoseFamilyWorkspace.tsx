"use client";

import { useEffect, useRef, useState } from "react";
import type { Pose } from "@/lib/yogiKnowledgeSchema";
import { resolveYogiImageUrl } from "@/lib/yogiImageUrl";
import { buildPoseFamilyReview, parsePoseFamilyPilot, POSE_FAMILY_RELATION_KINDS, type PoseFamily, type PoseFamilyPilot, type PoseFamilyRelationKind } from "../lib/pose-families";
import { assertFamilySnapshot, exportFamilyProposal, newFamilyId, type PoseFamilyReview } from "../lib/pose-family-workspace";
import { normalizeAsanaSearch } from "../lib/asana-studio";
import styles from "../styles/YasuragiPoseFamilyWorkspace.module.css";

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const relationLabels: Record<PoseFamilyRelationKind, string> = {
  related_movement: "Rokon mozgás", functional_relative: "Rokon cél, eltérő terhelés",
  functional_alternative: "Mérlegelhető alternatíva", movement_from_base: "Alaphelyzetből indított mozgás", sequence_component: "Mozgássor összetevője",
};
function rowsOf(poses: Pose[]) {
  return poses.map(p => ({ poseId: p.id, nameHu: p.name_hu, status: p.status, contentStatus: p.content_status, validated: p.validated,
    imageReady: p.mannequin_angled?.status === "verified" && Boolean(p.mannequin_angled.asset_ref) }));
}
async function readContext() {
  const [a, b] = await Promise.all([
    fetch("/api/admin/yasuragi/asanas/families", { cache: "no-store", credentials: "same-origin" }),
    fetch("/api/admin/yogi-knowledge/poses", { cache: "no-store", credentials: "same-origin" }),
  ]);
  if (!a.ok || !b.ok) throw new Error("Nem sikerült betölteni a privát családnézetet és az ászanatárat.");
  const review = await a.json() as PoseFamilyReview;
  const list = await b.json() as { poses: Pose[]; revision: string };
  if (!Array.isArray(list.poses) || typeof list.revision !== "string") throw new Error("Érvénytelen ászanatár-válasz.");
  const pilot = assertFamilySnapshot(review, list.revision, rowsOf(list.poses));
  return { pilot, poses: list.poses, revision: list.revision };
}
function Picture({ pose }: { pose?: Pose }) {
  const src = resolveYogiImageUrl(pose?.mannequin_angled?.asset_ref);
  const [failedSrc, setFailedSrc] = useState("");
  return <div className={styles.picture}>{src && failedSrc !== src ? <img key={src} src={src} alt={pose?.name_hu ?? ""} loading="lazy" onError={() => setFailedSrc(src)} /> : <span>Nincs megjeleníthető kép</span>}</div>;
}

/** AK03/2: editing and file export of proposals only. No live write or runtime alternative. */
export default function YasuragiPoseFamilyWorkspace() {
  const [context, setContext] = useState<Awaited<ReturnType<typeof readContext>> | null>(null);
  const [draft, setDraft] = useState<PoseFamilyPilot | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [shownId, setShownId] = useState("");
  const [query, setQuery] = useState("");
  const [memberId, setMemberId] = useState("");
  const [newFirstId, setNewFirstId] = useState("");
  const [newSecondId, setNewSecondId] = useState("");
  const [relationFrom, setRelationFrom] = useState("");
  const [relationTo, setRelationTo] = useState("");
  const [relationKind, setRelationKind] = useState<PoseFamilyRelationKind>("related_movement");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [baseline, setBaseline] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const dirty = Boolean(draft && JSON.stringify(draft) !== baseline);
  const poses = context?.poses ?? [];
  const byId = new Map(poses.map(p => [p.id, p]));
  const name = (id: string) => byId.get(id)?.name_hu ?? `Hiányzó: ${id}`;
  const selected = draft?.families.find(f => f.familyId === selectedId);
  const shown = selected?.members.find(m => m.poseId === shownId) ?? selected?.members.find(m => m.poseId === selected.representativePoseId);
  const assigned = new Set(draft?.families.flatMap(f => f.members.map(m => m.poseId)) ?? []);
  const available = poses.filter(p => !assigned.has(p.id)).sort((a,b) => a.name_hu.localeCompare(b.name_hu, "hu"));
  const sortedPoses = [...poses].sort((a,b) => a.name_hu.localeCompare(b.name_hu,"hu"));
  const matches = (value: string) => normalizeAsanaSearch(value).includes(normalizeAsanaSearch(query));
  let review: PoseFamilyReview | null = null;
  let validationIssue = "";
  if (draft && context) {
    try { review = buildPoseFamilyReview(draft, rowsOf(poses), context.revision); }
    catch (e) { validationIssue = e instanceof Error ? e.message : "Érvénytelen javaslat."; }
  }
  function selectFamily(family: PoseFamily | undefined) {
    setSelectedId(family?.familyId ?? ""); setShownId(family?.representativePoseId ?? ""); setMemberId("");
  }
  function adopt(pilot: PoseFamilyPilot) {
    setDraft(pilot); setBaseline(JSON.stringify(pilot)); selectFamily(pilot.families[0]);
  }
  useEffect(() => {
    let active = true;
    void readContext().then(next => {
      if (!active) return;
      setContext(next); setDraft(next.pilot); setBaseline(JSON.stringify(next.pilot));
      setSelectedId(next.pilot.families[0]?.familyId ?? ""); setShownId(next.pilot.families[0]?.representativePoseId ?? "");
    }).catch(e => { if (active) setError(e instanceof Error ? e.message : "Betöltési hiba."); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    // Next Link navigation does not always trigger beforeunload. Guard ordinary same-tab link clicks.
    const guard = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (link instanceof HTMLAnchorElement && !link.download && (!link.target || link.target === "_self") && !window.confirm("A helyi családjavaslat nincs exportálva. Elhagyod a nézetet?")) {
        event.preventDefault(); event.stopPropagation();
      }
    };
    document.addEventListener("click", guard, true);
    return () => { window.removeEventListener("beforeunload", warn); document.removeEventListener("click", guard, true); };
  }, [dirty]);
  async function refresh() {
    setBusy(true); setError(""); setMessage("");
    try {
      const next = await readContext();
      if (context && JSON.stringify(next.pilot) !== JSON.stringify(context.pilot) && draft && !window.confirm("A repó család-pilotja megváltozott. Megtartod a helyi javaslatot az új alap ellenőrzéséhez?")) return;
      setContext(next);
      if (!draft) adopt(next.pilot);
      setMessage("Katalógus frissítve. A helyi javaslat nem íródott felül.");
    } catch (e) { setError(e instanceof Error ? e.message : "Frissítési hiba."); }
    finally { setBusy(false); }
  }
  function changeFamily(fn: (family: PoseFamily) => PoseFamily) {
    setDraft(old => old && ({ ...old, families: old.families.map(f => f.familyId === selectedId ? fn(f) : f) }));
  }
  const canCreate = available.some(p=>p.id===newFirstId) && available.some(p=>p.id===newSecondId) && newFirstId !== newSecondId;
  function createFamily() {
    if (!draft || !canCreate || busy) return;
    const f: PoseFamily = { familyId: newFamilyId(draft, newFirstId), labelHu: "", rationaleHu: "", representativePoseId: newFirstId,
      members: [newFirstId, newSecondId].map(poseId => ({ poseId, differenceHu: "" })) };
    setDraft({ ...draft, families: [...draft.families, f] }); selectFamily(f);
    setNewFirstId(""); setNewSecondId("");
  }
  function removeFamily() {
    if (!draft || !selected || !window.confirm("Felbontod a családot? Tagjai ismét önálló ászanák lesznek; adatlapjaik és kapcsolataik megmaradnak.")) return;
    const next = draft.families.filter(f => f.familyId !== selectedId); setDraft({ ...draft, families: next }); selectFamily(next[0]);
  }
  async function loadFile(file: File | undefined) {
    if (!file || busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      if (file.size < 1 || file.size > MAX_FILE_BYTES) throw new Error("A családjavaslat legfeljebb 8 MB-os JSON lehet.");
      const next = parsePoseFamilyPilot(JSON.parse(await file.text()));
      if (dirty && !window.confirm("Felülírod a nem exportált helyi családjavaslatot?")) return;
      adopt(next); setMessage("Javaslat beolvasva, nem mentve. A hivatkozásokat az aktuális katalógus alapján ellenőrizd.");
    } catch (e) { setError(e instanceof Error ? e.message : "JSON beolvasási hiba."); }
    finally { if (inputRef.current) inputRef.current.value = ""; setBusy(false); }
  }
  async function download() {
    if (!draft || !context || busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const latest = await readContext();
      if (latest.revision !== context.revision || JSON.stringify(latest.pilot) !== JSON.stringify(context.pilot)) throw new Error("A katalógus vagy a repó-pilot időközben változott. Frissítsd a nézetet, majd ellenőrizd újra a javaslatot.");
      const next = exportFamilyProposal(draft, rowsOf(latest.poses), latest.revision, new Date().toISOString());
      if (!window.confirm("Exportálod a jelenlegi katalógushoz ellenőrzött családjavaslatot? Ez nem szakértői jóváhagyás, nem mentés az alkalmazásba és nem gyakorlási alternatíva.")) return;
      const url = URL.createObjectURL(new Blob([JSON.stringify(next, null, 2) + "\n"], { type: "application/json" }));
      const a = document.createElement("a"); a.href = url; a.download = "yasuragi-pose-families.proposal.json"; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      setDraft(next); setBaseline(JSON.stringify(next)); setMessage("A javaslat exportálva. Nem történt szerveroldali mentés.");
    } catch(e) { setError(e instanceof Error ? e.message : "Exportálási hiba."); }
    finally { setBusy(false); }
  }
  return <section className={styles.workspace} aria-label="Pózcsaládok szerkesztői nézete">
    <header className={styles.panel}>
      <h2>Pózcsaládok és variációk</h2>
      <p>Katalógusjavaslat · A családtagok önálló ászanák. A reprezentáns a megjelenítést szolgálja, nem a gyakorlás alapértelmezett póza.</p>
      <div className={styles.actions}>
        <button type="button" onClick={() => void refresh()} disabled={busy}>Katalógus frissítése</button>
        <button type="button" onClick={() => inputRef.current?.click()} disabled={busy || !context}>Javaslat beolvasása</button>
        <input ref={inputRef} type="file" accept=".json,application/json" hidden onChange={e => void loadFile(e.target.files?.[0])} />
        <button type="button" className={styles.primary} onClick={() => void download()} disabled={busy || !review?.referencesValid}>Javaslat JSON exportja</button>
        <button type="button" disabled={busy || !context} onClick={() => { if (context && (!dirty || window.confirm("Elveted a helyi módosításokat?"))) adopt(context.pilot); }}>Repó-pilot visszaállítása</button>
      </div>
      <p role="status">{busy ? "Ellenőrzés…" : dirty ? "Nem exportált helyi módosítások" : "Helyi javaslat, nincs élő mentés"} {draft && `· ${draft.families.length} család · ${assigned.size} tag · ${available.length} önálló ászana`}</p>
      {error && <p role="alert" className={styles.notice}>{error}</p>}{message && <p role="status">{message}</p>}
      {validationIssue && <p role="alert" className={styles.notice}>A szerződés ellenőrzése: {validationIssue}</p>}
      {review && !review.sourceRevisionMatches && <p className={styles.notice}>A javaslat korábbi ászanarevízióhoz készült. Az export előtt ellenőrizd az aktuális tagokat; ez nem automatikus szakmai jóváhagyás.</p>}
      {review?.diagnostics.filter(d => d.severity === "error").map((d,i) => <p role="alert" className={styles.notice} key={`${d.code}-${i}`}>{d.code === "missing_family_member" ? "Hiányzó családtag" : "Hiányzó kapcsolatvégpont"}: {d.poseId}</p>)}
    </header>
    {draft && context && <div className={styles.layout}>
      <aside className={styles.panel}>
        <label>Keresés<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Család vagy ászana neve" /></label>
        <h3>Családok</h3>
        <div className={styles.list}>{draft.families.filter(f=>matches([f.labelHu,...f.members.map(m=>name(m.poseId))].join(" "))).map(f=><button type="button" key={f.familyId} aria-pressed={f.familyId===selectedId} onClick={()=>selectFamily(f)} disabled={busy}>{f.labelHu || "Új család"}<small>{f.members.length} tag · {name(f.representativePoseId)}</small></button>)}</div>
        <details><summary>Új család létrehozása</summary><fieldset disabled={busy} className={styles.editor}><legend>Két önálló tag kiválasztása</legend>
          <label>Reprezentáns<select value={newFirstId} onChange={e=>setNewFirstId(e.target.value)}><option value="">Válassz…</option>{available.filter(p=>p.id!==newSecondId).map(p=><option key={p.id} value={p.id}>{p.name_hu}</option>)}</select></label>
          <label>Második tag<select value={newSecondId} onChange={e=>setNewSecondId(e.target.value)}><option value="">Válassz…</option>{available.filter(p=>p.id!==newFirstId).map(p=><option key={p.id} value={p.id}>{p.name_hu}</option>)}</select></label>
          <button type="button" disabled={!canCreate} onClick={createFamily}>Új család (helyi vázlat)</button>
        </fieldset></details>
        <details><summary>Önálló ászanák ({available.length})</summary><div className={styles.standalone}>{available.filter(p=>matches(p.name_hu+" "+p.name_en)).map(p=><a key={p.id} href={`/admin/yasuragi/asanas?pose=${encodeURIComponent(p.id)}`}>{p.name_hu}</a>)}</div></details>
      </aside>
      <main className={styles.panel}>
        {selected ? <>
          <h3>{selected.labelHu || "Új család"}</h3>
          <p>Reprezentáns: {name(selected.representativePoseId)} · <code>{selected.familyId}</code></p>
          {shown && <div className={styles.hero}><Picture pose={byId.get(shown.poseId)} /><div><h3>{name(shown.poseId)}</h3><p>{shown.poseId === selected.representativePoseId ? "Reprezentatív ászana" : "Családtag"}</p><p>{shown.differenceHu}</p><p>{byId.get(shown.poseId)?.summary}</p>{byId.has(shown.poseId) && <a href={`/admin/yasuragi/asanas?pose=${encodeURIComponent(shown.poseId)}`}>Saját ászanaadatlap megnyitása</a>}</div></div>}
          <div className={styles.members}>{selected.members.map(m=><button type="button" key={m.poseId} aria-pressed={m.poseId===shown?.poseId} disabled={busy} onClick={()=>setShownId(m.poseId)}><Picture pose={byId.get(m.poseId)}/><strong>{name(m.poseId)}</strong><small>{m.poseId===selected.representativePoseId ? "Reprezentáns" : "Variáció"}{byId.get(m.poseId)?.validated ? "" : " · Nem validált"}</small>{byId.get(m.poseId)?.status !== "active" && <small>Nem aktív / hiányzik</small>}{byId.get(m.poseId)?.content_status !== "published" && <small>Nem publikált</small>}{(!byId.get(m.poseId)?.mannequin_angled?.asset_ref || byId.get(m.poseId)?.mannequin_angled?.status !== "verified") && <small>Képmetaadat nem kész</small>}</button>)}</div>
          <fieldset disabled={busy} className={styles.editor}><legend>Család szerkesztése</legend>
            <label>Család neve<input maxLength={160} value={selected.labelHu} onChange={e=>changeFamily(f=>({...f,labelHu:e.target.value}))}/></label>
            <label>Közös alap és határok<textarea maxLength={2000} rows={3} value={selected.rationaleHu} onChange={e=>changeFamily(f=>({...f,rationaleHu:e.target.value}))}/></label>
            <label>Reprezentatív ászana<select value={selected.representativePoseId} onChange={e=>{ const id=e.target.value; changeFamily(f=>({...f,representativePoseId:id})); setShownId(id); }}>
              {selected.members.map(m=><option key={m.poseId} value={m.poseId}>{name(m.poseId)}</option>)}</select></label>
            {selected.members.map(m=><div className={styles.memberEdit} key={m.poseId}><label>{name(m.poseId)} – miben különbözik?<textarea rows={2} maxLength={1000} value={m.differenceHu} onChange={e=>changeFamily(f=>({...f,members:f.members.map(x=>x.poseId===m.poseId?{...x,differenceHu:e.target.value}:x)}))}/></label><button type="button" disabled={selected.members.length<=2 || m.poseId===selected.representativePoseId} onClick={()=>{ changeFamily(f=>({...f,members:f.members.filter(x=>x.poseId!==m.poseId)})); if(shownId===m.poseId)setShownId(selected.representativePoseId); }}>Tag kivétele</button></div>)}
            <div className={styles.actions}><label>Önálló ászana hozzáadása<select value={memberId} onChange={e=>setMemberId(e.target.value)}><option value="">Válassz…</option>{available.map(p=><option key={p.id} value={p.id}>{p.name_hu}</option>)}</select></label><button type="button" disabled={!available.some(p=>p.id===memberId)||selected.members.length>=32} onClick={()=>{changeFamily(f=>({...f,members:[...f.members,{poseId:memberId,differenceHu:""}]}));setMemberId("");}}>Hozzáadás</button></div>
            <p>Két tag alatt a család felbontandó; a reprezentánst kivétel előtt váltsd át. A tagokhoz egyedi különbségleírás szükséges. Reprezentánsváltás után ellenőrizd a korábbi különbségleírásokat is.</p>
            <button type="button" onClick={removeFamily}>Család felbontása</button>
          </fieldset>
        </> : <p>Válassz vagy hozz létre egy családot.</p>}
      </main>
      <section className={`${styles.panel} ${styles.relations}`}><details><summary>Funkcionális kapcsolatok ({draft.relations.length}) – nem variációk</summary><p>Ezek irányított szerkesztői javaslatok. Nem tesznek egy pózt automatikusan választhatóvá a gyakorlásban.</p>
        <fieldset disabled={busy} className={styles.editor}><legend>Kapcsolatok</legend>
          {draft.relations.map((r,i)=><div className={styles.memberEdit} key={`${r.fromPoseId}-${r.toPoseId}-${r.kind}-${i}`}><strong>{name(r.fromPoseId)} → {name(r.toPoseId)}</strong><small>{relationLabels[r.kind]}</small><label>Indoklás<textarea rows={2} maxLength={2000} value={r.rationaleHu} onChange={e=>setDraft(old=>old&&({...old,relations:old.relations.map((x,j)=>j===i?{...x,rationaleHu:e.target.value}:x)}))}/></label><button type="button" onClick={()=>{if(window.confirm("Törlöd ezt a kapcsolatot a helyi javaslatból?"))setDraft(old=>old&&({...old,relations:old.relations.filter((_,j)=>j!==i)}));}}>Kapcsolat törlése</button></div>)}
          <label>Kiinduló ászana<select value={relationFrom} onChange={e=>setRelationFrom(e.target.value)}><option value="">Válassz…</option>{sortedPoses.map(p=><option key={p.id} value={p.id}>{p.name_hu}</option>)}</select></label>
          <label>Célászana<select value={relationTo} onChange={e=>setRelationTo(e.target.value)}><option value="">Válassz…</option>{sortedPoses.map(p=><option key={p.id} value={p.id}>{p.name_hu}</option>)}</select></label>
          <label>Kapcsolattípus<select value={relationKind} onChange={e=>setRelationKind(e.target.value as PoseFamilyRelationKind)}>{POSE_FAMILY_RELATION_KINDS.map(k=><option key={k} value={k}>{relationLabels[k]}</option>)}</select></label>
          <button type="button" disabled={!byId.has(relationFrom)||!byId.has(relationTo)||relationFrom===relationTo||draft.relations.some(r=>r.fromPoseId===relationFrom&&r.toPoseId===relationTo&&r.kind===relationKind)} onClick={()=>setDraft(old=>old&&({...old,relations:[...old.relations,{fromPoseId:relationFrom,toPoseId:relationTo,kind:relationKind,rationaleHu:""}]}))}>Kapcsolat hozzáadása</button>
        </fieldset></details></section>
    </div>}
  </section>;
}
