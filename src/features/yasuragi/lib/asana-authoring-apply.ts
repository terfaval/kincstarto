import type { Pose } from "@/lib/yogiKnowledgeSchema";
import { AsanaAuthoringError, type AsanaPreviewPlan, type AsanaProposalPreview } from "./asana-authoring.ts";

/** Selection and immutable staging only. The caller provides canonical schema/quality checks and a CAS commit. */
export function prepareAsanaResultApply(
  plan: AsanaPreviewPlan,
  catalogue: readonly Pose[],
  selectedPoseIds: unknown,
  normalizeSlug: (slug: string) => string,
  verifyUpdate: (pose: Pose) => string[],
  verifyProposal: (proposal: AsanaProposalPreview, current: readonly Pose[]) => { record: Pose | null; reasons: string[] },
): { poses: Pose[]; updated: string[]; created: string[] } {
  if (!Array.isArray(selectedPoseIds) || selectedPoseIds.length < 1 || selectedPoseIds.length > 48 ||
      selectedPoseIds.some((id) => typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(id)) ||
      new Set(selectedPoseIds).size !== selectedPoseIds.length) {
    throw new AsanaAuthoringError("Legalább egy, legfeljebb 48 különböző ászanaazonosítót válassz ki.");
  }
  const changeById = new Map(plan.changes.map((entry) => [entry.poseId, entry]));
  const proposalById = new Map(plan.proposals.map((entry) => [entry.poseId, entry]));
  const allowed = new Set([...changeById.keys(), ...proposalById.keys()]);
  if (selectedPoseIds.some((id) => !allowed.has(id))) {
    throw new AsanaAuthoringError("A kiválasztás változatlan vagy a Resultban nem szereplő ászanát tartalmaz.");
  }
  const next = [...catalogue];
  const updated: string[] = [];
  const created: string[] = [];
  for (const id of selectedPoseIds as string[]) {
    const edit = changeById.get(id);
    if (edit) {
      const errors = verifyUpdate(edit.after);
      if (errors.length) throw new AsanaAuthoringError(`Az ászana nem alkalmazható (${id}): ${errors.slice(0, 3).join(" | ")}`);
      const index = next.findIndex((pose) => pose.id === id);
      if (index < 0) throw new AsanaAuthoringError(`Hiányzó eredeti ászana: ${id}`);
      if (normalizeSlug(edit.after.slug) !== normalizeSlug(next[index].slug) || edit.after.id !== next[index].id)
        throw new AsanaAuthoringError(`Védett azonosító vagy slug változott: ${id}`);
      next[index] = edit.after;
      updated.push(id);
      continue;
    }
    const proposal = proposalById.get(id)!;
    const assessment = verifyProposal(proposal, next);
    if (!assessment.record || assessment.reasons.length) {
      throw new AsanaAuthoringError(`Az új ászana nem vehető át (${id}): ${assessment.reasons.slice(0, 3).join(" | ")}`);
    }
    if (assessment.record.id !== id || next.some((pose) => pose.id === id ||
        normalizeSlug(pose.slug) === normalizeSlug(assessment.record!.slug))) {
      throw new AsanaAuthoringError(`Új ászanaazonosító vagy slug ütközik: ${id}`);
    }
    next.push(assessment.record);
    created.push(id);
  }
  return { poses: next, updated, created };
}
