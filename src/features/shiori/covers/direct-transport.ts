import { validFinishedDesign, type FinishedDesign, validLivingTypography, validIllustrationDesign, type IllustrationDesign, type LivingTypography } from "./styles.ts";
export const DIRECT_MAGIC = "SHIORI2!";
export const DIRECT_MAX_JSON = 250_000;
export const DIRECT_MAX_FILE = 20_000_000;
export const DIRECT_MAX_TOTAL = 260_000_000;
export const DIRECT_NAME = /^s[0-9]{3}\.png$/;
function u32(n: number) {const b=new ArrayBuffer(4);new DataView(b).setUint32(0,n,true);return b;}
export async function directUploadFile(manifest: File, images: File[]) {
  if(!manifest.size || manifest.size>DIRECT_MAX_JSON || images.length>12) throw new Error("A JSON vagy a képek száma túl nagy.");
  const sorted=[...images].sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
  if(new Set(sorted.map(f=>f.name)).size!==sorted.length || sorted.some(f=>!DIRECT_NAME.test(f.name)||f.size<1||f.size>DIRECT_MAX_FILE)) throw new Error("Minden kép egyedi sNNN.png nevű és legfeljebb 20 MB lehet.");
  // Advisory UX only: server validates the original, unmodified manifest bytes strictly.
  const parsed=JSON.parse(await manifest.text()) as {format?:string;covers?:{outcome?:string;slotId?:string;artwork?:{filename?:string}}[]};
  if((parsed.format!=="shiori.cover-direct.v1"&&parsed.format!=="shiori.cover-direct.v2"&&parsed.format!=="shiori.cover-direct.v3") || !Array.isArray(parsed.covers)) throw new Error("Nem közvetlen Living Cloth Result JSON.");
  const expected=parsed.covers.filter(x=>x.outcome==="proposal").map(x=>x.artwork?.filename).sort();
  if(expected.length!==sorted.length||expected.some((x,i)=>x!==sorted[i].name)) throw new Error("A PNG fájlnevek nem egyeznek a JSON javaslataival.");
  const encoder=new TextEncoder();
  const parts: BlobPart[]=[encoder.encode(DIRECT_MAGIC),u32(manifest.size),manifest,u32(sorted.length)];
  for(const image of sorted) parts.push(encoder.encode(image.name),u32(image.size),image);
  const file=new File(parts,"shiori-direct.bin",{type:"application/octet-stream",lastModified:0});
  if(file.size>DIRECT_MAX_TOTAL) throw new Error("A teljes feltöltés túl nagy.");
  return file;
}

// Build a one-book Result from the authenticated export, never from hand-entered
// IDs or a synthetic catalogue version. Server-side preflight remains authoritative.
export type SingleCoverSelection = {bookId:string;preferredLayout:"B"|"D"|"F";preferredPalette:string;preferredVisualFamily:string;visualBrief:string};
export function singleCoverManifest(startup: unknown, startupSha:string, choice:SingleCoverSelection, typography?:LivingTypography) {
  if(typography!==undefined && !validLivingTypography(typography)) throw new Error("Érvénytelen tipográfia.");
  const s=startup as {format?:string;origin?:string;styleVersion?:string;exportId?:string;baseSha?:string;books?:{slotId:string;book:{id:string};coverInputSha:string;expectedActiveRevision:string|null;preferredLayout:string;preferredPalette:string;preferredVisualFamily?:string;visualBrief:string}[]};
  const hash=/^[a-f0-9]{64}$/;
  if(!s || s.format!=="shiori.cover-startup.v2" || s.origin!=="live" || s.styleVersion!=="shiori-cover-living-v2" || !s.exportId || !/^[a-zA-Z0-9_-]{1,100}$/.test(s.exportId) || !s.baseSha || !hash.test(s.baseSha) || !hash.test(startupSha) || s.books?.length!==1) throw new Error("Érvénytelen egykönyves Startup.");
  const slot=s.books[0];
  if(slot.slotId!=="s001" || slot.book?.id!==choice.bookId || !hash.test(slot.coverInputSha) || !(slot.expectedActiveRevision===null || hash.test(slot.expectedActiveRevision)) || slot.preferredLayout!==choice.preferredLayout || slot.preferredPalette!==choice.preferredPalette || slot.preferredVisualFamily!==choice.preferredVisualFamily || typeof slot.visualBrief!=="string" || !slot.visualBrief.trim() || slot.visualBrief.length>2000) throw new Error("Az export és a kiválasztott könyv vagy művészeti beállítás eltér.");
  return {format:"shiori.cover-direct.v1",origin:"live",styleVersion:s.styleVersion,exportId:s.exportId,baseSha:s.baseSha,startupSha,covers:[{slotId:slot.slotId,bookId:slot.book.id,coverInputSha:slot.coverInputSha,expectedActiveRevision:slot.expectedActiveRevision,outcome:"proposal",layout:slot.preferredLayout,palette:slot.preferredPalette,visualFamily:slot.preferredVisualFamily,concept:slot.visualBrief,artwork:{filename:"s001.png"},...(typography?{typography}:{})}]};
}

export function singleIllustrationManifest(startup:unknown,startupSha:string,choice:SingleCoverSelection,design:IllustrationDesign){
  if(!validIllustrationDesign(design))throw new Error("Érvénytelen illusztrációs beállítás.");
  const s=startup as {format?:string;styleVersion?:string};
  if(!s||s.format!=="shiori.cover-startup.v3"||s.styleVersion!=="shiori-cover-living-v3")throw new Error("Érvénytelen v3 Startup.");
  // Reuse the exact one-slot identity checks without changing the original bytes/hash.
  const legacy=singleCoverManifest({...s,format:"shiori.cover-startup.v2",styleVersion:"shiori-cover-living-v2"},startupSha,choice);
  return {...legacy,format:"shiori.cover-direct.v2",styleVersion:"shiori-cover-living-v3",covers:legacy.covers.map(item=>({...item,illustrationDesign:design}))};
}

export function singleFinishedManifest(startup:unknown,startupSha:string,choice:SingleCoverSelection,design:FinishedDesign){
  if(!validFinishedDesign(design)||choice.preferredLayout!=="F")throw new Error("Ellenőrzött kész borító szükséges.");
  const s=startup as {format?:string;styleVersion?:string};
  if(!s||s.format!=="shiori.cover-startup.v4"||s.styleVersion!=="shiori-cover-curated-v1")throw new Error("Érvénytelen kész borító Startup.");
  const base=singleCoverManifest({...s,format:"shiori.cover-startup.v2",styleVersion:"shiori-cover-living-v2"},startupSha,choice);
  return {...base,format:"shiori.cover-direct.v3",styleVersion:"shiori-cover-curated-v1",covers:base.covers.map(item=>({...item,finishedDesign:design}))};
}
