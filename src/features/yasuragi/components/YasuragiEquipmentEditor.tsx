"use client";
import { useEffect, useRef, useState } from "react";
import type { EquipmentEditorial, EquipmentRecord, EquipmentSnapshot } from "@/lib/kclEquipmentCore";
import YasuragiEquipmentImage from "./YasuragiEquipmentImage";
import styles from "../styles/YasuragiEquipmentWorkspace.module.css";
const API = "/api/admin/kcl/yasuragi/equipment";
type Fields = Omit<EquipmentEditorial,"variants"|"substitutions"> & { variants: string; substitutions: string };
const formFields = (r: EquipmentRecord):Fields => ({ label:r.label, use:r.use, family:r.family, variants:r.variants.join("\n"), substitutions:r.substitutions.join("\n") });
const toLines = (value:string) => value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
type Preview = { before: EquipmentRecord; after: EquipmentRecord; revision: string; previewSha: string };
async function readReply(response: Response) {
  const body=await response.json(); if (!response.ok) throw new Error(body.error ?? "A művelet nem sikerült."); return body;
}
export default function YasuragiEquipmentEditor({ initial, targetKey }: { initial: EquipmentSnapshot; targetKey: string }) {
  const [snapshot,setSnapshot]=useState(initial);
  const record=snapshot.catalogue.records.find(x=>x.key===targetKey)!;
  const [fields,setFields]=useState(()=>formFields(record));
  const [raw,setRaw]=useState("");
  const [preview,setPreview]=useState<{ result: unknown; plan: Preview }|null>(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [image,setImage]=useState<File|null>(null);
  const [imageUrl,setImageUrl]=useState<string|null>(null);
  const [decoded,setDecoded]=useState(false);
  const [confirmed,setConfirmed]=useState(false);
  const imageInput=useRef<HTMLInputElement>(null);
  const resultInput=useRef<HTMLInputElement>(null);
  const dirty=JSON.stringify(fields)!==JSON.stringify(formFields(record));
  useEffect(()=>{
    if(!image) { setImageUrl(null); return; }
    const url=URL.createObjectURL(image); setImageUrl(url); return ()=>URL.revokeObjectURL(url);
  },[image]);
  function update(key:keyof Fields,value:string) { setFields(old=>({...old,[key]:value})); setPreview(null); }
  function chooseImage(file:File|null) {
    setImage(null); setDecoded(false); setConfirmed(false); setPreview(null);
    if(!file) return;
    if(!["image/png","image/webp"].includes(file.type)||file.size>20_000_000||file.size===0) { setNotice("Legfeljebb 20 MB-os PNG vagy WebP választható."); return; }
    setImage(file); setNotice("");
  }
  async function check(result:unknown) {
    setBusy(true); setNotice(""); setPreview(null);
    try { const plan:Preview=await readReply(await fetch(API,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"preview",targetKey,result})})); setPreview({result,plan}); }
    catch(e) { setNotice(e instanceof Error?e.message:"Ellenőrzési hiba."); }
    finally { setBusy(false); }
  }
  function checkManual() { void check({format:"yasuragi.equipment.editorial.result.v1",baseRevision:snapshot.revision,targetKey,fields:{...fields,variants:toLines(fields.variants),substitutions:toLines(fields.substitutions)}}); }
  function checkRaw() { try { void check(JSON.parse(raw)); } catch { setNotice("A Result JSON nem olvasható."); } }
  function install(next:EquipmentSnapshot) {
    setSnapshot(next); setFields(formFields(next.catalogue.records.find(x=>x.key===targetKey)!)); setPreview(null); setRaw(""); chooseImage(null);
    if(imageInput.current) imageInput.current.value=""; if(resultInput.current) resultInput.current.value="";
    setNotice("Helyi mentés sikeres. A publikus állomány nem változott.");
  }
  async function accept() {
    if(!preview) return; setBusy(true); setNotice("");
    try { install(await readReply(await fetch(API,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"accept",targetKey,result:preview.result,previewSha:preview.plan.previewSha})}))); }
    catch(e) { setNotice(e instanceof Error?e.message:"Mentési hiba."); setPreview(null); }
    finally { setBusy(false); }
  }
  async function acceptImage() {
    if(!image||!decoded||!confirmed||dirty||preview) return; setBusy(true); setNotice("");
    try { install(await readReply(await fetch(`${API}?${new URLSearchParams({key:targetKey,revision:snapshot.revision})}`,{method:"PUT",headers:{"Content-Type":image.type,"X-KCL-Image-Confirmed":"yes"},body:image}))); }
    catch(e) { setNotice(e instanceof Error?e.message:"Képmentési hiba."); setConfirmed(false); }
    finally { setBusy(false); }
  }
  return <section className={styles.editor} aria-label="Eszköz adatlap">
    <header className={styles.detailHeading}><div><small>{record.tier==="basic"?"Alapeszköz":record.tier==="targeted"?"Célzott eszköz":"Korábbi kulcs"} · {record.key}</small><h2>{record.label}</h2></div><div className={styles.detailImage}>{record.imageRef ? <img src={record.imageRef} alt={record.label}/> : <YasuragiEquipmentImage label={record.key}/>}</div></header>
    {!snapshot.localMode ? <><p>{record.use}</p><p>Helyi szerkesztés csak explicit KCL tartalommódban érhető el.</p></> : <>
      <p className={styles.hint}>{snapshot.persisted?"Helyi szerkesztői katalógus":"Natív EQ01 kiinduló katalógus – még nincs mentett helyi állomány."} A kulcs és a kategória nem módosítható. A helyettesítések nem alakítanak át gyakorlást.</p>
      {notice&&<p role="status" className={styles.notice}>{notice}</p>}
      <fieldset disabled={busy} className={styles.fields}><legend>Adatlap</legend>
        <label>Megnevezés<input value={fields.label} maxLength={120} onChange={e=>update("label",e.target.value)}/></label>
        <label>Használat<textarea rows={4} value={fields.use} maxLength={3000} onChange={e=>update("use",e.target.value)}/></label>
        <label>Eszközcsalád (szerkesztői csoport)<input value={fields.family} maxLength={120} onChange={e=>update("family",e.target.value)}/></label>
        <label>Változatok (soronként egy)<textarea rows={3} value={fields.variants} onChange={e=>update("variants",e.target.value)}/></label>
        <label>Feltételes helyettesítések (funkció, feltétel, korlát)<textarea rows={4} value={fields.substitutions} onChange={e=>update("substitutions",e.target.value)}/></label>
        <div className={styles.actions}><button type="button" disabled={!dirty||Boolean(image)} onClick={checkManual}>Módosítások ellenőrzése</button><button type="button" disabled={!dirty} onClick={()=>{setFields(formFields(record));setPreview(null);}}>Visszavonás</button></div>
      </fieldset>
      <details className={styles.panel}><summary>GPT-szerkesztés · Startup és Result</summary>
        <p>Az export a jelenlegi mentett eszközrekordhoz és teljes katalógusrevízióhoz kötött. A visszaérkező javaslatot külön előnézetben ellenőrizd.</p>
        <a className={styles.returnLink} href={`${API}?${new URLSearchParams({startup:targetKey})}`} download>Startup ZIP letöltése</a>
        <label>Result JSON fájlból<input ref={resultInput} type="file" accept=".json,application/json" disabled={busy||dirty||Boolean(image)} onChange={async e=>{const file=e.target.files?.[0];setPreview(null);if(!file)return;if(file.size>100_000){setNotice("Túl nagy Result.");return;}try{setRaw(await file.text());}catch{setNotice("A Result nem olvasható.");}}}/></label>
        <label>Vagy Result JSON beillesztése<textarea rows={5} value={raw} disabled={busy||dirty||Boolean(image)} onChange={e=>{setRaw(e.target.value);setPreview(null);}}/></label>
        <button type="button" disabled={busy||dirty||Boolean(image)||!raw.trim()} onClick={checkRaw}>Result ellenőrzése</button>
      </details>
      {preview&&<section className={styles.panel} aria-label="Ellenőrzött előnézet"><h3>Átvételi előnézet</h3>
        {(["label","use","family","variants","substitutions"] as const).map(key=>{const a=preview.plan.before[key], b=preview.plan.after[key]; if(JSON.stringify(a)===JSON.stringify(b))return null;const show=(v:string|string[])=>Array.isArray(v)?v.join("\n"):v;return <div key={key} className={styles.diff}><strong>{{label:"Megnevezés",use:"Használat",family:"Eszközcsalád",variants:"Változatok",substitutions:"Helyettesítések"}[key]}</strong><div><small>Jelenlegi</small><p>{show(a)||"—"}</p></div><div><small>Javasolt</small><p>{show(b)||"—"}</p></div></div>;})}
        <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void accept()}>Elfogadom és helyben mentem</button><button type="button" disabled={busy} onClick={()=>setPreview(null)}>Mégse</button></div>
      </section>}
      <section className={styles.panel} onPaste={e=>{if(busy||dirty||preview)return;const file=Array.from(e.clipboardData.files).find(x=>x.type.startsWith("image/"));if(file){e.preventDefault();chooseImage(file);}}}>
        <h3>Illusztráció</h3><p>Válassz PNG/WebP képet, vagy illeszd be a vágólapról a képmezőbe. A mentés csak a vizuális ellenőrzés után történik.</p>
        <label tabIndex={0} className={styles.paste}>Képfájl vagy Ctrl+V<input ref={imageInput} type="file" accept="image/png,image/webp" disabled={busy||dirty||Boolean(preview)} onChange={e=>chooseImage(e.target.files?.[0]??null)}/></label>
        {image&&imageUrl&&<><img key={imageUrl} className={styles.candidate} src={imageUrl} alt="Új eszközillusztráció előnézete" onLoad={()=>setDecoded(true)} onError={()=>{setDecoded(false);setNotice("A kép nem jeleníthető meg.");}}/><label className={styles.check}><input type="checkbox" checked={confirmed} disabled={!decoded||busy} onChange={e=>setConfirmed(e.target.checked)}/> Ellenőriztem, hogy a kép a kiválasztott eszközt ábrázolja, megfelelő formában.</label><div className={styles.actions}><button type="button" disabled={busy||!confirmed||!decoded||dirty||Boolean(preview)} onClick={()=>void acceptImage()}>Kép helyi átvétele</button><button type="button" disabled={busy} onClick={()=>{chooseImage(null);if(imageInput.current)imageInput.current.value="";}}>Mégse</button></div></>}
      </section>
    </>}
  </section>;
}
