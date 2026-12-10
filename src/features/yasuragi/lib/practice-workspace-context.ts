import type { V2Practice } from "./practice-v2-types";
import type { V2ValidationReport } from "./practice-v2-validator";

const DRAFT_ID = /^\d{13}-[a-f0-9-]{36}\.json$/;
const POSE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
export function validPracticeReturn(value: unknown): string | null {
  return typeof value === "string" && DRAFT_ID.test(value) ? value : null;
}
export function practiceWorkspaceHref(draftId: string): string {
  const valid = validPracticeReturn(draftId);
  return valid ? `/admin/yasuragi/practices/v2?draft=${encodeURIComponent(valid)}` : "/admin/yasuragi/practices/v2";
}
export function asanaWorkspaceHref(poseId: string, draftId?: string | null, view?: string): string {
  const query = new URLSearchParams();
  if (POSE_ID.test(poseId)) query.set("pose", poseId);
  if (validPracticeReturn(draftId)) query.set("returnDraft", draftId!);
  if (view && ["review", "families", "images", "legacy"].includes(view)) query.set("view", view);
  return `/admin/yasuragi/asanas${query.size ? `?${query}` : ""}`;
}
export function equipmentWorkspaceHref(key: string, draftId: string): string {
  const query = new URLSearchParams({ equipment: key });
  if (validPracticeReturn(draftId)) query.set("returnDraft", draftId);
  return `/admin/yasuragi/equipment?${query}`;
}
/** An explicitly requested missing record must never fall back to another record. */
export function retainAsanaSelection(current: string, ids: readonly string[], initialPoseId: string): string {
  return current || initialPoseId || ids[0] || "";
}
/** Display only: the native report, not this list, decides playable paths. */
export function practiceDependencyRows(script: V2Practice, report: Pick<V2ValidationReport, "requiredPoseIds" | "optionalPoseIds">) {
  const required = new Set(report.requiredPoseIds);
  const optional = new Set(report.optionalPoseIds);
  const referenced = new Set([...required, ...optional]);
  const addOption = (option: { imagePoseId: string; requiresPoseIds?: string[] }) => {
    referenced.add(option.imagePoseId); option.requiresPoseIds?.forEach(id => referenced.add(id));
  };
  if (script.entry.type === "prestart_choice") script.entry.options.forEach(addOption);
  const equipment = new Set(script.catalogue.equipmentKeys ?? []);
  for (const node of script.nodes) {
    if (node.type === "choice") { node.options.forEach(addOption); continue; }
    if (node.type === "hold") { referenced.add(node.poseId); node.alternatives?.forEach(id => referenced.add(id)); }
    else { node.poseIds.forEach(id => referenced.add(id)); node.substitutions?.forEach(item => item.poseIds.forEach(id => referenced.add(id))); }
    if (node.timing.mode === "self_paced") node.timing.exit.steps?.forEach(step => step.poseIds.forEach(id => referenced.add(id)));
    node.guidance.equipment?.forEach(item => equipment.add(item.catalogKey));
  }
  const featured = new Set(script.catalogue.featuredPoseIds ?? []);
  featured.forEach(id => referenced.add(id));
  return { poses: [...referenced].map(id => ({ id, role: required.has(id) ? "required" as const : optional.has(id) ? "alternative" as const : featured.has(id) ? "featured" as const : "future" as const })), equipment: [...equipment].sort((a,b) => a.localeCompare(b,"hu")) };
}
