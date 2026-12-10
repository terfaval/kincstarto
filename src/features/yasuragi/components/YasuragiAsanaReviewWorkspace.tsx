"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { imageUrl, readImage, snapshot } from "../lib/asana-review-export";
import { detectReviewImage, inspectAlpha, sha256 } from "../lib/asana-review-zip";
import { normalizeAsanaSearch } from "../lib/asana-studio";
import { ACTIONS, DIMENSIONS, ROLES, VERDICTS, blankReview, parseReviewDraft, reviewRows, reviewState, validateReview, type Review, type ReviewRow } from "../lib/asana-review-workspace";
import { mergeReviewResult, parseReviewResult, verifyResultSource, type ReviewResult } from "../lib/asana-review-result";
import { makeReviewDraft, parseHistoricalDraft, readReviewRegistry, reconcileReviews, writeReviewRegistry, type ReviewRegistry, type StaleReview } from "../lib/asana-review-persistence";
import YasuragiAsanaScaleEditor from "./YasuragiAsanaScaleEditor";
import YasuragiAsanaReviewApply, { type ReviewApplyHandle } from "./YasuragiAsanaReviewApply";
import { MAX_IMPORT_BYTES, routeReviewImport, type ImportKind } from "../lib/asana-review-import";
import styles from "../styles/YasuragiAsanaReviewWorkspace.module.css";
import { asanaWorkspaceHref } from "../lib/practice-workspace-context";
import { assertReviewTarget } from "../lib/asana-review-scope";

const dimensionLabels = {identity:"Karakterazonosság",style:"Sumi-e stílus",anatomy:"Anatómia",scale:"Lépték",technical:"Technika"};
const verdictLabels = {pending:"Függőben",pass:"Megfelelő",warning:"Ellenőrizendő",fail:"Hibás"};
const actionLabels = {pending:"Még nincs döntés",keep:"Megtartás",rescale:"Méretkorrekció",reposition:"Pozíciókorrekció",clean_alpha:"Alfa javítása",refine_anatomy:"Anatómia javítása",refine_identity:"Karakter javítása",refine_style:"Stílus javítása",regenerate:"Újragenerálás",create_missing:"Hiányzó kép elkészítése",manual_review:"További ellenőrzés"};
const roleLabels = {undecided:"Nincs besorolva",illustration:"Yasuragi-illusztráció",anatomy_reference:"Anatómiai referencia"};
const stateLabels = {pending:"Függőben",needs_fix:"Javítandó",reference:"Referencia",candidate:"Megtartható jelölt",reviewed:"Megkezdett QA"};
type Loaded = { key:string; url:string; hash:string; technical:ReturnType<typeof inspectAlpha> | null; format:string };

