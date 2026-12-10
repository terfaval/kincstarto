import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { readEquipmentCatalogue, saveEquipmentCatalogue } from "@/lib/kclEquipmentStore";
import { equipmentRecord, equipmentStartup, planEquipmentResult, withEquipmentImage } from "@/lib/kclEquipmentCore";
import { startupHash, startupJson } from "@/lib/kclStartupManifest";
import { buildStartupZip } from "@/lib/kclStartupZip";
import { saveKclPoseImageAsset } from "@/lib/kclYasuragiImages";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control":"private, no-store, max-age=0", "X-Content-Type-Options":"nosniff" };
const reply = (value:unknown,status=200) => NextResponse.json(value,{status,headers});
async function bounded(request: Request, max: number) {
  if (Number(request.headers.get("content-length")) > max || !request.body) throw new Error("Hiányzó vagy túl nagy kérés.");
  const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let size=0;
  try { for (;;) { const {done,value} = await reader.read(); if (done) break; size+=value.length; if (size>max) { await reader.cancel(); throw new Error("Túl nagy kérés."); } chunks.push(value); } }
  finally { reader.releaseLock(); }
  return Buffer.concat(chunks,size);
}
const fail = (error:unknown) => reply({error:error instanceof Error && /^(Az eszköz|A Result|Hibás|Nem engedélyezett|Ismeretlen|Elavult|Hiányzó|Túl nagy|Ismétlődő)/.test(error.message) ? error.message : "A helyi eszközművelet nem sikerült. Ellenőrizd az aktuális állapotot; ne ismételd automatikusan a mentést."},error instanceof Error && /revízió|Elavult|conflict|already exists/.test(error.message) ? 409 : 400);
export async function GET(request: Request) {
  const denied=await requireAdmin(request); if(denied) return denied;
  try {
    const root=kclLocalRoot(); const snapshot=await readEquipmentCatalogue(root);
    const key=new URL(request.url).searchParams.get("startup");
    if(key===null) return reply(snapshot);
    if(!root) return reply({error:"Csak helyi tartalommódban érhető el."},403);
    const {context,files}=equipmentStartup(snapshot,key,new Date().toISOString());
    const zip=await buildStartupZip(context,files);
    return new Response(new Uint8Array(zip.bytes),{headers:{...headers,"Content-Type":"application/zip","Content-Disposition":'attachment; filename="yasuragi-equipment-startup.zip"'}});
  } catch(error) { return fail(error); }
}
export async function POST(request: Request) {
  const denied=await requireAdmin(request); if(denied) return denied;
  try {
    const root=kclLocalRoot(); if(!root) return reply({error:"Csak helyi tartalommódban érhető el."},403);
    const input=JSON.parse((await bounded(request,100_000)).toString("utf8"));
    if(!input || typeof input!=="object" || Object.keys(input).sort().join("|")!==(input.action==="accept"?"action|previewSha|result|targetKey":"action|result|targetKey") || !["preview","accept"].includes(input.action)) return reply({error:"Hibás eszközművelet."},400);
    const snapshot=await readEquipmentCatalogue(root);
    const plan=planEquipmentResult(snapshot,input.targetKey,input.result);
    const previewSha=startupHash(startupJson({ revision:snapshot.revision, targetKey:input.targetKey, after:plan.after }));
    if(input.action==="preview") return reply({before:plan.before,after:plan.after,revision:snapshot.revision,previewSha});
    if(input.previewSha!==previewSha) return reply({error:"Az előnézet megváltozott. Új ellenőrzés szükséges."},409);
    return reply(await saveEquipmentCatalogue(root,snapshot,plan.catalogue));
  } catch(error) { return fail(error); }
}
export async function PUT(request: Request) {
  const denied=await requireAdmin(request); if(denied) return denied;
  try {
    const root=kclLocalRoot(); if(!root) return reply({error:"Csak helyi tartalommódban érhető el."},403);
    const params=new URL(request.url).searchParams;
    const key=params.get("key"), revision=params.get("revision");
    const snapshot=await readEquipmentCatalogue(root); equipmentRecord(snapshot.catalogue,key);
    if(revision!==snapshot.revision) throw new Error("Az eszközkatalógus revíziója megváltozott.");
    if(request.headers.get("X-KCL-Image-Confirmed")!=="yes") return reply({error:"Képi megerősítés szükséges."},400);
    const mime=request.headers.get("content-type");
    if(mime!=="image/png" && mime!=="image/webp") return reply({error:"PNG vagy WebP szükséges."},400);
    const bytes=await bounded(request,20_000_000);
    const asset=await saveKclPoseImageAsset(bytes,mime==="image/png"?"png":"webp");
    return reply(await saveEquipmentCatalogue(root,snapshot,withEquipmentImage(snapshot,key,revision,asset.url)));
  } catch(error) { return fail(error); }
}
