"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { KaoriCatalog } from "@/features/kaori/lib/schema";
import type { KaoriTaskMeta, KaoriTaskKind } from "@/lib/kclKaoriTaskCore";
import { kaoriTrialHref, type KaoriRecordContext } from "@/features/kaori/lib/preparationTrial";
import styles from "./admin.module.css";

type Kit={format:string;baseSha:string;generatedAt:string;releases:KaoriCatalog["releases"];catalog:KaoriCatalog["editorial"] & {flavorVocabulary:string[]};schemas:unknown;instructions:string;resultExample:unknown};
type Preview={ok:true;baseSha:string;baseEtag:string;previewToken:string;changeCount:number;details?:{kind:string;id:string;op:string;fields:string[];diff?:{field:string;before:string;after:string}[]}[];summary:{changes:Record<string,number>;published:Record<string,number>;remainingDrafts:string[];publicationIntent:string}};
const URL="/api/admin/kaori/unified";
function saveJSON(value:unknown,filename:string){const blob=new Blob([JSON.stringify(value,null,2)+"\n"],{type:"application/json"});const url=window.URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=filename;a.click();window.setTimeout(()=>window.URL.revokeObjectURL(url),1500);}
const TASK_URL="/api/admin/kcl/kaori-authoring";
export default function KaoriAdmin({localMode=false,initialRecord=null}:{localMode?:boolean;initialRecord?:KaoriRecordContext|null}){
  const [kit,setKit]=useState<Kit|null>(null);const [error,setError]=useState("");const [status,setStatus]=useState("");const [needsInit,setNeedsInit]=useState(false);const [busy,setBusy]=useState(false);
  const [source,setSource]=useState<unknown|null>(null);const [fileName,setFileName]=useState("");const [preview,setPreview]=useState<Preview|null>(null);const [lastBackup,setLastBackup]=useState<{backupPath:string;releaseId:string;sha:string}|null>(null);
  const [editor,setEditor]=useState<{kind:"ingredients"|"methods"|"teas"|"preparationProfiles";id:string;json:string}|null>(null);
  const returnRecord=useRef(initialRecord);
  const resultInput=useRef<HTMLInputElement>(null);
  const [workspace,setWorkspace]=useState<"teas"|"profiles"|"knowledge">("teas");
  const [tasks,setTasks]=useState<KaoriTaskMeta[]>([]);
  const [taskId,setTaskId]=useState("");
  const [taskError,setTaskError]=useState("");
  const [search,setSearch]=useState("");
  const selectedTask=tasks.find(t=>t.taskId===taskId);
  const loadTasks=useCallback(async()=>{if(!localMode)return;try{const r=await fetch(TASK_URL,{cache:"no-store"});const j=await r.json();if(!r.ok)throw new Error(j.error);setTasks(j.tasks);setTaskError("");}catch(e){setTaskError(e instanceof Error?e.message:"A feladatlista nem érhető el.");}},[localMode]);
  useEffect(()=>{void loadTasks();},[loadTasks]);
  function selectTask(id:string){setTaskId(id);setPreview(null);setSource(null);setFileName("");setStatus("");}
  async function downloadTask(id:string){const r=await fetch(`${TASK_URL}?taskId=${encodeURIComponent(id)}`,{cache:"no-store"});if(!r.ok){const j=await r.json();throw new Error(j.error||"A ZIP nem tölthető le.");}const blob=await r.blob();const url=window.URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`kaori-startup-${id}.zip`;a.click();window.setTimeout(()=>window.URL.revokeObjectURL(url),1500);}
  async function createTask(kind:KaoriTaskKind,targetId:string|null){if(!kit)return;setBusy(true);setError("");try{const r=await fetch(TASK_URL,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind,targetId,baseSha:kit.baseSha})});const j=await r.json();if(!r.ok)throw new Error(j.error);const task=j.task as KaoriTaskMeta;setTasks(old=>[task,...old.filter(t=>t.taskId!==task.taskId)].slice(0,30));selectTask(task.taskId);await downloadTask(task.taskId);setStatus("Startup elmentve. A Resultot a kiválasztott feladathoz töltsd vissza.");document.getElementById("kaori-gpt")?.scrollIntoView({block:"start"});}catch(e){setError(e instanceof Error?e.message:"A feladat nem készíthető el.");}finally{setBusy(false);}}
  const [restoreMode,setRestoreMode]=useState(false);
  const [selectedBackup,setSelectedBackup]=useState("");
  const load=useCallback(async()=>{
    setError("");try{
      const response=await fetch(URL,{cache:"no-store"});const json=await response.json();
      if(!response.ok){setKit(null);setNeedsInit(Boolean(json.needsInit));throw new Error(json.error||"Nem sikerült az export.");}
      setKit(json);setNeedsInit(false);
      if(returnRecord.current){
        const context=returnRecord.current;returnRecord.current=null;
        const record=(json as Kit).catalog[context.kind].find(r=>r.id===context.id);
        setWorkspace(context.kind==="teas"?"teas":"profiles");
        if(record)setEditor({kind:context.kind,id:context.id,json:JSON.stringify(record,null,2)});
        else setError("A korábbi rekord már nem található az aktuális katalógusban.");
      }
    } catch(e){setError(e instanceof Error?e.message:"Ismeretlen hiba.");}
  },[]);
  useEffect(()=>{void load();},[load]);
  async function send(data:unknown){const response=await fetch(URL,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),cache:"no-store"});const result=await response.json();if(!response.ok)throw new Error(result.error||"A művelet nem sikerült.");return result;}
  async function bootstrap(){if(!window.confirm("Egy új, ÜRES, külön privát Kaori-katalógust hozzunk létre? Már létező tárolót soha nem írunk felül."))return;
    setBusy(true);try{await send({action:"initialize",confirm:"ÚJ KAORI"});setStatus("Az új Kaori-katalógus létrejött.");await load();}catch(e){setError(e instanceof Error?e.message:"Nem sikerült.");}finally{setBusy(false);}}
  async function onFile(file:File|undefined){setPreview(null);setLastBackup(null);setError("");setStatus("");setSource(null);setFileName("");if(!file)return;
    if(file.size>1_600_000){setError("A fájl túl nagy (max. 1,6 MB). ");return;}
    setBusy(true);try{const parsed=JSON.parse(await file.text());if(parsed?.format!=="kaori.result.v1")throw new Error("A fájl nem kaori.result.v1.");setSource(parsed);setFileName(file.name);}catch(e){setError(e instanceof Error?e.message:"Hibás JSON.");}finally{setBusy(false);}}
  async function doPreview(candidate:unknown=source, boundTaskId:string=taskId){if(!kit||!candidate)return;
    setBusy(true);setError("");setPreview(null);setLastBackup(null);
    try{const result=await send({action:"preview",source:candidate,taskId:boundTaskId||null});setPreview(result);setSource(candidate);setTaskId(boundTaskId);setStatus("Előnézet kész. Az adatok még nem módosultak.");}
    catch(e){setError(e instanceof Error?e.message:"Ellenőrzési hiba.");}
    finally{setBusy(false);}}
  async function apply(){if(!kit||!source||!preview)return;
    const drafts=preview.summary.remainingDrafts.length;
    if(!window.confirm(`Alkalmazod a(z) ${preview.changeCount} rekordmódosítást?\n${drafts} rekord vagy verzió nem kerül az elfogadott katalógusba.\n${preview.summary.publicationIntent==="publish_eligible"?(localMode?"A natív kapuknak megfelelő rekordok helyben elfogadottak lesznek; ez nem éles kiadás.":"Ez a natív publikációs szándék szerint ment."):"A Result vázlatmentést kér."}\n\nCsak a valóban ellenőrzött, alacsony kockázatú adatokat hagyd jóvá.`))return;
    setBusy(true);setError("");
    try{const result=await send({action:"apply",source,taskId:taskId||null,confirm:"IMPORTÁLÁS",baseSha:preview.baseSha,baseEtag:preview.baseEtag,previewToken:preview.previewToken});
      setStatus(`Módosítások alkalmazva: ${result.result.releaseId}.`);setLastBackup(result.result);setPreview(null);setSource(null);setFileName("");setEditor(null);setTaskId("");await load();}
    catch(e){setPreview(null);setError((e instanceof Error?e.message:"Mentési hiba")+" Ha a mentés bizonytalan, ne ismételd automatikusan; először friss exporttal ellenőrizd az állapotot.");}
    finally{setBusy(false);}}
  async function restore(){if(!selectedBackup||!restoreMode)return;
    setBusy(true);setError("");
    try{
      const pre=await send({action:"restore_preview",backupPath:selectedBackup});
      if(!window.confirm(`A mentés ${pre.summary.teas} publikus teát tartalmaz. Visszaállítod?\nEz új kiadásként mentődik, a jelenlegi állapot külön backupba kerül.`))return;
      const restored=await send({action:"restore_apply",backupPath:selectedBackup,confirm:"VISSZAÁLLÍTÁS",baseSha:pre.baseSha,baseEtag:pre.baseEtag,previewToken:pre.previewToken});
      setStatus(`Visszaállítás megtörtént: ${restored.result.releaseId}`);setLastBackup(restored.result);setSelectedBackup("");setRestoreMode(false);setPreview(null);setSource(null);await load();
    }catch(e){setError((e instanceof Error?e.message:"Visszaállítási hiba")+" Bizonytalan kimenetelnél először exporttal ellenőrizd az állapotot.");}
    finally{setBusy(false);}}
  function prepareEdit(){if(!editor||!kit)return;
    try{const original=kit.catalog[editor.kind].find(r=>r.id===editor.id) as {id:string;revision:number}|undefined;
      if(!original)throw new Error("A rekord nem található.");
      const parsed=JSON.parse(editor.json) as Record<string,unknown>;
      if(parsed.id!==original.id||parsed.revision!==original.revision)throw new Error("ID/revision nem módosítható az editorban.");
      const set=Object.fromEntries(Object.entries(parsed).filter(([key,value])=>key!=="id"&&key!=="revision"&&JSON.stringify((original as unknown as Record<string,unknown>)[key])!==JSON.stringify(value)));
      if(!Object.keys(set).length)throw new Error("Nincs módosítás.");
      const changes={ingredients:[],methods:[],teas:[],preparationProfiles:[]} as Record<string,unknown[]>;
      changes[editor.kind]=[{op:"patch",id:original.id,expectedRevision:original.revision,set}];
      const result={format:"kaori.result.v1",baseSha:kit.baseSha,changes,publicationIntent:"save_draft",editorialNotes:["Kézi kivételes módosítás, először csak vázlatként."]};
      void doPreview(result, "");
    }catch(e){setError(e instanceof Error?e.message:"A szerkesztett JSON hibás.");}}
  const visibleKinds = workspace === "teas" ? ["teas"] as const : workspace === "profiles" ? ["preparationProfiles"] as const : ["ingredients", "methods"] as const;
  function recordLabel(record:Kit["catalog"]["teas"|"ingredients"|"methods"|"preparationProfiles"][number]){
    if("title" in record)return record.title;
    if("name" in record)return record.name;
    return `${kit?.catalog.teas.find(t=>t.id===record.teaId)?.title??record.teaId} · ${kit?.catalog.methods.find(m=>m.id===record.methodId)?.title??record.methodId}`;
  }
  function openEditor(kind: "ingredients"|"methods"|"teas"|"preparationProfiles", id: string) {
    const record = kit?.catalog[kind].find(item => item.id === id);
    if (record) { setEditor({kind,id,json:JSON.stringify(record,null,2)}); setError(""); }
  }
  const editorSaved=editor&&kit?.catalog[editor.kind].find(r=>r.id===editor.id);
  const trialBlocked=busy||!!source||!!preview||Boolean(editor&&editorSaved&&editor.json!==JSON.stringify(editorSaved,null,2));
  function trialLink(tea:string,profile:string,from:"tea"|"profile"){
    if(!kit||!localMode)return null;
    if(trialBlocked)return <small>Próba előtt rendezd vagy zárd be a folyamatban lévő szerkesztést/Resultot.</small>;
    return <Link className={styles.trialLink} prefetch={false} href={kaoriTrialHref({tea,profile,sha:kit.baseSha,from})}>Privát elkészítési próba ↗</Link>;
  }
  return <main className={styles.page}>
    <nav className={styles.nav}><Link href="/admin">← Admin</Link><Link href="/kaori">Publikus Kaori ↗</Link><Link href="/admin/kaori/preview?count=11">QA-előnézet (csak minták) ↗</Link></nav>
    <header><span className={styles.kicker}>香り · KAORI UNIFIED</span><h1>Kaori Műhely</h1><p>Gondozd a teákat és elkészítési profiljaikat, vagy indíts célzott GPT-feladatot.</p></header>
    {error&&<div className={styles.error} role="alert">{error}</div>}{status&&<div className={styles.success} role="status">{status}</div>}
    {needsInit&&<section className={styles.section}><h2>Új Kaori-tudástár</h2><p>Még nincs inicializált privát katalógus. Ez egyszeri művelet, és csak új, külön tárolóban végezhető.</p><button disabled={busy} onClick={bootstrap}>Üres Kaori-tároló létrehozása</button></section>}
    {kit&&<section className={styles.section}><h2>Teák, profilok és tudástár</h2><p>A natív tea- és profilkapcsolatok a saját munkaterületükön láthatók. A kiválasztott rekord mentés előtt ugyanazon ellenőrzőn megy át, és alapból vázlat marad.</p>
      <nav className={styles.workspaceNav} aria-label="Kaori munkaterületek">
        {([['teas','Teák'],['profiles','Profilok'],['knowledge','Tudástár']] as const).map(([key,label])=><button key={key} type="button" aria-current={workspace===key?"page":undefined} onClick={()=>{setWorkspace(key);setEditor(null);setSearch("");}}>{label}</button>)}
      </nav>
      {localMode&&workspace==="teas"&&<button disabled={busy} onClick={()=>void createTask("new-tea",null)}>Új tea · GPT Startup</button>}
      <label className={styles.taskSelect}>Keresés a munkaterületen<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Név vagy azonosító"/></label>
      <div className={styles.recGrid}>{visibleKinds.map(kind=><div key={kind}><h3>{kind==="teas"?"Teák":kind==="preparationProfiles"?"Elkészítési profilok":kind==="ingredients"?"Összetevők":"Módszerek"} ({kit.catalog[kind].length})</h3><div className={styles.recList}>{kit.catalog[kind].filter(record=>`${record.id} ${recordLabel(record)}`.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().includes(search.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase())).map(record=><button key={record.id} type="button" onClick={()=>openEditor(kind,record.id)}>{recordLabel(record)} <small>{kind==="teas"&&"preparationIds" in record?`${record.preparationIds.length} profil · `:""}{record.editorialStatus==="approved"?"Jóváhagyott":record.editorialStatus==="review"?"Ellenőrzendő":"Vázlat"} · rev {record.revision}</small></button>)}</div></div>)}</div>
      {editor&&<div className={styles.editor}><h3>{editor.kind==="teas"?kit.catalog.teas.find(t=>t.id===editor.id)?.title:editor.kind==="preparationProfiles"?"Elkészítési profil":editor.id}</h3>
        {localMode&&(editor.kind==="teas"||editor.kind==="preparationProfiles")&&<button disabled={busy} onClick={()=>void createTask(editor.kind==="teas"?"tea":"profile",editor.id)}>GPT-gondozás · Startup ZIP</button>}
        {editor.kind==="teas"&&kit.catalog.teas.filter(t=>t.id===editor.id).map(t=><div key={t.id}><p>{t.cardLine}</p><p>{t.modalDescription}</p><h4>Összetétel</h4><ul>{t.ingredients.map(i=><li key={i.ingredientId}>{kit.catalog.ingredients.find(r=>r.id===i.ingredientId)?.name??i.ingredientId} · {i.sharePct}%</li>)}</ul></div>)}
        {editor.kind==="preparationProfiles"&&kit.catalog.preparationProfiles.filter(p=>p.id===editor.id).map(p=><div key={p.id}><p>{kit.catalog.methods.find(m=>m.id===p.methodId)?.title??p.methodId} · {p.baseVolumeMl} ml · {p.leafGrams} g{p.temperatureC!==null?` · ${p.temperatureC} °C`:""}</p><ol>{p.steps.map((step,i)=><li key={i}>{step.title}{step.type==="timer"?` · ${step.durationSeconds} mp`:""}</li>)}</ol><p>{p.servingNotes}</p>{trialLink(p.teaId,p.id,"profile")}</div>)}
        {editor.kind==="teas"&&kit.catalog.teas.find(item=>item.id===editor.id)?.preparationIds.map(id=>{const profile=kit.catalog.preparationProfiles.find(item=>item.id===id);return <div key={id} className={styles.profileActions}><button type="button" onClick={()=>{setWorkspace("profiles");setSearch("");openEditor("preparationProfiles",id);}}>Profil: {profile?kit.catalog.methods.find(m=>m.id===profile.methodId)?.title??id:id} →</button>{profile&&trialLink(profile.teaId,id,"tea")}</div>;})}
        {editor.kind==="preparationProfiles"&&<button type="button" onClick={()=>{const profile=kit.catalog.preparationProfiles.find(item=>item.id===editor.id);if(profile){setWorkspace("teas");setSearch("");openEditor("teas",profile.teaId);}}}>Kapcsolódó tea →</button>}
        <details><summary>Haladó kézi JSON-szerkesztés</summary><textarea aria-label="Rekord JSON szerkesztése" spellCheck={false} rows={20} value={editor.json} onChange={e=>{setEditor({...editor,json:e.target.value});setPreview(null);}}/><div className={styles.btnRow}><button onClick={()=>setEditor(null)}>Bezárás</button><button disabled={busy} onClick={prepareEdit}>Ellenőrzés vázlatként</button></div></details><button onClick={()=>setEditor(null)}>Vissza a listához</button></div>}
    </section>}
    <section id="kaori-gpt" className={styles.workflow} aria-label="GPT feladat és Result">
      <div className={styles.panel}><span className={styles.step}>01 · EXPORT</span><h2>GPT-feladat</h2>{localMode?<><p>Indíts új teafeladatot, vagy a kiválasztott tea/profil adatlapjáról célzott gondozást.</p><button disabled={!kit||busy} onClick={()=>void createTask("new-tea",null)}>Új tea Startup ZIP</button><label className={styles.taskSelect}>Mentett feladat<select disabled={busy} value={taskId} onChange={e=>selectTask(e.target.value)}><option value="">Kötetlen natív JSON</option>{tasks.map(t=><option key={t.taskId} value={t.taskId}>{t.label} · {new Date(t.createdAt).toLocaleString("hu-HU")}{kit&&t.baseSha!==kit.baseSha?" (elavult)":""}</option>)}</select></label>{taskError&&<p role="alert">{taskError}</p>}{selectedTask&&<><p>{selectedTask.label}{kit&&selectedTask.baseSha!==kit.baseSha?" · Új Startup szükséges.":""}</p><button disabled={busy} onClick={async()=>{setBusy(true);try{await downloadTask(selectedTask.taskId);}catch(e){setError(e instanceof Error?e.message:"Letöltési hiba.");}finally{setBusy(false);}}}>Eredeti ZIP letöltése</button></>}<details><summary>Teljes natív JSON export</summary><button disabled={!kit||busy||!!taskId} onClick={()=>kit&&saveJSON(kit,"kaori-startup-v1.json")}>Startup Kit letöltése</button></details></>:<><p>Teljes natív Startup Kit a privát katalógusból.</p><button disabled={!kit||busy} onClick={()=>kit&&saveJSON(kit,"kaori-startup-v1.json")}>Startup Kit letöltése</button></>}<button className={styles.subtle} disabled={busy} onClick={()=>void load()}>Frissítés</button></div>
      <div className={styles.panel}><span className={styles.step}>02 · IMPORT</span><h2>Result JSON feltöltése</h2><p>{selectedTask?`Cél: ${selectedTask.label}`:"Kötetlen natív Result. A fájl kiválasztása önmagában nem ír adatot."}</p><label className={styles.file}>JSON-fájl kiválasztása<input ref={resultInput} type="file" accept=".json,application/json" disabled={busy||!kit} onChange={e=>void onFile(e.target.files?.[0])}/></label>{fileName&&<p>{fileName}</p>}{Boolean(source)&&<button disabled={busy} onClick={()=>{if(window.confirm("Elveted a betöltött, még nem mentett Resultot és előnézetet?")){setSource(null);setPreview(null);setFileName("");setStatus("");if(resultInput.current)resultInput.current.value="";}}}>Result elvetése</button>}<button disabled={!source||busy||Boolean(selectedTask&&kit&&selectedTask.baseSha!==kit.baseSha)} onClick={()=>void doPreview()}>Ellenőrzés</button></div>
      <div className={styles.panel}><span className={styles.step}>03 · ALKALMAZÁS</span><h2>Egy összesített jóváhagyás</h2><p>Csak a sikeres előnézet után jelenik meg a mentési lehetőség.</p>{preview?<><p><strong>{preview.changeCount}</strong> változás</p><p>{Object.entries(preview.summary.changes).filter(([,n])=>n).map(([k,n])=>`${k}: ${n}`).join(" · ")}</p>{preview.details&&<details open><summary>Érintett rekordok és mezők</summary><ul className={styles.changeList}>{preview.details.map(d=><li key={`${d.kind}/${d.id}`}><strong>{d.id}</strong> · {d.op==="create"?"új rekord":"módosítás"}<small>{d.fields.join(", ")||"Nincs tartalmi eltérés"}</small>{d.diff&&d.diff.length>0&&<details><summary>Jelenlegi / javasolt</summary>{d.diff.map(f=><div key={f.field} className={styles.fieldDiff}><strong>{f.field}</strong><small>Jelenlegi: {f.before}</small><small>Javasolt: {f.after}</small></div>)}</details>}</li>)}</ul></details>}<p>{preview.summary.publicationIntent==="publish_eligible"?(localMode?"Szándék: helyi elfogadás":"Szándék: natív publikáció") :"Szándék: vázlatmentés"}</p><p>Vázlatként marad: <strong>{preview.summary.remainingDrafts.length}</strong></p>{preview.summary.remainingDrafts.length>0&&<details><summary>Részletes kivétellista</summary><ul>{preview.summary.remainingDrafts.map(id=><li key={id}>{id}</li>)}</ul></details>}<button className={styles.action} disabled={busy} onClick={()=>void apply()}>Változások alkalmazása</button></>:<p className={styles.dim}>Nincs jóváhagyásra váró előnézet.</p>}</div>
    </section>
    {kit&&kit.releases.length>0&&<section className={styles.section}>
      <details><summary><strong>Verziók és visszaállítás</strong> · {kit.releases.length} kiadás</summary>
        <p>Korábbi privát snapshot csak külön ellenőrző előnézettel és megerősítéssel állítható vissza. A jelenlegi verzió a visszaállításkor is mentésre kerül.</p>
        <label>Visszaállítási pont
          <select value={selectedBackup} onChange={e=>setSelectedBackup(e.target.value)}>
            <option value="">Válassz korábbi állapotot…</option>
            {[...kit.releases].reverse().map(r=><option key={r.id} value={r.backupPath}>{new Date(r.at).toLocaleString("hu-HU")} · {r.id}</option>)}
          </select>
        </label>
        <label className={styles.confirm}><input type="checkbox" checked={restoreMode} onChange={e=>setRestoreMode(e.target.checked)} /> Megértettem a visszaállítás hatását.</label>
        <button disabled={busy||!selectedBackup||!restoreMode} onClick={()=>void restore()}>Visszaállítás előnézete és megerősítése</button>
      </details>
      {lastBackup&&<p>Legutóbbi release: {lastBackup.releaseId}</p>}
    </section>}
    <footer className={styles.footer}>Nem kerül át a Mirachai régi teakatalógusa. Az éles teák kizárólag ellenőrzött Kaori Unified-kiadásból jelennek meg.</footer>
  </main>;
}
