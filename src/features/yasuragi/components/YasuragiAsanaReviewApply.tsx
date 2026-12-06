"use client";
import { useState } from "react";
import type { ApplyPreview } from "../lib/asana-review-apply";
import styles from "../styles/YasuragiAsanaReviewWorkspace.module.css";
const ENDPOINT="/api/admin/yasuragi/asanas/review-apply";
const MAX=100_000;

export default function YasuragiAsanaReviewApply({disabled,acquire,release,dark}:{disabled:boolean;acquire:()=>boolean;release:()=>void;dark:boolean}){
  const [result,setResult]=useState<unknown>(null),[preview,setPreview]=useState<ApplyPreview|null>(null);
  const [error,setError]=useState(""),[status,setStatus]=useState(""),[locked,setLocked]=useState(false);
  async function request(body:unknown){
    const response=await fetch(ENDPOINT,{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    const data=await response.json();if(!response.ok)throw new Error(data.error??"A szerver nem tudta igazolni a műveletet.");return data;
  }
  async function load(file:File){
    if(disabled||locked||!acquire())return;setPreview(null);setResult(null);setError("");setStatus("Forrásképek és szerveroldali előnézet ellenőrzése…");
    try{if(file.size<1||file.size>MAX)throw new Error("Érvénytelen fájlméret (max. 100 kB).");const raw:unknown=JSON.parse(await file.text());const data=await request({mode:"preview",result:raw}) as ApplyPreview;
      if(!/^[a-f0-9]{64}$/.test(data.fingerprint)||!Array.isArray(data.items)||!data.items.length)throw new Error("Hiányos előnézet.");setResult(raw);setPreview(data);setStatus("Előnézet kész. A katalógus változatlan.");
    }catch(cause){setError(String(cause));setStatus("");}finally{release();}
  }
  async function apply(){
    if(disabled||locked||!preview||!result)return;
    const visible=preview.items.filter(item=>item.publicChange).length;
    if(!window.confirm(`${preview.items.length} művelet együttes alkalmazása? ${visible} módosítás érintheti a nyilvános katalógust. A látott képeket, az esetleges anatómiai figyelmeztetéseket és a publikálandó ászanák szakmai megfelelőségét ellenőriztem. A méretkorrekciókhoz új QA szükséges.`))return;
    if(!acquire())return;setLocked(true);setError("");setStatus("Újraellenőrzés és egyszeri revízióvédett mentés…");
    try{const data=await request({mode:"apply",result,fingerprint:preview.fingerprint,confirm:true});if(data.ok!==true||typeof data.revision!=="string")throw new Error("A mentés nem igazolható.");setStatus(`Sikeres katalógusmentés: ${data.scaled} korrekció, ${data.published} publikálás. Töltsd újra a nézetet.`);}
    catch(cause){setStatus("A művelet nem igazolt. Ellenőrizd a friss katalógust, ne ismételd meg automatikusan.");setError(String(cause));}
    // The parent remains locked until reload. Its catalogue and QA snapshots are stale.
    finally{setPreview(null);setResult(null);}
  }
  return <section className={styles.resultPanel} aria-label="Méret és publikáció Result">
    <h3>Korrekció és publikáció – Result JSON</h3>
    <p>Mentett, aktuális QA alapján legfeljebb 10 elsődleges képslot. Csak előnézet, majd együttes, kifejezett jóváhagyás. A manuális PNG-csere továbbra is az ászana adatlapján történik.</p>
    <label>Apply Result betöltése<input type="file" accept="application/json,.json" disabled={disabled||locked} onChange={event=>{const file=event.target.files?.[0];event.target.value="";if(file)void load(file);}}/></label>
    {disabled&&!locked&&<p>Előbb fejezd be a folyamatban lévő ellenőrzést és mentsd az aktuális QA-t.</p>}
    {status&&<p role="status">{status}</p>}{error&&<p role="alert" className={styles.alert}>{error}</p>}
    {preview&&<><div className={styles.resultList}>{preview.items.map(item=><article key={item.poseId}><strong>{item.name} · {item.kind==="scale"?"Méretkorrekció":"Publikálás"}</strong>
      {item.publicChange&&<p>Nyilvános állapotot érinthet.</p>}
      {item.reviewWarnings.length>0&&<p>Mentett QA figyelmeztetések: {item.reviewWarnings.join(" · ")}</p>}
      {item.transform&&<p>{item.transform.scalePercent}% · X {item.transform.offsetX} px · Y {item.transform.offsetY} px</p>}
      <div className={styles.compare}><div><small>Aktuális teljes vászon</small><div className={`${styles.paper} ${dark?styles.dark:""}`}><img src={item.originalPreview} alt={`${item.name} eredeti előnézete`}/></div></div>{item.correctedPreview&&<div><small>Korrigált teljes vászon</small><div className={`${styles.paper} ${dark?styles.dark:""}`}><img src={item.correctedPreview} alt={`${item.name} korrigált előnézete`}/></div></div>}</div>
      <small>Legkisebb alfa-margó: {item.margin} px{item.margin<77?" · szűk margó, külön vizsgálandó":""}. {item.kind==="scale"?"Új QA szükséges a csere után.":"Külön emberi publikációs döntés szükséges."}</small>
    </article>)}</div><div className={styles.toolbar}><button disabled={disabled||locked} type="button" onClick={()=>void apply()}>A(z) {preview.items.length} művelet jóváhagyása és alkalmazása</button><button type="button" disabled={disabled||locked} onClick={()=>{setResult(null);setPreview(null);setStatus("");}}>Elvetés</button></div></>}
    {locked&&<button type="button" onClick={()=>window.location.reload()}>Katalógus újratöltése és ellenőrzése</button>}
  </section>;
}
