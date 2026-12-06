"use client";

import {useEffect,useRef,useState} from "react";
import {imageUrl,readImage,snapshot} from "../lib/asana-review-export";
import {buildReviewZip,detectReviewImage,inspectAlpha,jsonFile,sha256} from "../lib/asana-review-zip";
import {DEFAULT_TRANSFORM,MIN_MARGIN,SCALE_CANVAS,scaleGeometry,type ScaleTransform} from "../lib/asana-scale";
import type {ReviewRow} from "../lib/asana-review-workspace";
import styles from "../styles/YasuragiAsanaScaleEditor.module.css";

type Source = Awaited<ReturnType<typeof snapshot>>;
type Technical = ReturnType<typeof inspectAlpha>;
type Props = {row:ReviewRow;source:Source;url:string;hash:string;technical:Technical;referenceUrl:string;dark:boolean;initialTransform?:ScaleTransform};
function draw(canvas:HTMLCanvasElement,bitmap:ImageBitmap,dest:ReturnType<typeof scaleGeometry>["dest"]) {
  canvas.width=SCALE_CANVAS;canvas.height=SCALE_CANVAS;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  if(!ctx)throw new Error("A böngésző nem támogatja a vásznat.");
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
  ctx.drawImage(bitmap,dest.x,dest.y,dest.width,dest.height);
  return ctx;
}
function png(canvas:HTMLCanvasElement):Promise<Blob> {return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("PNG export sikertelen.")),"image/png"));}
function unchanged(a:Source,b:Source){return a.revision===b.revision&&JSON.stringify(a.poses)===JSON.stringify(b.poses);}
export default function YasuragiAsanaScaleEditor({row,source,url,hash,technical,referenceUrl,dark,initialTransform}:Props){
  const [transform,setTransform]=useState<ScaleTransform>({...(initialTransform??DEFAULT_TRANSFORM)});
  const [bitmap,setBitmap]=useState<ImageBitmap|null>(null);
  const [guides,setGuides]=useState(true),[overlay,setOverlay]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const canvasRef=useRef<HTMLCanvasElement>(null),taskRef=useRef<AbortController|null>(null);
  const lock=useRef(false);
  const bounds=technical.bounds;
  const geometry=bounds?scaleGeometry(technical.width,technical.height,bounds,transform):null;
  useEffect(()=>{
    const task=new AbortController();let owned:ImageBitmap|null=null;
    void(async()=>{const blob=await (await fetch(url,{signal:task.signal})).blob();if(await sha256(new Uint8Array(await blob.arrayBuffer()))!==hash)throw new Error("A forráskép azonosítója eltér.");owned=await createImageBitmap(blob);if(task.signal.aborted){owned.close();owned=null;return;}if(owned.width!==technical.width||owned.height!==technical.height){owned.close();owned=null;throw new Error("Eltérő forrásméret.");}setBitmap(owned);})().catch(e=>{if(!task.signal.aborted)setError(String(e));});
    return()=>{task.abort();owned?.close();taskRef.current?.abort();};
  },[url,hash,technical.width,technical.height]);
  useEffect(()=>{if(!bitmap||!canvasRef.current||!bounds)return;try{draw(canvasRef.current,bitmap,scaleGeometry(technical.width,technical.height,bounds,transform).dest);}catch(e){setError(String(e));}},[bitmap,bounds,technical.width,technical.height,transform]);
  async function download(){
    if(lock.current||!bitmap||!geometry?.canExport||!row.assetRef)return;
    lock.current=true;setBusy(true);setError("");setNotice("");const task=new AbortController();taskRef.current=task;
    try{
      const start=await snapshot(task.signal);if(!unchanged(source,start))throw new Error("A katalógus megváltozott; nyiss új QA-munkamenetet.");
      const protectedUrl=imageUrl(row.assetRef);if(!protectedUrl||await sha256(await readImage(protectedUrl,task.signal))!==hash)throw new Error("A forráskép megváltozott.");
      const canvas=document.createElement("canvas");let blob:Blob;let measured:Technical;
      try{const ctx=draw(canvas,bitmap,geometry.dest);measured=inspectAlpha(ctx.getImageData(0,0,SCALE_CANVAS,SCALE_CANVAS).data,SCALE_CANVAS,SCALE_CANVAS);
        if(!measured.bounds||measured.edgeContact||measured.transparentPixels===0)throw new Error("A kimenet üres, érinti a képszélt vagy nem átlátszó.");blob=await png(canvas);
      }finally{canvas.width=0;canvas.height=0;}
      if(blob.size>8*1024*1024)throw new Error("A korrekció meghaladja a jelenlegi 8 MiB-os képolvasási korlátot.");
      const bytes=new Uint8Array(await blob.arrayBuffer());if(detectReviewImage(bytes)!=="png")throw new Error("Érvénytelen PNG.");
      const outputHash=await sha256(bytes);
      if(await sha256(await readImage(protectedUrl,task.signal))!==hash)throw new Error("A forráskép export közben megváltozott.");
      const end=await snapshot(task.signal);if(!unchanged(source,end))throw new Error("A katalógus export közben megváltozott.");
      if(task.signal.aborted)return;
      const proposal={schema:"yasuragi.asana-scale.proposal.v1",proposalOnly:true,createdAt:new Date().toISOString(),catalogueRevision:source.revision,poseId:row.poseId,slot:row.slot,assetRef:row.assetRef,sourceChecksum:hash,sourceCanvas:{width:technical.width,height:technical.height},sourceEdgeContact:technical.edgeContact,transform:{...transform,unit:"output_px",origin:"canvas_center",base:"whole_canvas_contain"},output:{path:"corrected.png",sha256:outputHash,technical:measured},qa:{identity:"pending",style:"pending",anatomy:"pending",scale:"pending",technical:"pending"}};
      const zip=buildReviewZip([{path:"corrected.png",bytes},jsonFile("proposal.json",proposal)]);
      const out=URL.createObjectURL(zip);const a=document.createElement("a");a.href=out;a.download=`yasuragi-scale-${row.slug.replace(/[^a-zA-Z0-9_-]/g,"_")}-${row.slot}.zip`;a.click();window.setTimeout(()=>URL.revokeObjectURL(out),1000);
      setNotice("Korrekciós ZIP letöltése elindítva. Az eredeti kép és a QA-döntések változatlanok.");
    }catch(e){if(!task.signal.aborted)setError(String(e));}finally{lock.current=false;if(!task.signal.aborted)setBusy(false);taskRef.current=null;}
  }
  function change(key:keyof ScaleTransform,value:number){setTransform(old=>({...old,[key]:value}));setNotice("");}
  return <section className={styles.root} aria-label="Lépték- és pozíciószerkesztő">
    <h3>Lépték és pozíció</h3>{initialTransform&&<p>Importált korrekciós javaslatból indítva. Ellenőrizd a vásznat és a margót; a javaslat nem QA-jóváhagyás.</p>}<p>100% = teljes forrásvászon aránytartó illesztése. Nincs automatikus körbevágás. A változtatás csak helyi előnézet és javaslat.</p>
    <div className={styles.images}><div><small>Eredeti</small><div className={`${styles.paper} ${dark?styles.dark:""}`}><img src={url} alt="Eredeti teljes vászon"/></div></div><div><small>Korrekció</small><div className={`${styles.paper} ${dark?styles.dark:""}`}><canvas ref={canvasRef} width={SCALE_CANVAS} height={SCALE_CANVAS} aria-label="Korrekció teljes vászna"/>{overlay&&referenceUrl&&<img className={styles.overlay} src={referenceUrl} alt="Áttetsző referencia"/>}{guides&&<div aria-hidden="true" className={styles.guides}><span/><i/></div>}</div></div></div>
    <fieldset disabled={busy||!bitmap}><legend>Aránytartó transzformáció</legend>{([{key:"scalePercent",label:"Lépték (%)",min:25,max:200},{key:"offsetX",label:"Vízszintes eltolás (px)",min:-768,max:768},{key:"offsetY",label:"Függőleges eltolás (px)",min:-768,max:768}] as const).map(item=><label key={item.key}>{item.label}: {transform[item.key]}<input type="range" min={item.min} max={item.max} step={1} value={transform[item.key]} onChange={e=>change(item.key,Number(e.target.value))}/></label>)}<button type="button" onClick={()=>{setTransform({...DEFAULT_TRANSFORM});setNotice("");}}>Alaphelyzet</button><label><input type="checkbox" checked={guides} onChange={e=>setGuides(e.target.checked)}/> Középvonal és 5% margó</label>{referenceUrl&&<label><input type="checkbox" checked={overlay} onChange={e=>setOverlay(e.target.checked)}/> Referencia-átfedés (csak előnézet)</label>}</fieldset>
    {geometry&&<p role="status">Legkisebb számított margó: {Math.floor(geometry.margin)} px. {!geometry.canExport?"Levágásveszély – export tiltva.":geometry.marginWarning?`Szűk margó (ajánlott ${MIN_MARGIN} px).` :"A margó megfelelő a javasolt határérték szerint."}</p>}
    {technical.edgeContact&&<p role="alert">A forrás érinti a képszélt. A léptékkorrekció nem állítja helyre az esetleg már levágott részeket.</p>}
    <p>1536 × 1536 PNG. A referencia és a segédvonalak nem kerülnek a kimenetbe. A lépték megfelelőségéről ember dönt; a régi QA nem öröklődik.</p>
    <button type="button" disabled={busy||!bitmap||!geometry?.canExport} onClick={()=>void download()}>{busy?"Forrás ellenőrzése és ZIP készítése…":"Korrekciós ZIP letöltése"}</button>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  </section>;
}
