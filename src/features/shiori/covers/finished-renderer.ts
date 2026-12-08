import "server-only";
import sharp from "sharp";
import { inspectIllustration } from "./illustration-renderer.ts";
import { hanko } from "./renderer.ts";
import { sha256 } from "./core.ts";
import { validFinishedDesign, type FinishedDesign } from "./styles.ts";
export const FINISHED_RENDERER_VERSION = "shiori-render-curated-v1-1-"+sha256(hanko).slice(0,12);
export async function inspectFinishedCover(bytes:Uint8Array){
  const {raw,info}=await inspectIllustration(bytes,"D");
  const metadata=await sharp(bytes,{failOn:"error",limitInputPixels:2048*2048}).metadata();
  if(metadata.orientation!==undefined && metadata.orientation!==1)throw new Error("A frontborító ne tartalmazzon elforgatási utasítást.");
  if(info.width*5<info.height*3||info.width*6>info.height*5)throw new Error("Álló, 3:5 és 5:6 közötti teljes frontborító szükséges.");
  for(let i=3;i<raw.length;i+=4)if(raw[i]!==255)throw new Error("A teljes frontborító legyen fedett, ne legyen átlátszó.");
  return {raw,info};
}
export async function renderFinishedCover(bytes:Uint8Array,design:FinishedDesign){
  if(!validFinishedDesign(design))throw new Error("A kész borító ellenőrzése hiányzik.");
  const {raw,info}=await inspectFinishedCover(bytes);
  // The source is immutable. No typography, color adjustment, crop or front rescaling.
  // Embedded mode is explicitly attested by the editor; do not duplicate the seal.
  let composed:Buffer=Buffer.from(bytes);
  if(design.hanko==="add"){
    const size=Math.round(info.width*.07),margin=Math.round(info.width*.035);
    const icon=await sharp(Buffer.from(hanko)).resize(size,size).png().toBuffer();
    composed=await sharp(raw,{raw:{width:info.width,height:info.height,channels:4}}).composite([{input:icon,left:info.width-margin-size,top:info.height-margin-size}]).removeAlpha().png().toBuffer();
  }
  if(composed.length>20_000_000)throw new Error("Az elkészült borító túl nagy.");
  return {composed,preview:await sharp(composed).resize({width:640,height:960,fit:"inside",withoutEnlargement:true}).webp({quality:90}).toBuffer(),thumbnail:await sharp(composed).resize({width:200,height:300,fit:"inside",withoutEnlargement:true}).webp({quality:84}).toBuffer()};
}
