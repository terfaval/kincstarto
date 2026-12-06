import { validateReview, type Review, type ReviewDraft, type ReviewRow, type Slot } from "./asana-review-workspace.ts";

export const QA_REGISTRY_ENDPOINT = "/api/admin/yasuragi/asanas/review-registry";
export const QA_REGISTRY_MAX_BYTES = 1_000_000;
export type ReviewRegistry = { version: string | null; savedAt: string | null; draft: ReviewDraft | null };
export type StaleReview = { review: Review; reason: "slot_removed" | "reference_changed" | "checksum_changed" | "unavailable" };
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));

// Parse historical v1 drafts independently of today's catalogue. Never use these
// records as active decisions until their exact slot, reference and bytes match.
export function parseHistoricalDraft(value: unknown): ReviewDraft {
  if (!isRecord(value) || value.schema !== "yasuragi.asana-review.workspace-draft.v1" || value.proposalOnly !== true || typeof value.catalogueRevision !== "string" || !value.catalogueRevision || value.catalogueRevision.length > 512 || !Array.isArray(value.reviews) || value.reviews.length > 1000) throw new Error("Érvénytelen QA-tervezet.");
  const seen = new Set<string>(); const reviews: Review[] = [];
  for (const raw of value.reviews) {
    if (!isRecord(raw) || typeof raw.poseId !== "string" || !raw.poseId || raw.poseId.length > 512 || (raw.slot !== "mannequin_angled" && raw.slot !== "mannequin_front") || (raw.assetRef !== null && (typeof raw.assetRef !== "string" || !raw.assetRef || raw.assetRef.length > 2048))) throw new Error("Érvénytelen történeti képslot.");
    const row = { key: JSON.stringify([raw.poseId,raw.slot]), poseId:raw.poseId, slot:raw.slot as Slot, assetRef:raw.assetRef as string|null };
    if (seen.has(row.key)) throw new Error("Ismételt képslot.");
    seen.add(row.key); reviews.push(validateReview(raw,row));
  }
  return {schema:"yasuragi.asana-review.workspace-draft.v1",proposalOnly:true,catalogueRevision:value.catalogueRevision,reviews};
}
export function makeReviewDraft(revision: string, reviews: readonly Review[]): ReviewDraft {
  return {schema:"yasuragi.asana-review.workspace-draft.v1",proposalOnly:true,catalogueRevision:revision,reviews:[...reviews]};
}
export async function reconcileReviews(draft: ReviewDraft, rows: readonly ReviewRow[], hash: (row: ReviewRow)=>Promise<string|null>, signal?: AbortSignal) {
  const byKey = new Map(rows.map(row=>[row.key,row])); const active: Review[]=[]; const stale: StaleReview[]=[];
  // Bounded sequential reads; a failure is not proof of changed image bytes.
  for (const review of draft.reviews) {
    signal?.throwIfAborted(); const row=byKey.get(review.key);
    if (!row) {stale.push({review,reason:"slot_removed"});continue;}
    if (row.assetRef !== review.assetRef) {stale.push({review,reason:"reference_changed"});continue;}
    if (row.assetRef) {
      let actual: string|null;
      try {actual=await hash(row);} catch {signal?.throwIfAborted();actual=null;}
      signal?.throwIfAborted();
      if (!actual) {stale.push({review,reason:"unavailable"});continue;}
      if (actual!==review.checksum) {stale.push({review,reason:"checksum_changed"});continue;}
    }
    active.push(validateReview(review,row));
  }
  return {active,stale};
}
export function parseRegistry(value: unknown): ReviewRegistry {
  if (!isRecord(value) || (value.version !== null && (typeof value.version !== "string" || !value.version || value.version.length>512)) || (value.savedAt !== null && (typeof value.savedAt !== "string" || !Number.isFinite(Date.parse(value.savedAt))))) throw new Error("Érvénytelen mentett QA-válasz.");
  if (value.version===null) {if(value.draft!==null||value.savedAt!==null)throw new Error("Érvénytelen üres QA-tároló.");return {version:null,savedAt:null,draft:null};}
  if (typeof value.savedAt!=="string") throw new Error("Hiányzó mentési időpont.");
  return {version:value.version as string,savedAt:value.savedAt,draft:parseHistoricalDraft(value.draft)};
}
export async function readReviewRegistry(signal: AbortSignal): Promise<ReviewRegistry> {
  const res=await fetch(QA_REGISTRY_ENDPOINT,{cache:"no-store",credentials:"same-origin",signal});
  if(!res.ok)throw new Error("A mentett QA nem olvasható; nincs automatikus üres visszaállítás.");
  return parseRegistry(await res.json());
}
export async function writeReviewRegistry(version:string|null,draft:ReviewDraft,signal:AbortSignal):Promise<ReviewRegistry> {
  const res=await fetch(QA_REGISTRY_ENDPOINT,{method:"POST",cache:"no-store",credentials:"same-origin",signal,headers:{"Content-Type":"application/json"},body:JSON.stringify({expectedVersion:version,draft})});
  if(!res.ok){const body=await res.json().catch(()=>null);throw new Error(typeof body?.error==="string"?body.error:"A QA-mentés nem igazolható. Frissítsd a nézetet.");}
  return parseRegistry(await res.json());
}
