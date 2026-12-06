import type { Pose } from "@/lib/yogiKnowledgeSchema";
import { parseScaleTransform, type ScaleTransform } from "./asana-scale.ts";

export const DIMENSIONS = ["identity", "style", "anatomy", "scale", "technical"] as const;
export const VERDICTS = ["pending", "pass", "warning", "fail"] as const;
export const ACTIONS = ["pending", "keep", "rescale", "reposition", "clean_alpha", "refine_anatomy", "refine_identity", "refine_style", "regenerate", "create_missing", "manual_review"] as const;
export const ROLES = ["undecided", "illustration", "anatomy_reference"] as const;
export type Slot = "mannequin_angled" | "mannequin_front";
export type QA = Record<(typeof DIMENSIONS)[number], (typeof VERDICTS)[number]>;
export type Action = (typeof ACTIONS)[number];
export type Role = (typeof ROLES)[number];
export type ReviewRow = { key: string; poseId: string; slug: string; nameHu: string; nameEn: string; category: string; contentStatus: string; imageStatus: string; slot: Slot; assetRef: string | null; pose: Pose };
export type Review = { key: string; poseId: string; slot: Slot; assetRef: string | null; checksum: string | null; qa: QA; action: Action; role: Role; notes: string; sourceExportId?: string; proposedTransform?: ScaleTransform };
export type ReviewDraft = { schema: "yasuragi.asana-review.workspace-draft.v1"; proposalOnly: true; catalogueRevision: string; reviews: Review[] };
export function reviewRows(poses: readonly Pose[]): ReviewRow[] {
  return poses.flatMap(pose => (["mannequin_angled", "mannequin_front"] as const).filter(slot => slot === "mannequin_angled" || Boolean(pose[slot]?.asset_ref)).map(slot => ({
    key: JSON.stringify([pose.id, slot]), poseId: pose.id, slug: pose.slug, nameHu: pose.name_hu, nameEn: pose.name_en, category: pose.category,
    contentStatus: pose.content_status, imageStatus: pose[slot]?.status ?? "missing", slot, assetRef: pose[slot]?.asset_ref ?? null, pose,
  })));
}
export function blankReview(row: Pick<ReviewRow,"key"|"poseId"|"slot"|"assetRef">, checksum: string | null = null): Review {
  return { key: row.key, poseId: row.poseId, slot: row.slot, assetRef: row.assetRef, checksum, qa: {identity:"pending",style:"pending",anatomy:"pending",scale:"pending",technical:"pending"}, action:"pending", role:"undecided", notes:"" };
}
export function reviewState(review?: Review): "pending" | "needs_fix" | "reference" | "candidate" | "reviewed" {
  if (!review) return "pending";
  if (review.role === "anatomy_reference") return "reference";
  if (review.action !== "pending" && review.action !== "keep" && review.action !== "manual_review" || Object.values(review.qa).includes("fail")) return "needs_fix";
  if (review.role === "illustration" && review.action === "keep" && review.checksum && Object.values(review.qa).every(v=>v === "pass")) return "candidate";
  return review.action !== "pending" || review.role !== "undecided" || review.notes.trim() || Object.values(review.qa).some(v=>v !== "pending") ? "reviewed" : "pending";
}
function record(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
function oneOf<T extends string>(value: unknown, values: readonly T[]): value is T { return typeof value === "string" && values.some(v=>v === value); }
export function validateReview(value: unknown, row: Pick<ReviewRow,"key"|"poseId"|"slot"|"assetRef">): Review {
  if (!record(value) || value.key !== row.key || value.poseId !== row.poseId || value.slot !== row.slot || value.assetRef !== row.assetRef) throw new Error("A képslot vagy a képhivatkozás eltér.");
  const checksum = value.checksum;
  if (row.assetRef ? typeof checksum !== "string" || !/^[a-f0-9]{64}$/.test(checksum) : checksum !== null) throw new Error("Érvénytelen képellenőrzőösszeg.");
  const qa = value.qa;
  if (!record(qa) || !DIMENSIONS.every(k=>oneOf(qa[k], VERDICTS))) throw new Error("Érvénytelen QA állapot.");
  if (!oneOf(value.action, ACTIONS) || !oneOf(value.role, ROLES) || typeof value.notes !== "string" || value.notes.length > 4000) throw new Error("Érvénytelen felülvizsgálati döntés.");
  if (!row.assetRef && (value.role !== "undecided" || !["pending", "create_missing", "manual_review"].includes(value.action) || DIMENSIONS.some(k=>qa[k] !== "pending"))) throw new Error("Hiányzó képhez nem rendelhető vizuális QA.");
  if (row.assetRef && value.action === "create_missing") throw new Error("Meglévő képslot nem hiányzó kép.");
  const result:Review = { ...blankReview(row, checksum as string | null), qa: Object.fromEntries(DIMENSIONS.map(k=>[k,qa[k]])) as QA, action: value.action, role: value.role, notes: value.notes };
  if (value.sourceExportId !== undefined) {
    if(typeof value.sourceExportId!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value.sourceExportId))throw new Error("Érvénytelen exportazonosító.");
    result.sourceExportId=value.sourceExportId;
  }
  if (value.proposedTransform !== undefined) {
    if(!row.assetRef||value.role!=="illustration"||!(value.action==="rescale"||value.action==="reposition"))throw new Error("Léptékjavaslat csak illusztrációhoz és méret/pozíció korrekcióhoz tartozhat.");
    result.proposedTransform=parseScaleTransform(value.proposedTransform);
    if(value.action==="reposition"&&result.proposedTransform.scalePercent!==100)throw new Error("A pozíciókorrekció nem változtathat léptéket.");
  }
  return result;
}
export function parseReviewDraft(value: unknown, revision: string, rows: readonly ReviewRow[]): ReviewDraft {
  if (!record(value) || value.schema !== "yasuragi.asana-review.workspace-draft.v1" || value.proposalOnly !== true || value.catalogueRevision !== revision || !Array.isArray(value.reviews) || value.reviews.length > rows.length) throw new Error("Eltérő katalógusrevízió vagy érvénytelen review-tervezet.");
  const byKey = new Map(rows.map(row=>[row.key,row])); const seen = new Set<string>(); const reviews: Review[] = [];
  for (const raw of value.reviews) {
    if (!record(raw) || typeof raw.key !== "string" || seen.has(raw.key)) throw new Error("Ismételt vagy hibás képslot.");
    const row = byKey.get(raw.key); if (!row) throw new Error("A képslot már nem található.");
    seen.add(raw.key); reviews.push(validateReview(raw,row));
  }
  return {schema:"yasuragi.asana-review.workspace-draft.v1",proposalOnly:true,catalogueRevision:revision,reviews};
}
