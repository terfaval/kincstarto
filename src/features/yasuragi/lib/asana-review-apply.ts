import { createHash } from "node:crypto";
import type { Pose } from "@/lib/yogiKnowledgeSchema";
import type { ReviewRegistry } from "./asana-review-persistence.ts";
import { reviewRows, reviewState } from "./asana-review-workspace.ts";
import { parseScaleTransform, type ScaleTransform } from "./asana-scale.ts";

export const APPLY_SCHEMA = "yasuragi.asana-review.apply-result.v1";
export const MAX_APPLY_OPERATIONS = 10;
export const MAX_APPLY_BYTES = 100_000;
export type ApplyOperation = { poseId:string; slot:"mannequin_angled"; checksum:string; kind:"scale"; transform:ScaleTransform } | { poseId:string; slot:"mannequin_angled"; checksum:string; kind:"publish" };
export type ApplyResult = {schema:typeof APPLY_SCHEMA;proposalOnly:true;sourceExportId:string;sourceCatalogueRevision:string;operations:ApplyOperation[]};
export type Snapshot = {poses:Pose[];revision:string};
export type Rendered = {bytes:Buffer; originalPreview:string; correctedPreview:string; margin:number};
export type ApplyPreviewItem = {poseId:string;name:string;kind:ApplyOperation["kind"];publicChange:boolean;originalPreview:string;correctedPreview?:string;margin:number;outputHash:string;reviewWarnings:string[];transform?:ScaleTransform};
export type ApplyPreview = {fingerprint:string;items:ApplyPreviewItem[]};
export class ReviewApplyError extends Error {}
const object=(value:unknown):value is Record<string,unknown>=>Boolean(value&&typeof value==="object"&&!Array.isArray(value));
const exact=(value:Record<string,unknown>,keys:string)=>Object.keys(value).sort().join("|")===keys;
export const hashBytes=(bytes:Buffer|string)=>createHash("sha256").update(bytes).digest("hex");

export function parseApplyResult(value:unknown,revision:string):ApplyResult {
  if(!object(value)||!exact(value,"operations|proposalOnly|schema|sourceCatalogueRevision|sourceExportId")||value.schema!==APPLY_SCHEMA||value.proposalOnly!==true||value.sourceCatalogueRevision!==revision||typeof value.sourceExportId!=="string"||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value.sourceExportId)||!Array.isArray(value.operations)||value.operations.length<1||value.operations.length>MAX_APPLY_OPERATIONS)throw new ReviewApplyError("Hibás Apply Result vagy eltérő katalógusrevízió (1–10 művelet)." );
  const seen=new Set<string>();
  const operations=value.operations.map((raw:unknown):ApplyOperation=>{
    if(!object(raw)||typeof raw.poseId!=="string"||!raw.poseId||raw.poseId.length>512||seen.has(raw.poseId)||raw.slot!=="mannequin_angled"||typeof raw.checksum!=="string"||!/^[a-f0-9]{64}$/.test(raw.checksum))throw new ReviewApplyError("Hibás vagy ismételt elsődleges képslot.");
    seen.add(raw.poseId);
    const base={poseId:raw.poseId,slot:"mannequin_angled" as const,checksum:raw.checksum};
    if(raw.kind==="publish"&&exact(raw,"checksum|kind|poseId|slot"))return {...base,kind:"publish"};
    if(raw.kind==="scale"&&exact(raw,"checksum|kind|poseId|slot|transform")){
      try{return {...base,kind:"scale",transform:parseScaleTransform(raw.transform)};}catch{throw new ReviewApplyError("Érvénytelen léptékjavaslat.");}
    }
    throw new ReviewApplyError("Nem támogatott művelet vagy mező.");
  });
  return {schema:APPLY_SCHEMA,proposalOnly:true,sourceCatalogueRevision:revision,sourceExportId:value.sourceExportId,operations};
}

type Dependencies = {
  readCatalogue:()=>Promise<Snapshot>; readRawCatalogue:()=>Promise<Snapshot>; readRegistry:()=>Promise<ReviewRegistry>;
  readImage:(ref:string)=>Promise<Buffer>; render:(bytes:Buffer,transform?:ScaleTransform)=>Promise<Rendered>;
  validatePublication:(pose:Pose)=>string[]; saveImage:(pose:Pose,bytes:Buffer)=>Promise<string>;
  saveCatalogue:(poses:Pose[],revision:string)=>Promise<string>;
};
function same(a:Snapshot,b:Snapshot){return a.revision===b.revision&&JSON.stringify(a.poses)===JSON.stringify(b.poses);}