export default function YasuragiAsanaReviewWorkspace({targetPoseId = "", returnDraft = null, localMode = false}: {targetPoseId?: string; returnDraft?: string | null; localMode?: boolean}) {
  const [source,setSource] = useState<Awaited<ReturnType<typeof snapshot>> | null>(null);
  const [reviews,setReviews] = useState<Record<string,Review>>({});
  const [registry,setRegistry]=useState<ReviewRegistry|null>(null);
  const [inactive,setInactive]=useState<StaleReview[]>([]);
  const [historical,setHistorical]=useState<ReturnType<typeof makeReviewDraft>|null>(null);
  const [query,setQuery] = useState(""); const [filter,setFilter] = useState("all"); const [category,setCategory] = useState("all");
  const [scaleOpen,setScaleOpen] = useState(false);
  const [resultPreview,setResultPreview]=useState<ReviewResult|null>(null);
  const [replaceExisting,setReplaceExisting]=useState(false);
  const resultTask=useRef<AbortController|null>(null);
  const applyRef=useRef<ReviewApplyHandle>(null);
  useEffect(()=>()=>resultTask.current?.abort(),[]);
  const [selectedKey,setSelectedKey] = useState(""); const [loaded,setLoaded] = useState<Loaded|null>(null);
  const [loading,setLoading] = useState(true); const [imageError,setImageError] = useState(""); const [error,setError] = useState(""); const [notice,setNotice] = useState("");
  const [reference,setReference] = useState<File|null>(null); const [referenceUrl,setReferenceUrl] = useState(""); const [dark,setDark] = useState(false);
  const detailRef = useRef<HTMLElement>(null);
  const [busy,setBusy] = useState(false); const busyRef = useRef(false); const [dirty,setDirty] = useState(false);
  const rows = useMemo(()=>reviewRows(source?.poses ?? []),[source]);
  const selected = rows.find(row=>row.key===selectedKey);
  const verified = selected && loaded?.key === selected.key ? loaded : null;
  const saved = selected ? reviews[selected.key] : undefined;
  const stale = Boolean(saved && selected?.assetRef && verified && saved.checksum !== verified.hash);
  const current = selected ? saved ?? blankReview(selected,verified?.hash ?? null) : null;
  const editable = Boolean(selected && (!selected.assetRef || verified) && !stale && !busy);
  const shown = rows.filter(row=> (!targetPoseId || row.poseId === targetPoseId) && (category === "all" || row.category === category) && (filter === "all" || (filter === "missing" ? !row.assetRef : reviewState(reviews[row.key]) === filter)) && normalizeAsanaSearch([row.nameHu,row.nameEn,row.slug].join(" ")).includes(normalizeAsanaSearch(query)));
  async function hashRow(row:ReviewRow,signal:AbortSignal){
    const url=row.assetRef&&imageUrl(row.assetRef);if(!url)throw new Error("Nem támogatott képhivatkozás.");
    return sha256(await readImage(url,signal));
  }
  async function assertSnapshot(original:Awaited<ReturnType<typeof snapshot>>,signal:AbortSignal){
    const latest=await snapshot(signal);if(latest.revision!==original.revision||JSON.stringify(latest.poses)!==JSON.stringify(original.poses))throw new Error("A katalógus megváltozott. Mentsd le a jegyzeteket és töltsd újra a nézetet.");
  }
  useEffect(()=>{
    const task = new AbortController();
    void (async()=>{
      const result=await snapshot(task.signal);
      try {
        const stored=await readReviewRegistry(task.signal);
        if(stored.draft){
          const checked=await reconcileReviews(stored.draft,reviewRows(result.poses),row=>hashRow(row,task.signal),task.signal);
          await assertSnapshot(result,task.signal);
          if(task.signal.aborted)return;
          setHistorical(stored.draft);setInactive(checked.stale);setReviews(Object.fromEntries(checked.active.map(r=>[r.key,r])));
          setNotice(`Mentett QA betöltve: ${checked.active.length} egyező, ${checked.stale.length} inaktív döntés.`);
        }
        if(!task.signal.aborted)setRegistry(stored);
      } catch(e){if(!task.signal.aborted)setError(String(e));}
      if(!task.signal.aborted){setSource(result);setSelectedKey(reviewRows(result.poses).find(row=>!targetPoseId||row.poseId===targetPoseId)?.key??"");}
    })().catch(e=>{if(!task.signal.aborted)setError(String(e));}).finally(()=>{if(!task.signal.aborted)setLoading(false);});
    return ()=>task.abort();
  },[targetPoseId]);
  useEffect(()=>{
    setLoaded(null); setImageError(""); setScaleOpen(false); if(!selected?.assetRef)return;
    const row = selected; const task = new AbortController(); let objectUrl = "";
    void (async()=>{
      const url = imageUrl(row.assetRef!); if(!url)throw new Error("Nem támogatott képhivatkozás.");
      const bytes = await readImage(url,task.signal), format = detectReviewImage(bytes); if(!format)throw new Error("Nem támogatott képformátum.");
      const hash = await sha256(bytes); const blob = new Blob([bytes],{type:format === "jpg" ? "image/jpeg" : `image/${format}`});
      let technical: Loaded["technical"] = null;
      const bitmap = await createImageBitmap(blob);
      try { if(bitmap.width <=4096 && bitmap.height <=4096){const canvas=document.createElement("canvas");canvas.width=bitmap.width;canvas.height=bitmap.height;const ctx=canvas.getContext("2d",{willReadFrequently:true});if(ctx){ctx.drawImage(bitmap,0,0);technical=inspectAlpha(ctx.getImageData(0,0,bitmap.width,bitmap.height).data,bitmap.width,bitmap.height);}canvas.width=0;canvas.height=0;} } finally {bitmap.close();}
      if(task.signal.aborted)return; objectUrl=URL.createObjectURL(blob); setLoaded({key:row.key,url:objectUrl,hash,technical,format});
    })().catch(e=>{if(!task.signal.aborted)setImageError(e instanceof Error?e.message:String(e));});
    return ()=>{task.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[selected]);
  useEffect(()=>{if(!reference){setReferenceUrl("");return;}const url=URL.createObjectURL(reference);setReferenceUrl(url);return ()=>URL.revokeObjectURL(url);},[reference]);
  useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};const guard=(event:MouseEvent)=>{const a=event.target instanceof Element?event.target.closest("a[href]"):null;if(a instanceof HTMLAnchorElement && !a.target && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && !window.confirm("A review-tervezet még nincs elmentve a privát tárolóba. Elhagyod a munkafelületet?")){event.preventDefault();event.stopPropagation();}};window.addEventListener("beforeunload",warn);document.addEventListener("click",guard,true);return ()=>{window.removeEventListener("beforeunload",warn);document.removeEventListener("click",guard,true);};},[dirty]);
  function update(next: Review) { if(!editable || !selected || busyRef.current)return; try { if(next.role!=="illustration"||!["rescale","reposition"].includes(next.action)||(next.action==="reposition"&&next.proposedTransform?.scalePercent!==100)){next={...next};delete next.proposedTransform;} const checked=validateReview(next,selected);applyRef.current?.discard();setReviews(old=>({...old,[checked.key]:checked}));setDirty(true);setError(""); } catch(e){setError(String(e));} }
  function reset(row:ReviewRow){ if(busy||busyRef.current||!window.confirm("Törlöd ennek a képslotnak a review-tervezetét?"))return;applyRef.current?.discard();setReviews(old=>{const next={...old};delete next[row.key];return next;});setDirty(true); }
  function saveFile(draft:unknown, filename:string){const url=URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)+"\n"],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download=filename;a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function backup(){if(!source||busy)return;saveFile({schema:"yasuragi.asana-review.workspace-draft.v1",proposalOnly:true,catalogueRevision:source.revision,reviews:Object.values(reviews)},"yasuragi-asana-qa-unverified-backup.json");setNotice("Ellenőrizetlen jegyzetmentés indítva. Eltérő revízió esetén csak kézi áttekintésre használható.");}
  async function download(){
    if(!source || busyRef.current)return;busyRef.current=true;setBusy(true);setError("");setNotice("");
    try {const latest=await snapshot(new AbortController().signal);if(latest.revision!==source.revision||JSON.stringify(latest.poses)!==JSON.stringify(source.poses))throw new Error("A katalógus megváltozott. Használd az ellenőrizetlen jegyzetmentést, majd nyiss új munkamenetet.");
      const draft=parseReviewDraft({schema:"yasuragi.asana-review.workspace-draft.v1",proposalOnly:true,catalogueRevision:source.revision,reviews:Object.values(reviews)},source.revision,rows);
      // Re-read reviewed bytes; a stable reference alone does not guarantee a stable image.
      for(const entry of draft.reviews){if(!entry.assetRef)continue;const url=imageUrl(entry.assetRef);if(!url)throw new Error("Nem támogatott képhivatkozás.");if(await sha256(await readImage(url,new AbortController().signal))!==entry.checksum)throw new Error(`Megváltozott kép: ${entry.poseId} / ${entry.slot}.`);}
      const end=await snapshot(new AbortController().signal);if(end.revision!==source.revision||JSON.stringify(end.poses)!==JSON.stringify(source.poses))throw new Error("A katalógus mentés közben megváltozott.");
      saveFile(draft,"yasuragi-asana-qa-draft.json");setNotice("Review-tervezet letöltése elindítva. Nincs katalógusmódosítás.");
    } catch(e){setError(String(e));}finally{busyRef.current=false;setBusy(false);}
  }
  async function persist(){
    if(!source||!registry||busyRef.current||inactive.some(r=>r.reason==="unavailable"))return;
    if(registry.draft&&registry.draft.catalogueRevision!==source.revision&&!window.confirm("A katalógusrevízió változott. Ellenőrizted a módosult pózleírásokat és az anatómiai QA érvényességét?"))return;
    if(inactive.length&&!window.confirm("A régi, inaktív döntések nem kerülnek az új mentésbe. A történeti JSON külön letölthető. Folytatod?"))return;
    applyRef.current?.discard();busyRef.current=true;setBusy(true);setError("");setNotice("");const task=new AbortController();resultTask.current=task;
    try{
      const draft=parseReviewDraft(makeReviewDraft(source.revision,Object.values(reviews)),source.revision,rows);
      await assertSnapshot(source,task.signal);
      const checked=await reconcileReviews(draft,rows,row=>hashRow(row,task.signal),task.signal);
      if(checked.stale.length)throw new Error("A mentendő döntések között megváltozott vagy elérhetetlen kép van. Mentsd le a jegyzeteket és töltsd újra.");
      await assertSnapshot(source,task.signal);
      const stored=await writeReviewRegistry(registry.version,draft,task.signal);
      if(task.signal.aborted)return;
      setRegistry(stored);setHistorical(stored.draft);setInactive([]);setDirty(false);setNotice(`QA mentve: ${draft.reviews.length} döntés. Nincs képcsere vagy publikálás.`);
    }catch(e){if(!task.signal.aborted)setError(String(e));}finally{busyRef.current=false;if(!task.signal.aborted)setBusy(false);resultTask.current=null;}
  }
  async function restore(raw:unknown){
    if(!source||busyRef.current)return;if(Object.keys(reviews).length&&!window.confirm("A betöltött egyező döntések felülírhatják az érintett helyi képslotokat. Folytatod?"))return;
    busyRef.current=true;setBusy(true);setError("");setNotice("");const task=new AbortController();resultTask.current=task;
    try {
      const draft=parseHistoricalDraft(raw);await assertSnapshot(source,task.signal);
      const checked=await reconcileReviews(draft,rows,row=>hashRow(row,task.signal),task.signal);await assertSnapshot(source,task.signal);
      if(task.signal.aborted)return;
      if(checked.stale.some(r=>r.reason==="unavailable"))throw new Error("A régi tervezet néhány képe nem ellenőrizhető. A fájl változatlan; próbáld később.");
      setReviews(old=>({...old,...Object.fromEntries(checked.active.map(r=>[r.key,r]))}));setDirty(old=>old||checked.active.length>0);
      setResultPreview(null);setNotice(`Tervezet beemelve: ${checked.active.length} egyező döntés, ${checked.stale.length} eltérő (nem importált) döntés. Az eredeti JSON megmarad. Mentsd a QA-t.`);
    }catch(e){if(!task.signal.aborted)setError(String(e));}finally{busyRef.current=false;if(!task.signal.aborted)setBusy(false);resultTask.current=null;}
  }
  async function checkResult(result:ReviewResult,signal:AbortSignal){
    if(!source)throw new Error("Nincs aktuális katalógus.");
    await verifyResultSource(result,source,()=>snapshot(signal),async ref=>{const url=imageUrl(ref);if(!url)throw new Error("Nem támogatott képhivatkozás.");return sha256(await readImage(url,signal));},signal);
  }
  async function previewResult(raw:unknown){
    if(!source||busyRef.current)return;busyRef.current=true;setBusy(true);setError("");setNotice("");setResultPreview(null);setReplaceExisting(false);const task=new AbortController();resultTask.current=task;
    try{const result=parseReviewResult(raw,source.revision,rows);await checkResult(result,task.signal);if(!task.signal.aborted){setResultPreview(result);setNotice("Result ellenőrizve. Nézd át a javaslatokat, majd dönts a tervezetbe emelésről.");}}
    catch(e){if(!task.signal.aborted)setError(String(e));}finally{busyRef.current=false;if(!task.signal.aborted)setBusy(false);resultTask.current=null;}
  }
  async function acceptResult(){
    if(!source||!resultPreview||busyRef.current)return;
    const result=resultPreview,replace=replaceExisting;
    if(!window.confirm("A javaslatokat beemeled a helyi QA-tervezetbe? Nem történik képcsere vagy publikálás."))return;
    busyRef.current=true;setBusy(true);setError("");setNotice("");const task=new AbortController();resultTask.current=task;
    try{await checkResult(result,task.signal);const merged=mergeReviewResult(reviews,result,replace);if(task.signal.aborted)return;setReviews(merged.reviews);setDirty(old=>old||merged.added+merged.replaced>0);setScaleOpen(false);setResultPreview(null);setReplaceExisting(false);setNotice(`QA-tervezet: ${merged.added} új, ${merged.replaced} cserélt, ${merged.skipped} kihagyott döntés. Mentsd a QA-t; nincs katalógusmódosítás.`);}
    catch(e){if(!task.signal.aborted){setResultPreview(null);setError(String(e));}}finally{busyRef.current=false;if(!task.signal.aborted)setBusy(false);resultTask.current=null;}
  }
  const needsRevisionReview=Boolean(registry?.draft&&source&&registry.draft.catalogueRevision!==source.revision);
  const applyBlocked=dirty||!registry?.draft||needsRevisionReview||inactive.some(r=>r.reason==="unavailable");
  async function importJson(file:File){
    if(!source||busyRef.current)return;
    busyRef.current=true;setBusy(true);setError("");setNotice("");
    // Only one pending proposal at a time; even a bad replacement cannot leave an old action armed.
    setResultPreview(null);setReplaceExisting(false);applyRef.current?.discard();
    let raw:unknown,kind:ImportKind;
    try{
      if(file.size<1||file.size>MAX_IMPORT_BYTES)throw new Error("Érvénytelen JSON-fájlméret (max. 5 MiB).");
      raw=JSON.parse(await file.text());kind=routeReviewImport(raw,file.size);
      assertReviewTarget(targetPoseId,raw,kind);
      if(kind==="apply"&&(applyBlocked||!applyRef.current))throw new Error("Méretkorrekcióhoz vagy publikáláshoz először mentsd az aktuális QA-t, majd szükség esetén exportálj friss Startup ZIP-et.");
    }catch(e){setError(String(e));return;}
    finally{busyRef.current=false;setBusy(false);}
    // No await between releasing the read lock and the existing handler acquiring it.
    if(kind==="review")await previewResult(raw);
    else if(kind==="draft")await restore(raw);
    else await applyRef.current?.load(raw);
  }
  const previewMerge=resultPreview?mergeReviewResult(reviews,resultPreview,replaceExisting):null;
  return <section className={styles.root} aria-label="Katalógus QA">
    <header><h2>2. Result import és jóváhagyás</h2>{targetPoseId && <p>Célrekord: {targetPoseId}. Csak ennek az ászanának a Resultja tölthető be. A többi érvényes QA-döntés megmarad; az elavult döntések kezelésére a natív mentési szabályok vonatkoznak.</p>}<p>Töltsd be a GPT által elkészített JSON-t. Az alkalmazás felismeri a típusát, ellenőrzi és előnézetet ad. A képcsere továbbra is egyenként, az ászana adatlapján történik.</p></header>
    {loading&&<p role="status">Katalógus és mentett QA ellenőrzése…</p>}{error&&<p role="alert" className={styles.alert}>{error}</p>}{notice&&<p role="status">{notice}</p>}
    {source&&<><div className={styles.stats}>{[["Ászana",source.poses.length],["Képslot",rows.length],["Hiányzó",rows.filter(r=>!r.assetRef).length],["Megtartható jelölt",rows.filter(r=>reviewState(reviews[r.key])==="candidate").length],["Javítandó",rows.filter(r=>reviewState(reviews[r.key])==="needs_fix").length],["Referencia",rows.filter(r=>reviewState(reviews[r.key])==="reference").length]].map(([label,count])=><div key={label}><strong>{count}</strong><span>{label}</span></div>)}</div>
    <div className={styles.toolbar}><label className={styles.importLabel}>Result JSON importálása<input type="file" accept="application/json,.json" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void importJson(file);}}/></label><button type="button" disabled={busy||!registry||(!dirty&&!inactive.length&&!needsRevisionReview)||inactive.some(r=>r.reason==="unavailable")} onClick={()=>void persist()}>QA mentése</button><span role="status">{busy?"Ellenőrzés folyamatban…":dirty?"Nem mentett QA":registry?.savedAt?`Mentett QA: ${registry.savedAt}`:registry?"Még nincs tartós QA-mentés":"Tartós mentés nem elérhető"}</span></div>
    {needsRevisionReview&&<p role="status">A mentett QA korábbi katalógusrevízióhoz tartozik. Az új alkalmazási művelethez ellenőrizd a változásokat, majd mentsd a QA-t.</p>}
    {inactive.length>0&&<details><summary>{inactive.length} inaktív korábbi döntés (nem örökölt QA)</summary><p>A megváltozott képek új ellenőrzésre várnak. Elérhetetlen kép esetén a mentés blokkolt; frissítsd a nézetet. A következő mentés előtt az eredeti audit letölthető.</p>{inactive.map(({review,reason})=><p key={review.key}>{rows.find(r=>r.key===review.key)?.nameHu??review.poseId} · {review.slot} · {{slot_removed:"Képslot megszűnt",reference_changed:"Képhivatkozás változott",checksum_changed:"Kép bájtjai változtak",unavailable:"Kép nem ellenőrizhető"}[reason]}</p>)}{historical&&<button type="button" onClick={()=>saveFile(historical,"yasuragi-asana-qa-historical.json")}>Korábbi audit letöltése</button>}</details>}
    {applyBlocked&&<p>Méretezés és publikálás előtt az aktuális QA mentése szükséges. A régi QA-tervezet is betölthető ugyanitt.</p>}
    {resultPreview&&previewMerge&&<section className={styles.resultPanel} aria-label="Külső audit Result">
      <h3>Külső audit Result</h3><p>A Startup ZIP-ből készült, javaslatokat tartalmazó Result JSON. Az import a helyi QA-tervezetet módosítja; a QA mentése külön lépés. A megadott exportazonosító forrásjelölés, nem szerveroldali hitelesítés.</p>
      <><p>Forrásexport: {resultPreview.sourceExportId} · {resultPreview.reviews.length} javaslat · {previewMerge.added} új / {previewMerge.replaced} cserélendő / {previewMerge.skipped} kihagyandó.</p>
        <label><input type="checkbox" checked={replaceExisting} disabled={busy} onChange={e=>setReplaceExisting(e.target.checked)}/> A már létező helyi döntések felülírása az érintett képslotoknál</label>
        <div className={styles.resultList}>{resultPreview.reviews.map(entry=><article key={entry.key}><strong>{rows.find(row=>row.key===entry.key)?.nameHu??entry.poseId} · {entry.slot==="mannequin_front"?"Elölnézet":"Elsődleges"}</strong><p>{actionLabels[entry.action]} · {roleLabels[entry.role]} · {Object.hasOwn(reviews,entry.key)?(replaceExisting?"Meglévő döntés cseréje":"Meglévő döntés megőrzése"):"Új döntés"}</p><small>{DIMENSIONS.map(k=>`${dimensionLabels[k]}: ${verdictLabels[entry.qa[k]]}`).join(" · ")}</small>{entry.proposedTransform&&<p>Javasolt lépték: {entry.proposedTransform.scalePercent}% · X: {entry.proposedTransform.offsetX} px · Y: {entry.proposedTransform.offsetY} px</p>}<p>{entry.notes}</p></article>)}</div>
        <div className={styles.toolbar}><button type="button" disabled={busy||previewMerge.added+previewMerge.replaced===0} onClick={()=>void acceptResult()}>Javaslatok beemelése a tervezetbe</button><button type="button" disabled={busy} onClick={()=>{setResultPreview(null);setReplaceExisting(false);}}>Elvetés</button></div></>
    </section>}
    <YasuragiAsanaReviewApply disabled={busy||dirty||applyBlocked} localMode={localMode} ref={applyRef} acquire={()=>{if(busyRef.current||applyBlocked)return false;busyRef.current=true;setBusy(true);return true;}} release={()=>{busyRef.current=false;setBusy(false);}} dark={dark}/>
    <details className={styles.advanced}><summary>Haladó eszközök · képes katalógus és kézi QA</summary>
    <div className={styles.toolbar}><button disabled={busy} onClick={()=>void download()}>QA-tervezet letöltése</button><button disabled={busy||!Object.keys(reviews).length} onClick={backup}>Jegyzetmentés (ellenőrizetlen)</button></div>
    <div className={styles.toolbar}><label>Keresés<input value={query} onChange={e=>setQuery(e.target.value)}/></label><label>QA szűrő<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Mind</option><option value="missing">Hiányzó kép</option>{Object.entries(stateLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label><label>Kategória<select value={category} onChange={e=>setCategory(e.target.value)}><option value="all">Mind</option>{Array.from(new Set(rows.map(r=>r.category))).sort().map(v=><option key={v}>{v}</option>)}</select></label><label><input type="checkbox" checked={dark} onChange={e=>setDark(e.target.checked)}/> Sötét képháttér</label></div>
    <div className={styles.layout}><div><p>{shown.length} képslot</p>{targetPoseId && !rows.some(row=>row.poseId===targetPoseId) && <p role="alert">A kért ászana nem található. Nem választottunk helyette másik rekordot.</p>}<div className={styles.gallery}>{shown.map(row=><button type="button" className={styles.tile} key={row.key} aria-pressed={selectedKey===row.key} onClick={()=>{setSelectedKey(row.key);if(window.matchMedia("(max-width: 850px)").matches)detailRef.current?.scrollIntoView({block:"start"});}}><div className={`${styles.paper} ${dark?styles.dark:""}`}>{row.assetRef&&imageUrl(row.assetRef)?<><img src={imageUrl(row.assetRef)} alt="" loading="lazy" onError={e=>{e.currentTarget.hidden=true;}}/><span className={styles.imageFallback}>Nem elérhető kép</span></>:<span>Nincs megjeleníthető kép</span>}</div><strong>{row.nameHu}</strong><small>{row.slot==="mannequin_front"?"Elölnézet":"Elsődleges"} · {row.contentStatus}</small><small>{row.assetRef?stateLabels[reviewState(reviews[row.key])]:`Hiányzó kép · ${stateLabels[reviewState(reviews[row.key])]}`}</small></button>)}</div></div>
    {selected&&current&&<aside ref={detailRef} className={styles.detail}><h3>{selected.nameHu}</h3><p>{selected.nameEn} · {selected.slug} · {selected.slot==="mannequin_front"?"Elölnézet":"Elsődleges"}</p><p>Adatlap: {selected.contentStatus} · Kép: {selected.imageStatus}</p><div className={styles.compare}><div><small>Aktuális kép</small><div className={`${styles.paper} ${dark?styles.dark:""}`}>{verified?<img src={verified.url} alt={selected.nameHu}/>:<span>{selected.assetRef?imageError||"Kép ellenőrzése…":"Nincs kép"}</span>}</div></div><div><small>Összehasonlító referencia</small><div className={`${styles.paper} ${dark?styles.dark:""}`}>{referenceUrl?<img src={referenceUrl} alt="Helyi koncepcióreferencia"/>:<span>Nincs referencia csatolva</span>}</div></div></div><label>Helyi referencia (nem mesterjóváhagyás)<input type="file" accept="image/png,image/webp,image/jpeg" onChange={e=>{const file=e.target.files?.[0];if(file&&file.size<=8*1024*1024&&["image/png","image/webp","image/jpeg"].includes(file.type))setReference(file);else{setReference(null);if(file)setError("A referencia PNG, WebP vagy JPEG, legfeljebb 8 MiB lehet.");}}}/></label>
    {verified&&<p className={styles.metrics}>{verified.format.toUpperCase()} · {verified.technical?`${verified.technical.width} × ${verified.technical.height} · ${verified.technical.alphaState} · képszéli érintkezés: ${verified.technical.edgeContact?"igen":"nem"}`:"Pixelmérés nem elérhető"}. Ez nem automatikus QA-döntés.</p>}
    {verified&&<><button type="button" disabled={busy||stale||current.role!=="illustration"||!verified.technical?.bounds||!verified.technical.transparentPixels} onClick={()=>setScaleOpen(v=>!v)}>{scaleOpen?"Léptékszerkesztő bezárása":"Lépték- és pozíciószerkesztő"}</button>{(current.role!=="illustration"||!verified.technical?.bounds||!verified.technical.transparentPixels)&&<p>Korrekcióhoz sorold a képet Yasuragi-illusztrációként, és ellenőrizd a valódi átlátszóságot.</p>}{scaleOpen&&!busy&&!stale&&current.role==="illustration"&&verified.technical?.bounds&&verified.technical.transparentPixels>0&&<YasuragiAsanaScaleEditor key={`${selected.key}:${verified.hash}`} row={selected} source={source} url={verified.url} hash={verified.hash} technical={verified.technical} referenceUrl={referenceUrl} dark={dark} initialTransform={current.proposedTransform}/>}</>}
    {current.sourceExportId&&<p>Külső audit javaslat · {current.sourceExportId}</p>}{current.proposedTransform&&<p>Javasolt lépték: {current.proposedTransform.scalePercent}% · X: {current.proposedTransform.offsetX} px · Y: {current.proposedTransform.offsetY} px. A léptékszerkesztő ebből indul, a forrásképet nem módosítja.</p>}
    {stale&&<p role="alert">A kép bájtjai megváltoztak. Töröld a régi döntést, és ellenőrizd újra.</p>}
    <fieldset disabled={!editable}><legend>Review-javaslat</legend>{selected.assetRef&&<><label>Képszerep<select value={current.role} onChange={e=>update({...current,role:e.target.value as Review["role"]})}>{ROLES.map(v=><option key={v} value={v}>{roleLabels[v]}</option>)}</select></label>{DIMENSIONS.map(k=><label key={k}>{dimensionLabels[k]}<select value={current.qa[k]} onChange={e=>update({...current,qa:{...current.qa,[k]:e.target.value as Review["qa"][typeof k]}})}>{VERDICTS.map(v=><option key={v} value={v}>{verdictLabels[v]}</option>)}</select></label>)}</>}
    <label>Javasolt művelet<select value={current.action} onChange={e=>update({...current,action:e.target.value as Review["action"]})}>{ACTIONS.filter(v=>selected.assetRef?v!=="create_missing":["pending","create_missing","manual_review"].includes(v)).map(v=><option key={v} value={v}>{actionLabels[v]}</option>)}</select></label><label>Javítási megjegyzés<textarea rows={4} maxLength={4000} value={current.notes} onChange={e=>update({...current,notes:e.target.value})}/></label></fieldset>
    <p>{stateLabels[reviewState(saved)]} · nem publikációs jóváhagyás</p><button disabled={busy||!saved} onClick={()=>reset(selected)}>Döntés törlése</button><p><a href={asanaWorkspaceHref(selected.poseId,returnDraft)}>Vissza az ászana adatlapjához és képcseréhez</a></p><details><summary>Póz anatómiai leírása</summary><p>{selected.pose.setup}</p><p>{selected.pose.entry}</p><p>{selected.pose.hold}</p>{selected.pose.alignment_cues.map((cue,i)=><p key={i}>{cue}</p>)}</details></aside>}</div></details></>}
  </section>;
}
