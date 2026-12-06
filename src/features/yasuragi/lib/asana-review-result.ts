import { parseReviewDraft, type Review, type ReviewRow } from "./asana-review-workspace.ts";

export const RESULT_SCHEMA = "yasuragi.asana-review.result.v1";
export const MAX_RESULT_BYTES = 5 * 1024 * 1024;
export type ReviewResult = {schema:typeof RESULT_SCHEMA; proposalOnly:true; sourceExportId:string; sourceCatalogueRevision:string; reviews:Review[]};
export function isRecord(value:unknown):value is Record<string,unknown>{return typeof value==="object"&&value!==null&&!Array.isArray(value);}

/** External results never control refs or publication. Canonical row + current bytes decide identity. */
export function parseReviewResult(value:unknown,revision:string,rows:readonly ReviewRow[]):ReviewResult {
  if(!isRecord(value)||value.schema!==RESULT_SCHEMA||value.proposalOnly!==true||typeof value.sourceExportId!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value.sourceExportId)||value.sourceCatalogueRevision!==revision||!Array.isArray(value.reviews)||value.reviews.length===0||value.reviews.length>rows.length)throw new Error("Érvénytelen Result vagy eltérő katalógusrevízió.");
  if(Object.keys(value).some(k=>!["schema","proposalOnly","sourceExportId","sourceCatalogueRevision","reviews"].includes(k)))throw new Error("Nem támogatott Result mező. Csak review-javaslatok importálhatók.");
  const exportId=value.sourceExportId;
  const byKey=new Map(rows.map(row=>[row.key,row]));
  const entries=value.reviews.map((raw:unknown)=>{
    if(!isRecord(raw)||typeof raw.poseId!=="string"||typeof raw.slot!=="string")throw new Error("Hibás Result képslot.");
    if(Object.keys(raw).some(k=>!["poseId","slot","assetRef","checksum","qa","action","role","notes","proposedTransform"].includes(k)))throw new Error("Nem támogatott review mező. Képcsere és publikáció nem importálható.");
    const key=JSON.stringify([raw.poseId,raw.slot]),row=byKey.get(key);
    if(!row)throw new Error("Ismeretlen Result képslot.");
    if("assetRef" in raw && raw.assetRef!==row.assetRef)throw new Error("Eltérő képhivatkozás.");
    return {key,poseId:row.poseId,slot:row.slot,assetRef:row.assetRef,checksum:raw.checksum,qa:raw.qa,action:raw.action,role:raw.role,notes:raw.notes,sourceExportId:exportId,...("proposedTransform" in raw?{proposedTransform:raw.proposedTransform}:{})};
  });
  const draft=parseReviewDraft({schema:"yasuragi.asana-review.workspace-draft.v1",proposalOnly:true,catalogueRevision:revision,reviews:entries},revision,rows);
  return {schema:RESULT_SCHEMA,proposalOnly:true,sourceExportId:exportId,sourceCatalogueRevision:revision,reviews:draft.reviews};
}

export function mergeReviewResult(existing:Readonly<Record<string,Review>>,result:ReviewResult,replace:boolean){
  const next={...existing};let added=0,replaced=0,skipped=0;
  for(const entry of result.reviews){if(Object.hasOwn(next,entry.key)){if(!replace){skipped++;continue;}replaced++;}else added++;next[entry.key]=entry;}
  return {reviews:next,added,replaced,skipped};
}

type Source<T>={revision:string;poses:T[]};
/** Both preview and explicit merge recheck all imported image bytes and the canonical snapshot. */
export async function verifyResultSource<T>(result:ReviewResult,source:Source<T>,getSnapshot:()=>Promise<Source<T>>,getHash:(ref:string)=>Promise<string>,signal?:AbortSignal){
  const check=async()=>{signal?.throwIfAborted();const fresh=await getSnapshot();if(fresh.revision!==source.revision||JSON.stringify(fresh.poses)!==JSON.stringify(source.poses)||result.sourceCatalogueRevision!==source.revision)throw new Error("A katalógus megváltozott. Új export szükséges.");};
  await check();
  for(const entry of result.reviews){signal?.throwIfAborted();if(entry.assetRef&&await getHash(entry.assetRef)!==entry.checksum)throw new Error(`Megváltozott vagy elérhetetlen kép: ${entry.poseId} / ${entry.slot}.`);}
  await check();signal?.throwIfAborted();
}