/** Prepare from canonical bytes + saved QA; no upload or writes on preview. */
async function prepare(value:unknown,deps:Dependencies){
  const source=structuredClone(await deps.readCatalogue()), raw=structuredClone(await deps.readRawCatalogue()), registry=structuredClone(await deps.readRegistry());
  if(raw.revision!==source.revision||!registry.version||!registry.draft||registry.draft.catalogueRevision!==source.revision)throw new ReviewApplyError("Az aktuális katalógushoz mentett QA szükséges. Frissítsd és ellenőrizd a döntéseket.");
  const result=parseApplyResult(value,source.revision), rows=reviewRows(source.poses), byKey=new Map(rows.map(r=>[r.key,r]));
  if(new Set(source.poses.map(p=>p.id)).size!==source.poses.length||new Set(raw.poses.map(p=>p.id)).size!==raw.poses.length)throw new ReviewApplyError("Ismételt katalógusazonosító.");
  const decisions=new Map(registry.draft.reviews.map(r=>[r.key,r]));
  const prepared=[] as {op:ApplyOperation;pose:Pose;ref:string;rendered:Rendered;item:ApplyPreviewItem}[];
  for(const op of result.operations){
    const key=JSON.stringify([op.poseId,op.slot]), row=byKey.get(key), qa=decisions.get(key);
    if(!row?.assetRef||!qa||qa.assetRef!==row.assetRef||qa.checksum!==op.checksum||qa.role!=="illustration")throw new ReviewApplyError(`Nem egyező vagy hiányzó mentett QA: ${op.poseId}.`);
    const pose=row.pose, ref=row.assetRef, rawPose=raw.poses.find(p=>p.id===pose.id);
    if(!rawPose||rawPose.mannequin_angled?.asset_ref!==ref||pose.status==="archived"||pose.content_status==="archived")throw new ReviewApplyError(`Nem módosítható ászana: ${op.poseId}.`);
    if(op.kind==="scale"){
      if(!["rescale","reposition"].includes(qa.action)||!qa.proposedTransform||JSON.stringify(qa.proposedTransform)!==JSON.stringify(op.transform)||[qa.qa.identity,qa.qa.style,qa.qa.anatomy].some(v=>v==="fail"||v==="pending")||qa.qa.technical==="fail")throw new ReviewApplyError(`A méretjavaslat nem egyezik a mentett QA-val, vagy más kritikus hiba van: ${op.poseId}.`);
    }else{
      if(reviewState(qa)!=="candidate"||!pose.validated||pose.content_status!=="verified"||pose.mannequin_angled.status!=="verified")throw new ReviewApplyError(`A publikáció feltételei nem teljesülnek: ${op.poseId}. Szakmai validálás, ellenőrzött tartalom és kép, öt QA-pass szükséges.`);
      if(!/^https:\/\//.test(ref))throw new ReviewApplyError(`Publikációhoz tartós, nyilvános képhivatkozás szükséges: ${op.poseId}.`);
      const problems=deps.validatePublication({...pose,status:"active",content_status:"published"});if(problems.length)throw new ReviewApplyError(`Adatlap nem publikálható: ${op.poseId}: ${problems.join(", ")}`);
    }
    const bytes=await deps.readImage(ref);
    if(hashBytes(bytes)!==op.checksum)throw new ReviewApplyError(`Megváltozott forráskép: ${op.poseId}.`);
    const rendered=await deps.render(bytes,op.kind==="scale"?op.transform:undefined);
    const item:ApplyPreviewItem={poseId:pose.id,name:pose.name_hu,kind:op.kind,publicChange:op.kind==="publish"||pose.status==="active"||pose.content_status==="published",originalPreview:rendered.originalPreview,margin:rendered.margin,outputHash:hashBytes(rendered.bytes),reviewWarnings:Object.entries(qa.qa).filter(([,v])=>v!=="pass").map(([k,v])=>`${k}: ${v}`),...(op.kind==="scale"?{correctedPreview:rendered.correctedPreview,transform:op.transform}:{})};
    prepared.push({op,pose,ref,rendered,item});
  }
  async function recheck(){
    if(!same(source,await deps.readCatalogue())||!same(raw,await deps.readRawCatalogue())||(await deps.readRegistry()).version!==registry.version)throw new ReviewApplyError("A katalógus vagy a QA közben megváltozott. Új előnézet szükséges.");
  }
  await recheck();
  const fingerprint=hashBytes(JSON.stringify({result,source,raw,registryVersion:registry.version,outputs:prepared.map(p=>p.item.outputHash)}));
  return {result,source,raw,prepared,fingerprint,recheck};
}
export async function previewReviewApply(value:unknown,deps:Dependencies):Promise<ApplyPreview>{
  const plan=await prepare(value,deps);return {fingerprint:plan.fingerprint,items:plan.prepared.map(p=>p.item)};
}
/** An explicit human confirmation is checked by the route. Recompute the entire
 * plan; one catalogue CAS, no QA inheritance, no source deletion or retry. */
export async function applyReviewResult(value:unknown,fingerprint:string,deps:Dependencies){
  const plan=await prepare(value,deps);
  if(plan.fingerprint!==fingerprint)throw new ReviewApplyError("Az előnézet már nem érvényes.");
  const next=plan.raw.poses.slice();
  for(const {op,pose,rendered,item} of plan.prepared){
    const index=next.findIndex(p=>p.id===pose.id), original=next[index];
    if(op.kind==="publish"){next[index]={...original,status:"active",content_status:"published"};continue;}
    const ref=await deps.saveImage(pose,rendered.bytes);
    if(ref===original.mannequin_angled.asset_ref||hashBytes(await deps.readImage(ref))!==item.outputHash)throw new Error("A feltöltött korrekció nem ellenőrizhető; a katalógus nem módosult.");
    // Preserve all existing editorial and publication flags. The QA registry
    // is deliberately untouched: its old ref/hash becomes inactive on reload.
    next[index]={...original,mannequin_angled:{...original.mannequin_angled,asset_ref:ref}};
  }
  // Re-read original bytes after uploads. No catalogue write if they changed.
  for(const p of plan.prepared)if(hashBytes(await deps.readImage(p.ref))!==p.op.checksum)throw new ReviewApplyError("A forráskép időközben megváltozott.");
  await plan.recheck();
  const revision=await deps.saveCatalogue(next,plan.raw.revision);
  return {revision,scaled:plan.prepared.filter(p=>p.op.kind==="scale").length,published:plan.prepared.filter(p=>p.op.kind==="publish").length};
}
