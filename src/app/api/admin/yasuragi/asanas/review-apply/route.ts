import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { requireAdmin } from "@/lib/adminAuth";
import { getYogiKnowledgeStore, normalizeSlug } from "@/lib/yogiKnowledgeStore";
import { PoseSchema } from "@/lib/yogiKnowledgeSchema";
import { validatePoseQuality } from "@/lib/yogiKnowledgeValidation";
import { PoseRevisionConflict } from "@/lib/yogiPoseConcurrency";
import { saveYogiImageAsset } from "@/lib/yogiImageStore";
import { isBlobEnabled } from "@/lib/jsonStore";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { saveKclPoseImageAsset } from "@/lib/kclYasuragiImages";
import { assertKclReviewScaleOnly, readKclReviewImage } from "@/lib/kclAsanaReviewImages";
import { KclAsanaImageExportError, verifyKclAsanaImageResult } from "@/lib/kclAsanaImageExport";
import { getReviewRegistry } from "@/features/yasuragi/lib/asana-review-registry";
import { getAsanaReviewRegistryBackend } from "@/features/yasuragi/lib/asana-review-registry-store";
import { applyReviewResult, previewReviewApply, ReviewApplyError, MAX_APPLY_BYTES } from "@/features/yasuragi/lib/asana-review-apply";
import { readApplyImage, renderApplyImage } from "@/features/yasuragi/lib/asana-review-apply-images";
import { cloudDraftsEnabled } from "@/features/yasuragi/lib/kcl02-cloud-drafts";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=120;
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
export async function POST(request:Request){
  const denied=await requireAdmin(request);if(denied)return denied;
  if(cloudDraftsEnabled())return reply({error:"Online ászanaátvétel nem támogatott."},403);
  if(Number(request.headers.get("content-length"))>MAX_APPLY_BYTES)return reply({error:"Túl nagy kérés."},413);
  let body:Record<string,unknown>;
  try{const text=await request.text();if(Buffer.byteLength(text)>MAX_APPLY_BYTES)return reply({error:"Túl nagy kérés."},413);const value=JSON.parse(text);if(!value||typeof value!=="object"||Array.isArray(value))throw Error();body=value;}catch{return reply({error:"Hibás JSON."},400);}
  const keys=Object.keys(body).sort().join("|");
  const preview=body.mode==="preview"&&keys==="mode|result";
  const apply=body.mode==="apply"&&keys==="confirm|fingerprint|mode|result"&&body.confirm===true&&typeof body.fingerprint==="string"&&/^[a-f0-9]{64}$/.test(body.fingerprint);
  if(!preview&&!apply)return reply({error:"Kifejezett előnézet vagy megerősített alkalmazás szükséges."},400);
  if(apply&&process.env.NODE_ENV==="production"&&!isBlobEnabled())return reply({error:"Az éles képtároló nem elérhető."},503);
  try{
    const local = kclLocalRoot();
    if (local) {
      assertKclReviewScaleOnly(body.result);
      await verifyKclAsanaImageResult(local, body.result, () => getYogiKnowledgeStore().readPoseSnapshot());
    }
    const readImage = local ? readKclReviewImage : readApplyImage;
    const store=getYogiKnowledgeStore(),backend=getAsanaReviewRegistryBackend();
    const deps={readCatalogue:()=>store.readPoseSnapshot(),readRawCatalogue:()=>store.readRawPoseSnapshot(),readRegistry:()=>getReviewRegistry(backend),readImage,render:renderApplyImage,
      validatePublication:(pose:Parameters<typeof validatePoseQuality>[0])=>{const parsed=PoseSchema.safeParse(pose);return parsed.success?validatePoseQuality(parsed.data).hardErrors:["PoseSchema"];},
      saveImage:async(pose:Parameters<typeof validatePoseQuality>[0],bytes:Buffer)=>{const saved=local?await saveKclPoseImageAsset(bytes,"png"):await saveYogiImageAsset({slug:normalizeSlug(pose.slug)||normalizeSlug(pose.id),slot:`review-scale-${randomUUID()}`,format:"png",buffer:bytes});return saved.url;},
      saveCatalogue:(poses:Parameters<typeof store.savePoses>[0],revision:string)=>store.savePoses(poses,revision)};
    if(preview)return reply(await previewReviewApply(body.result,deps));
    return reply({ok:true,...await applyReviewResult(body.result,body.fingerprint as string,deps)});
  }catch(error){if(error instanceof ReviewApplyError||error instanceof PoseRevisionConflict||error instanceof KclAsanaImageExportError)return reply({error:error.message},409);console.error("[asana-review-apply]",process.env.NODE_ENV==="production"?"failed":error);return reply({error:"A művelet eredménye nem igazolható. Frissítsd az ászanatárat; ne ismételd meg automatikusan."},503);}
}
