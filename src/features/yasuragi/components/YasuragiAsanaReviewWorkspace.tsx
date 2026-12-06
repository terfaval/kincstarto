"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { imageUrl, readImage, snapshot } from "../lib/asana-review-export";
import { detectReviewImage, inspectAlpha, sha256 } from "../lib/asana-review-zip";
import { normalizeAsanaSearch } from "../lib/asana-studio";
import { ACTIONS, DIMENSIONS, ROLES, VERDICTS, blankReview, parseReviewDraft, reviewRows, reviewState, validateReview, type Review, type ReviewRow } from "../lib/asana-review-workspace";
import YasuragiAsanaScaleEditor from "./YasuragiAsanaScaleEditor";
import styles from "../styles/YasuragiAsanaReviewWorkspace.module.css";

const dimensionLabels = {identity:"Karakterazonosság",style:"Sumi-e stílus",anatomy:"Anatómia",scale:"Lépték",technical:"Technika"};
const verdictLabels = {pending:"Függőben",pass:"Megfelelő",warning:"Ellenőrizendő",fail:"Hibás"};
const actionLabels = {pending:"Még nincs döntés",keep:"Megtartás",rescale:"Méretkorrekció",reposition:"Pozíciókorrekció",clean_alpha:"Alfa javítása",refine_anatomy:"Anatómia javítása",refine_identity:"Karakter javítása",refine_style:"Stílus javítása",regenerate:"Újragenerálás",create_missing:"Hiányzó kép elkészítése",manual_review:"További ellenőrzés"};
const roleLabels = {undecided:"Nincs besorolva",illustration:"Yasuragi-illusztráció",anatomy_reference:"Anatómiai referencia"};
const stateLabels = {pending:"Függőben",needs_fix:"Javítandó",reference:"Referencia",candidate:"Megtartható jelölt",reviewed:"Megkezdett QA"};
type Loaded = { key:string; url:string; hash:string; technical:ReturnType<typeof inspectAlpha> | null; format:string };

