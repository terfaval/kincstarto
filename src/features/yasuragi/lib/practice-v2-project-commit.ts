import { createHash } from "node:crypto";
import type { V2AuthoringBaseline } from "./practice-v2-authoring-project.ts";
import type { V2PoseProposalSource } from "./practice-v2-authoring-bridge.ts";

export type U04PoseState = "received" | "missing" | "collision" | "invalid";
export type U04PoseItem = { poseId: string; name: string; state: U04PoseState };
export type U04Assessment = {
  ready: boolean;
  proposals: U04PoseItem[];
  missingRequiredIds: string[];
  missingOptionalIds: string[];
  issues: string[];
};
export type U04DraftIdentity = { draftId: string; sha256: string } | null;

/** Pure, strict intake check: U03 drafts count as received, NOT published or illustrated. */
export function assessV2ProjectDraftIntake(
  proposals: readonly V2PoseProposalSource[],
  library: readonly { id: string; slug: string; name_hu: string }[],
  requiredIds: readonly string[], optionalIds: readonly string[],
  normalizeSlug: (slug: string) => string,
): U04Assessment {
  const byId = new Map(library.map(pose => [pose.id, pose]));
  const usedSlug = new Map(library.map(pose => [normalizeSlug(pose.slug), pose.id]));
  const issues: string[] = [];
  const statuses: U04PoseItem[] = [];
  for (const proposal of proposals) {
    const candidate = proposal.record as { slug?: unknown; name_hu?: unknown } | null;
    const slug = candidate && typeof candidate.slug === "string" ? normalizeSlug(candidate.slug) : "";
    const pose = byId.get(proposal.poseId);
    const differentId = Boolean(slug && usedSlug.has(slug) && usedSlug.get(slug) !== proposal.poseId);
    const state: U04PoseState = !slug ? "invalid" : pose
      ? normalizeSlug(pose.slug) === slug && !differentId ? "received" : "collision"
      : differentId ? "collision" : "missing";
    statuses.push({ poseId: proposal.poseId, name: pose?.name_hu ?? (typeof candidate?.name_hu === "string" ? candidate.name_hu : proposal.poseId), state });
    if (state !== "received") issues.push(`A(z) ${proposal.poseId} ászanajavaslat ${state === "missing" ? "még nincs átvéve" : "ütközik vagy érvénytelen"}.`);
  }
  const missingRequiredIds = requiredIds.filter(id => !byId.has(id));
  const missingOptionalIds = optionalIds.filter(id => !byId.has(id));
  if (missingRequiredIds.length) issues.push(`${missingRequiredIds.length} kötelező ászana hiányzik az ászanatárból.`);
  return { ready: issues.length === 0, proposals: statuses, missingRequiredIds, missingOptionalIds, issues };
}

/** Detect mismatched/old baseline without ever editing the saved original version. */
export function checkU04Baseline(baseline: V2AuthoringBaseline | null, newest: U04DraftIdentity, practiceIdMatches: boolean): string | null {
  if (!baseline && newest) return "Ehhez a gyakorláshoz már létezik tervezet. Új GPT projektet kell készíteni a legfrissebb alapverzióval.";
  if (baseline && !newest) return "A GPT projekt alapverziója nem található a tervezettárban.";
  if (baseline && newest && (baseline.draftId !== newest.draftId || baseline.sha256 !== newest.sha256))
    return "Az alapverzió azóta megváltozott. A projekt mentése helyett készíts új GPT csomagot a legfrissebb változattal.";
  if (baseline && !practiceIdMatches) return "Az alapverzió másik gyakorláshoz tartozik.";
  return null;
}

/** Short-lived optimistic review guard; re-evaluated against storage and catalogue on POST. */
export function u04ReviewFingerprint(input: { projectSha256: string; catalogueRevision: string; latest: U04DraftIdentity; practiceSha256: string; assessment: U04Assessment }): string {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}
