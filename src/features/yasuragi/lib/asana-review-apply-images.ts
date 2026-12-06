import { open, realpath } from "node:fs/promises";
import { resolve, sep } from "node:path";
import sharp from "sharp";
import { SCALE_CANVAS, scaleGeometry, type ScaleTransform } from "./asana-scale.ts";
import { ReviewApplyError, type Rendered } from "./asana-review-apply.ts";
const MAX_BYTES=8*1024*1024;
const reject=(message:string):never=>{throw new ReviewApplyError(message);};
/** Only canonical public Yogi image URLs or development-local images. */
export async function readApplyImage(ref:string):Promise<Buffer>{
  if(/^\/yogi-images\/[a-zA-Z0-9_./-]+$/.test(ref)&&!ref.includes("..")){
    if(process.env.NODE_ENV==="production")return reject("Helyi kép nem támogatott éles környezetben.");
    const root=await realpath(resolve(process.cwd(),"public/yogi-images"));
    const path=await realpath(resolve(root,ref.slice("/yogi-images/".length)));
    if(!path.startsWith(root+sep))return reject("Tiltott képfájl.");
    const file=await open(path,"r");try{const info=await file.stat();if(!info.isFile()||info.size<1||info.size>MAX_BYTES)return reject("Érvénytelen képméret.");const bytes=Buffer.alloc(info.size);const {bytesRead}=await file.read(bytes,0,bytes.length,0);if(bytesRead!==bytes.length||(await file.stat()).size!==info.size)return reject("Kép olvasása közben változás történt.");return bytes;}finally{await file.close();}
  }
  let url:URL;try{url=new URL(ref);}catch{return reject("Nem támogatott képhivatkozás.");}
  if(ref.includes("..")||url.protocol!=="https:"||url.username||url.password||url.port||url.search||url.hash||!(url.hostname==="public.blob.vercel-storage.com"||url.hostname.endsWith(".public.blob.vercel-storage.com"))||!/^\/yogi\/images\/[a-zA-Z0-9_./-]+$/.test(url.pathname)||url.pathname.includes(".."))return reject("Tiltott képhivatkozás.");
  const response=await fetch(url,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
  if(!response.ok||!response.body)return reject("A forráskép nem olvasható.");
  const reader=response.body.getReader(), chunks:Buffer[]=[];let total=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>MAX_BYTES){await reader.cancel();return reject("Túl nagy forráskép.");}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
  if(!total)return reject("Üres forráskép.");return Buffer.concat(chunks,total);
}

function alphaBounds(data:Buffer,width:number,height:number){
  let x0=width,y0=height,x1=-1,y1=-1,clear=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){if(data[(y*width+x)*4+3]===0){clear++;continue;}x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
  if(!clear||x1<0)return reject("Valódi átlátszó, nem üres kép szükséges.");
  return {x:x0,y:y0,width:x1-x0+1,height:y1-y0+1};
}
const openImage=(bytes:Buffer)=>sharp(bytes,{limitInputPixels:4096*4096,failOn:"error"});
async function thumbnail(bytes:Buffer){const preview=await openImage(bytes).resize(320,320,{fit:"contain",background:{r:0,g:0,b:0,alpha:0}}).webp({quality:80}).toBuffer();if(preview.length>100_000)return reject("Túl nagy vizuális előnézet.");return `data:image/webp;base64,${preview.toString("base64")}`;}
export async function renderApplyImage(bytes:Buffer,transform?:ScaleTransform):Promise<Rendered>{
  const metadata=await openImage(bytes).metadata();
  if(!["png","webp"].includes(metadata.format??"")||!metadata.hasAlpha||(metadata.pages??1)!==1||!metadata.width||!metadata.height||metadata.width>4096||metadata.height>4096)return reject("Egyképes, valódi alfás PNG/WebP szükséges (max. 4096 px).");
  const decoded=await openImage(bytes).toColourspace("srgb").ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const {width,height,channels}=decoded.info;if(channels!==4)return reject("Nem RGBA kép.");
  const bounds=alphaBounds(decoded.data,width,height), originalPreview=await thumbnail(bytes);
  if(!transform){const margin=Math.min(bounds.x,bounds.y,width-bounds.x-bounds.width,height-bounds.y-bounds.height);if(margin<2)return reject("Publikációhoz tiszta, nem képszéli tartalom szükséges.");return {bytes,originalPreview,correctedPreview:originalPreview,margin};}
  const geometry=scaleGeometry(width,height,bounds,transform);
  if(!geometry.canExport)return reject("A korrekció levágná a képet.");
  const {dest}=geometry,w=Math.max(1,Math.round(dest.width)),h=Math.max(1,Math.round(dest.height)),left=Math.round(dest.x),top=Math.round(dest.y);
  // Fit the WHOLE source canvas, crop only mathematically empty outer padding.
  const resized=await sharp(decoded.data,{raw:{width,height,channels:4}}).resize(w,h,{fit:"fill",kernel:"lanczos3"}).raw().toBuffer();
  const cropX=Math.max(0,-left),cropY=Math.max(0,-top),outX=Math.max(0,left),outY=Math.max(0,top),cw=Math.min(w-cropX,SCALE_CANVAS-outX),ch=Math.min(h-cropY,SCALE_CANVAS-outY);
  if(cw<1||ch<1)return reject("A kép a vásznon kívül esne.");
  const resizedBounds=alphaBounds(resized,w,h);
  if(resizedBounds.x<cropX||resizedBounds.y<cropY||resizedBounds.x+resizedBounds.width>cropX+cw||resizedBounds.y+resizedBounds.height>cropY+ch)return reject("A tényleges interpolált képtartalom levágódna.");
  const output=Buffer.alloc(SCALE_CANVAS*SCALE_CANVAS*4);
  for(let y=0;y<ch;y++){const start=((cropY+y)*w+cropX)*4;resized.copy(output,((outY+y)*SCALE_CANVAS+outX)*4,start,start+cw*4);}
  const b=alphaBounds(output,SCALE_CANVAS,SCALE_CANVAS),margin=Math.min(b.x,b.y,SCALE_CANVAS-b.x-b.width,SCALE_CANVAS-b.y-b.height);
  if(margin<2)return reject("A tényleges kimenet túl közel kerül a képszélhez.");
  const png=await sharp(output,{raw:{width:SCALE_CANVAS,height:SCALE_CANVAS,channels:4}}).png().toBuffer();
  if(png.length>MAX_BYTES)return reject("Túl nagy korrigált PNG.");
  return {bytes:png,originalPreview,correctedPreview:await thumbnail(png),margin};
}
