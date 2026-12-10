"use client";

import { useEffect, useRef, useState } from "react";
import { createAsanaReviewExport } from "../lib/asana-review-export";
import styles from "../styles/YasuragiAsanaWorkspace.module.css";

export default function YasuragiAsanaReviewExport({targetPoseId = ""}: {targetPoseId?: string}) {
  const controller = useRef<AbortController | null>(null);
  const downloadUrl = useRef<string | null>(null);
  const [referenceFile, setReferenceFile] = useState<File | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [download, setDownload] = useState<{url:string; filename:string}|null>(null);
  useEffect(() => () => { controller.current?.abort(); if (downloadUrl.current) URL.revokeObjectURL(downloadUrl.current); }, []);
  async function run() {
    if (controller.current) return;
    if (downloadUrl.current) URL.revokeObjectURL(downloadUrl.current);
    downloadUrl.current=null; setDownload(null); setError(""); setBusy(true); setMessage("Katalógus beolvasása…");
    const task = new AbortController(); controller.current=task;
    try {
      const result = await createAsanaReviewExport(task.signal, setMessage, referenceFile, targetPoseId);
      if (task.signal.aborted) return;
      const url = URL.createObjectURL(result.blob); downloadUrl.current=url;
      setDownload({url,filename:result.filename});
      const c=result.counts;
      setMessage(`${c.poses} ászana · ${c.included} kép · ${c.missing} hiányzó · ${c.unavailable} elérhetetlen · ${c.measurementPending} mérésre vár. ${c.unavailable||c.measurementPending?"A csomag részleges; a hibákat jelöltük.":"A csomag elkészült."}`);
    } catch (e) {
      if (task.signal.aborted) setMessage("Az export megszakítva.");
      else { setMessage(""); setError(e instanceof Error?e.message:"Az export nem sikerült."); }
    } finally { controller.current=null; setBusy(false); }
  }
  return <section className={styles.reviewExport} aria-label="Képes katalógusfelülvizsgálat">
    <div><strong>1. Startup ZIP exportálása</strong><p>{targetPoseId ? `Célzott képi feladat: ${targetPoseId}. A teljes szöveges katalógus referencia, csak a kijelölt ászana képei és QA-ja kerülnek a csomagba.` : "Aktuális ászanatár, képek, mérési adatok és mentett QA."} Töltsd fel a csomagot a GPT-nek. Az export csak olvas; a nem mentett változtatások nem kerülnek bele.</p></div>
    <details><summary>Opcionális koncepcióreferencia</summary><label className={styles.reviewReference}>Koncepcióreferencia (opcionális, csak a ZIP-be kerül)<input type="file" accept="image/png,image/webp,image/jpeg" disabled={busy} onChange={event=>setReferenceFile(event.target.files?.[0])}/></label></details>
    <div className={styles.reviewActions}>
      <button type="button" disabled={busy} onClick={()=>void run()}>{busy?"Export folyamatban…":"Startup ZIP összeállítása"}</button>
      {busy&&<button type="button" onClick={()=>controller.current?.abort()}>Megszakítás</button>}
      {download&&<a href={download.url} download={download.filename}>ZIP letöltése</a>}
    </div>
    {message&&<p role="status" aria-live="polite">{message}</p>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
