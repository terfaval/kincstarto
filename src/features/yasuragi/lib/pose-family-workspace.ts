import { buildPoseFamilyReview, parsePoseFamilyPilot, POSE_FAMILY_PILOT_FORMAT } from "./pose-families.ts";
import type { PoseFamilyPilot, PoseFamilyPose } from "./pose-families.ts";

export type PoseFamilyReview = ReturnType<typeof buildPoseFamilyReview>;

/** Strip resolved metadata; the editable document is always a proposal, never a pose payload. */
export function familyProposalFromReview(review: PoseFamilyReview): PoseFamilyPilot {
  if (review.format !== "yasuragi.pose-families.review.v1" || review.mode !== "review_only" || review.status !== "proposal_only" || review.saved !== false || review.runtimeAlternatives !== false) {
    throw new Error("Érvénytelen családellenőrzési válasz.");
  }
  return parsePoseFamilyPilot({
    format: POSE_FAMILY_PILOT_FORMAT, status: "proposal_only",
    sourceCatalogueRevision: review.sourceCatalogueRevision, sourceGeneratedAt: review.sourceGeneratedAt,
    families: review.families.map(({ familyId, labelHu, representativePoseId, rationaleHu, members }) => ({
      familyId, labelHu, representativePoseId, rationaleHu,
      members: members.map(({ poseId, differenceHu }) => ({ poseId, differenceHu })),
    })),
    relations: review.relations.map(({ fromPoseId, toPoseId, kind, rationaleHu }) => ({ fromPoseId, toPoseId, kind, rationaleHu })),
  });
}

export function assertFamilySnapshot(review: PoseFamilyReview, revision: string, rows: readonly PoseFamilyPose[]) {
  if (!revision || review.catalogueRevision !== revision) throw new Error("A két katalógusolvasás között változott az ászanatár. Frissítsd a nézetet.");
  const proposal = familyProposalFromReview(review);
  const resolved = buildPoseFamilyReview(proposal, rows, revision);
  if (JSON.stringify(resolved) !== JSON.stringify(review)) throw new Error("A családnézet és az ászanatár nem egyezik. Frissítsd a nézetet.");
  return proposal;
}

/** Preserve draft even while the user is entering required fields. Only final export parses it. */
export function newFamilyId(pilot: PoseFamilyPilot, seed: string) {
  const base = `family_${seed.replace(/^pose_/, "").toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/^_+/, "").slice(0, 48) || "new"}`;
  let candidate = base;
  let i = 2;
  while (pilot.families.some(f => f.familyId === candidate)) candidate = `${base}_${i++}`;
  return candidate;
}

export function exportFamilyProposal(draft: PoseFamilyPilot, rows: readonly PoseFamilyPose[], revision: string, now: string): PoseFamilyPilot {
  const candidate = parsePoseFamilyPilot({ ...draft, sourceCatalogueRevision: revision, sourceGeneratedAt: now });
  const review = buildPoseFamilyReview(candidate, rows, revision);
  if (!review.referencesValid) throw new Error("Feloldhatatlan pózhivatkozás van a javaslatban; ellenőrizd a tagokat és a kapcsolatokat.");
  return candidate;
}
