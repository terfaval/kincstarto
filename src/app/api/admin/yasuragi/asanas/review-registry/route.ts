import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { getYogiKnowledgeStore } from "@/lib/yogiKnowledgeStore";
import { getAsanaReviewRegistryBackend } from "@/features/yasuragi/lib/asana-review-registry-store";
import { getReviewRegistry, saveReviewRegistry, ReviewRegistryConflict, ReviewRegistryInputError } from "@/features/yasuragi/lib/asana-review-registry";
import { FamilyRegistryConflict } from "@/features/yasuragi/lib/pose-family-registry";
import { QA_REGISTRY_MAX_BYTES } from "@/features/yasuragi/lib/asana-review-persistence";
import { cloudDraftsEnabled } from "@/features/yasuragi/lib/kcl02-cloud-drafts";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"}});
export async function GET(){
  const denied=await requireAdmin();if(denied)return denied;
  try{return reply(await getReviewRegistry(getAsanaReviewRegistryBackend()));}
  catch(cause){console.error("[asana-review-registry-read]",cause instanceof Error?cause.name:"unknown");return reply({error:"A privát QA-tároló nem olvasható. Nincs automatikus visszaállítás."},503);}
}
export async function POST(request:Request){
  const denied=await requireAdmin(request);if(denied)return denied;
  if(cloudDraftsEnabled())return reply({error:"Online ászana-QA mentés nem támogatott."},403);
  if(Number(request.headers.get("content-length"))>QA_REGISTRY_MAX_BYTES)return reply({error:"A QA-tervezet túl nagy."},413);
  let value:unknown;
  try{
    if(!request.body)return reply({error:"Hiányzó JSON."},400);
    const reader=request.body.getReader(), chunks:Uint8Array[]=[];let size=0;
    try{for(;;){const {done,value:chunk}=await reader.read();if(done)break;size+=chunk.byteLength;if(size>QA_REGISTRY_MAX_BYTES){await reader.cancel();return reply({error:"A QA-tervezet túl nagy."},413);}chunks.push(chunk);}}finally{reader.releaseLock();}
    value=JSON.parse(Buffer.concat(chunks).toString("utf8"));
  }
  catch{return reply({error:"Érvénytelen JSON."},400);}
  try{return reply(await saveReviewRegistry(getAsanaReviewRegistryBackend(),value,()=>getYogiKnowledgeStore().readPoseSnapshot()));}
  catch(cause){if(cause instanceof ReviewRegistryConflict||cause instanceof FamilyRegistryConflict)return reply({error:"A QA vagy katalógus közben megváltozott. Mentsd le a jegyzeteket és töltsd újra a nézetet."},409);if(cause instanceof ReviewRegistryInputError)return reply({error:cause.message},422);console.error("[asana-review-registry-save]",cause instanceof Error?cause.name:"unknown");return reply({error:"A QA-mentés eredménye nem igazolható. Ne ismételd automatikusan; töltsd újra a nézetet."},503);}
}
