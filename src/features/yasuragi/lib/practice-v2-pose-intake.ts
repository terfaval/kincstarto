import { PoseSchema, type Pose } from "@/lib/yogiKnowledgeSchema";
import { validatePoseQuality } from "@/lib/yogiKnowledgeValidation";
import { assessNewPoseDraft } from "./practice-review";
import type { V2PoseProposalSource } from "./practice-v2-authoring-bridge";

export type V2PoseIntakeState = "ready" | "collision" | "invalid" | "unsafe";
export type V2PoseIntakeItem = {
  poseId: string; nameHu: string; nameEn: string; slug: string;
  state: V2PoseIntakeState; reasons: string[]; illustrationBrief: string;
};
export type V2PoseIntakeAssessment = { item: V2PoseIntakeItem; record: Pose | null };

/** Assessment is always performed against the CURRENT pose snapshot, never the U02 save-time list. */
export function assessV2PoseProposal(
  proposal: V2PoseProposalSource,
  library: readonly Pick<Pose, "id" | "slug">[],
  normalizeSlug: (value: string) => string,
): V2PoseIntakeAssessment {
  const parsed = PoseSchema.safeParse(proposal.record);
  const fallback = { poseId: proposal.poseId, nameHu: proposal.poseId, nameEn: "", slug: "",
    illustrationBrief: proposal.illustration.brief };
  if (!parsed.success) return { item: { ...fallback, state: "invalid", reasons: ["Az adatlap már nem felel meg az aktuális ászanasémának."] }, record: null };
  const pose = parsed.data;
  const itemBase = { ...fallback, nameHu: pose.name_hu, nameEn: pose.name_en, slug: pose.slug };
  const state = assessNewPoseDraft(proposal.poseId, pose, library, normalizeSlug);
  const front = pose.mannequin_front;
  const safeFront = !front || (front.status === "missing" && front.asset_ref === null);
  if (state === "unsafe_state" || !safeFront || pose.validated_by) {
    return { item: { ...itemBase, state: "unsafe", reasons: ["Csak képnélküli, nem validált draft ászana vehető át; a pózazonosítónak is egyeznie kell."] }, record: null };
  }
  if (state === "collision") {
    return { item: { ...itemBase, state: "collision", reasons: ["A pózazonosító vagy slug már szerepel az aktuális ászanatárban. Nem írunk felül meglévő rekordot."] }, record: null };
  }
  const quality = validatePoseQuality(pose);
  if (quality.hardErrors.length) {
    return { item: { ...itemBase, state: "invalid", reasons: ["Az adatlap szerkesztői ellenőrzése nem sikerült.", ...quality.hardErrors.slice(0, 8)] }, record: null };
  }
  return { item: { ...itemBase, state: "ready", reasons: quality.warnings.slice(0, 8), illustrationBrief: proposal.illustration.brief },
    record: { ...pose, slug: normalizeSlug(pose.slug) } };
}
