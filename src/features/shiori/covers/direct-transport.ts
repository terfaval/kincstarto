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
  if(parsed.format!=="shiori.cover-direct.v1" || !Array.isArray(parsed.covers)) throw new Error("Nem közvetlen Living Cloth Result JSON.");
  const expected=parsed.covers.filter(x=>x.outcome==="proposal").map(x=>x.artwork?.filename).sort();
  if(expected.length!==sorted.length||expected.some((x,i)=>x!==sorted[i].name)) throw new Error("A PNG fájlnevek nem egyeznek a JSON javaslataival.");
  const encoder=new TextEncoder();
  const parts: BlobPart[]=[encoder.encode(DIRECT_MAGIC),u32(manifest.size),manifest,u32(sorted.length)];
  for(const image of sorted) parts.push(encoder.encode(image.name),u32(image.size),image);
  const file=new File(parts,"shiori-direct.bin",{type:"application/octet-stream",lastModified:0});
  if(file.size>DIRECT_MAX_TOTAL) throw new Error("A teljes feltöltés túl nagy.");
  return file;
}