export default function YasuragiAsanaReviewWorkspace() {
  const [source,setSource] = useState<Awaited<ReturnType<typeof snapshot>> | null>(null);
  const [reviews,setReviews] = useState<Record<string,Review>>({});
  const [query,setQuery] = useState(""); const [filter,setFilter] = useState("all"); const [category,setCategory] = useState("all");
  const [scaleOpen,setScaleOpen] = useState(false);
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
  const shown = rows.filter(row=> (category === "all" || row.category === category) && (filter === "all" || (filter === "missing" ? !row.assetRef : reviewState(reviews[row.key]) === filter)) && normalizeAsanaSearch([row.nameHu,row.nameEn,row.slug].join(" ")).includes(normalizeAsanaSearch(query)));
  useEffect(()=>{
    const task = new AbortController();
    void snapshot(task.signal).then(result=>{if(!task.signal.aborted){setSource(result);setSelectedKey(reviewRows(result.poses)[0]?.key ?? "");}}).catch(e=>{if(!task.signal.aborted)setError(String(e));}).finally(()=>{if(!task.signal.aborted)setLoading(false);});
    return ()=>task.abort();
  },[]);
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
  useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};const guard=(event:MouseEvent)=>{const a=event.target instanceof Element?event.target.closest("a[href]"):null;if(a instanceof HTMLAnchorElement && !a.target && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && !window.confirm("A review-tervezet még nincs letöltve. Elhagyod a munkafelületet?")){event.preventDefault();event.stopPropagation();}};window.addEventListener("beforeunload",warn);document.addEventListener("click",guard,true);return ()=>{window.removeEventListener("beforeunload",warn);document.removeEventListener("click",guard,true);};},[dirty]);
  function update(next: Review) { if(!editable || !selected)return; try { const checked=validateReview(next,selected);setReviews(old=>({...old,[checked.key]:checked}));setDirty(true);setError(""); } catch(e){setError(String(e));} }
  function reset(row:ReviewRow){ if(busy||!window.confirm("Törlöd ennek a képslotnak a review-tervezetét?"))return;setReviews(old=>{const next={...old};delete next[row.key];return next;});setDirty(true); }
  function saveFile(draft:unknown, filename:string){const url=URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)+"\n"],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download=filename;a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function backup(){if(!source||busy)return;saveFile({schema:"yasuragi.asana-review.workspace-draft.v1",proposalOnly:true,catalogueRevision:source.revision,reviews:Object.values(reviews)},"yasuragi-asana-qa-unverified-backup.json");setNotice("Ellenőrizetlen jegyzetmentés indítva. Eltérő revízió esetén csak kézi áttekintésre használható.");}
  async function download(){
    if(!source || busyRef.current)return;busyRef.current=true;setBusy(true);setError("");setNotice("");
    try {const latest=await snapshot(new AbortController().signal);if(latest.revision!==source.revision||JSON.stringify(latest.poses)!==JSON.stringify(source.poses))throw new Error("A katalógus megváltozott. Használd az ellenőrizetlen jegyzetmentést, majd nyiss új munkamenetet.");
      const draft=parseReviewDraft({schema:"yasuragi.asana-review.workspace-draft.v1",proposalOnly:true,catalogueRevision:source.revision,reviews:Object.values(reviews)},source.revision,rows);
      // Re-read reviewed bytes; a stable reference alone does not guarantee a stable image.
      for(const entry of draft.reviews){if(!entry.assetRef)continue;const url=imageUrl(entry.assetRef);if(!url)throw new Error("Nem támogatott képhivatkozás.");if(await sha256(await readImage(url,new AbortController().signal))!==entry.checksum)throw new Error(`Megváltozott kép: ${entry.poseId} / ${entry.slot}.`);}
      const end=await snapshot(new AbortController().signal);if(end.revision!==source.revision||JSON.stringify(end.poses)!==JSON.stringify(source.poses))throw new Error("A katalógus mentés közben megváltozott.");
      saveFile(draft,"yasuragi-asana-qa-draft.json");setDirty(false);setNotice("Review-tervezet letöltése elindítva. Nincs katalógusmódosítás.");
    } catch(e){setError(String(e));}finally{busyRef.current=false;setBusy(false);}
  }
  async function restore(file:File){
    if(!source||busyRef.current)return;if(dirty&&!window.confirm("Felülírod a jelenlegi, még nem exportált review-tervezetet?"))return;busyRef.current=true;setBusy(true);setError("");setNotice("");
    try {if(file.size>5*1024*1024)throw new Error("A tervezet túl nagy.");const draft=parseReviewDraft(JSON.parse(await file.text()),source.revision,rows);const latest=await snapshot(new AbortController().signal);if(latest.revision!==source.revision||JSON.stringify(latest.poses)!==JSON.stringify(source.poses))throw new Error("A katalógus megváltozott.");for(const entry of draft.reviews){if(!entry.assetRef)continue;const url=imageUrl(entry.assetRef);if(!url||await sha256(await readImage(url,new AbortController().signal))!==entry.checksum)throw new Error(`Megváltozott vagy elérhetetlen kép: ${entry.poseId} / ${entry.slot}.`);}const end=await snapshot(new AbortController().signal);if(end.revision!==source.revision||JSON.stringify(end.poses)!==JSON.stringify(source.poses))throw new Error("A katalógus betöltés közben megváltozott.");setReviews(Object.fromEntries(draft.reviews.map(r=>[r.key,r])));setDirty(false);setNotice("Tervezet betöltve, a képek ellenőrzőösszegei egyeznek.");}catch(e){setError(String(e));}finally{busyRef.current=false;setBusy(false);}
  }
  return <section className={styles.root} aria-label="Katalógus QA">
    <header><h2>Képes katalógusfelülvizsgálat</h2><p>Azonos teljes vásznak, külön QA-dimenziók, javítási javaslatok. A tervezet nem módosítja az ászanatárat és nem publikál. A képek felülvizsgálata emberi döntés.</p></header>
    {loading&&<p role="status">Katalógus betöltése…</p>}{error&&<p role="alert" className={styles.alert}>{error}</p>}{notice&&<p role="status">{notice}</p>}
    {source&&<><div className={styles.stats}>{[["Ászana",source.poses.length],["Képslot",rows.length],["Hiányzó",rows.filter(r=>!r.assetRef).length],["Megtartható jelölt",rows.filter(r=>reviewState(reviews[r.key])==="candidate").length],["Javítandó",rows.filter(r=>reviewState(reviews[r.key])==="needs_fix").length],["Referencia",rows.filter(r=>reviewState(reviews[r.key])==="reference").length]].map(([label,count])=><div key={label}><strong>{count}</strong><span>{label}</span></div>)}</div>
    <div className={styles.toolbar}><button disabled={busy} onClick={()=>void download()}>QA-tervezet letöltése</button><button disabled={busy||!Object.keys(reviews).length} onClick={backup}>Jegyzetmentés (ellenőrizetlen)</button><label>Tervezet visszatöltése<input type="file" accept="application/json,.json" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void restore(file);}}/></label><span role="status">{busy?"Revízió és képek ellenőrzése…":dirty?"Nem exportált módosítások":"Helyi review-munkamenet"}</span></div>
    <div className={styles.toolbar}><label>Keresés<input value={query} onChange={e=>setQuery(e.target.value)}/></label><label>QA szűrő<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Mind</option><option value="missing">Hiányzó kép</option>{Object.entries(stateLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label><label>Kategória<select value={category} onChange={e=>setCategory(e.target.value)}><option value="all">Mind</option>{Array.from(new Set(rows.map(r=>r.category))).sort().map(v=><option key={v}>{v}</option>)}</select></label><label><input type="checkbox" checked={dark} onChange={e=>setDark(e.target.checked)}/> Sötét képháttér</label></div>
    <div className={styles.layout}><div><p>{shown.length} képslot</p><div className={styles.gallery}>{shown.map(row=><button type="button" className={styles.tile} key={row.key} aria-pressed={selectedKey===row.key} onClick={()=>{setSelectedKey(row.key);if(window.matchMedia("(max-width: 850px)").matches)detailRef.current?.scrollIntoView({block:"start"});}}><div className={`${styles.paper} ${dark?styles.dark:""}`}>{row.assetRef&&imageUrl(row.assetRef)?<><img src={imageUrl(row.assetRef)} alt="" loading="lazy" onError={e=>{e.currentTarget.hidden=true;}}/><span className={styles.imageFallback}>Nem elérhető kép</span></>:<span>Nincs megjeleníthető kép</span>}</div><strong>{row.nameHu}</strong><small>{row.slot==="mannequin_front"?"Elölnézet":"Elsődleges"} · {row.contentStatus}</small><small>{row.assetRef?stateLabels[reviewState(reviews[row.key])]:`Hiányzó kép · ${stateLabels[reviewState(reviews[row.key])]}`}</small></button>)}</div></div>
    {selected&&current&&<aside ref={detailRef} className={styles.detail}><h3>{selected.nameHu}</h3><p>{selected.nameEn} · {selected.slug} · {selected.slot==="mannequin_front"?"Elölnézet":"Elsődleges"}</p><p>Adatlap: {selected.contentStatus} · Kép: {selected.imageStatus}</p><div className={styles.compare}><div><small>Aktuális kép</small><div className={`${styles.paper} ${dark?styles.dark:""}`}>{verified?<img src={verified.url} alt={selected.nameHu}/>:<span>{selected.assetRef?imageError||"Kép ellenőrzése…":"Nincs kép"}</span>}</div></div><div><small>Összehasonlító referencia</small><div className={`${styles.paper} ${dark?styles.dark:""}`}>{referenceUrl?<img src={referenceUrl} alt="Helyi koncepcióreferencia"/>:<span>Nincs referencia csatolva</span>}</div></div></div><label>Helyi referencia (nem mesterjóváhagyás)<input type="file" accept="image/png,image/webp,image/jpeg" onChange={e=>{const file=e.target.files?.[0];if(file&&file.size<=8*1024*1024&&["image/png","image/webp","image/jpeg"].includes(file.type))setReference(file);else{setReference(null);if(file)setError("A referencia PNG, WebP vagy JPEG, legfeljebb 8 MiB lehet.");}}}/></label>
    {verified&&<p className={styles.metrics}>{verified.format.toUpperCase()} · {verified.technical?`${verified.technical.width} × ${verified.technical.height} · ${verified.technical.alphaState} · képszéli érintkezés: ${verified.technical.edgeContact?"igen":"nem"}`:"Pixelmérés nem elérhető"}. Ez nem automatikus QA-döntés.</p>}
    {verified&&<><button type="button" disabled={busy||stale||current.role!=="illustration"||!verified.technical?.bounds||!verified.technical.transparentPixels} onClick={()=>setScaleOpen(v=>!v)}>{scaleOpen?"Léptékszerkesztő bezárása":"Lépték- és pozíciószerkesztő"}</button>{(current.role!=="illustration"||!verified.technical?.bounds||!verified.technical.transparentPixels)&&<p>Korrekcióhoz sorold a képet Yasuragi-illusztrációként, és ellenőrizd a valódi átlátszóságot.</p>}{scaleOpen&&!busy&&!stale&&current.role==="illustration"&&verified.technical?.bounds&&verified.technical.transparentPixels>0&&<YasuragiAsanaScaleEditor key={`${selected.key}:${verified.hash}`} row={selected} source={source} url={verified.url} hash={verified.hash} technical={verified.technical} referenceUrl={referenceUrl} dark={dark}/>}</>}
    {stale&&<p role="alert">A kép bájtjai megváltoztak. Töröld a régi döntést, és ellenőrizd újra.</p>}
    <fieldset disabled={!editable}><legend>Review-javaslat</legend>{selected.assetRef&&<><label>Képszerep<select value={current.role} onChange={e=>update({...current,role:e.target.value as Review["role"]})}>{ROLES.map(v=><option key={v} value={v}>{roleLabels[v]}</option>)}</select></label>{DIMENSIONS.map(k=><label key={k}>{dimensionLabels[k]}<select value={current.qa[k]} onChange={e=>update({...current,qa:{...current.qa,[k]:e.target.value as Review["qa"][typeof k]}})}>{VERDICTS.map(v=><option key={v} value={v}>{verdictLabels[v]}</option>)}</select></label>)}</>}
    <label>Javasolt művelet<select value={current.action} onChange={e=>update({...current,action:e.target.value as Review["action"]})}>{ACTIONS.filter(v=>selected.assetRef?v!=="create_missing":["pending","create_missing","manual_review"].includes(v)).map(v=><option key={v} value={v}>{actionLabels[v]}</option>)}</select></label><label>Javítási megjegyzés<textarea rows={4} maxLength={4000} value={current.notes} onChange={e=>update({...current,notes:e.target.value})}/></label></fieldset>
    <p>{stateLabels[reviewState(saved)]} · nem publikációs jóváhagyás</p><button disabled={busy||!saved} onClick={()=>reset(selected)}>Döntés törlése</button><p><a href={`/admin/yasuragi/asanas?pose=${encodeURIComponent(selected.poseId)}`} target="_blank" rel="noreferrer">Adatlap megnyitása külön lapon</a></p><details><summary>Póz anatómiai leírása</summary><p>{selected.pose.setup}</p><p>{selected.pose.entry}</p><p>{selected.pose.hold}</p>{selected.pose.alignment_cues.map((cue,i)=><p key={i}>{cue}</p>)}</details></aside>}</div></>}
  </section>;
}
