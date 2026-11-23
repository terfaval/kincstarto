/** Y1d-a: read-only editorial dependency gate. This module has NO publication capability. */
import { createHash } from "node:crypto";
import type { Pose } from "@/lib/yogiKnowledgeSchema";
import type { PosePreview } from "./practice-types";
import type { V2Practice } from "./practice-v2-types";
import type { V2ValidationReport } from "./practice-v2-validator";
import { publicPoseImageUrl } from "./practice-public-image.ts";

export type V2ReviewBlocker = { code: string; label: string; poseId?: string };
export type V2EditorialGate = {
  eligible: boolean;
  blockers: V2ReviewBlocker[];
  requiredPoseCount: number;
  optionalPoseCount: number;
  practiceId: string;
  version: string;
  librarySha256: string;
  publication: { eligible: false; blockers: string[] };
};

export type V2EditorialAttestations = {
  scriptReviewed: boolean;
  movementReviewed: boolean;
  previewChecked: boolean;
};
export const V2_REVIEW_FORMAT = "yasuragi.practice-v2-review.v1" as const;
export const v2AttestationsComplete = (value: V2EditorialAttestations): boolean =>
  value.scriptReviewed === true && value.movementReviewed === true && value.previewChecked === true;
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

/** Uses canonical live pose records, not client-submitted flags or image URLs. */
export function evaluateV2EditorialGate(
  script: V2Practice,
  report: V2ValidationReport,
  library: readonly Pose[],
  previews: Readonly<Record<string, PosePreview>>,
): V2EditorialGate {
  const blockers: V2ReviewBlocker[] = [];
  const block = (code: string, label: string, poseId?: string) => blockers.push({ code, label, ...(poseId ? { poseId } : {}) });
  if (!report.ok || report.practiceId !== script.practiceId || report.errors.length)
    block("STRUCTURE", "A v2 dokumentum szerkezeti ellenőrzése sikertelen.");
  if (report.availableRouteCount < 1 || report.previewImagesAvailable !== true)
    block("PREVIEW", "Minden elérhető ág lejátszásához szükséges pózképnek elérhetőnek kell lennie.");
  if (report.warnings.some(warning => warning.code === "UNKNOWN_EQUIPMENT"))
    block("EQUIPMENT", "Az élő eszközkatalógusban ismeretlen eszközhivatkozás szerepel.");
  const ids = [...new Set([...report.requiredPoseIds, ...report.optionalPoseIds])].sort();
  const byId = new Map(library.map(pose => [pose.id, pose]));
  const snapshot = ids.map(poseId => {
    const pose = byId.get(poseId);
    const image = pose?.mannequin_angled;
    const imageUrl = previews[poseId]?.imageUrl;
    const safeUrl = typeof imageUrl === "string" ? publicPoseImageUrl(imageUrl) : null;
    if (!pose) block("POSE_MISSING", `Hiányzó ászana: ${poseId}`, poseId);
    else if (pose.status !== "active" || pose.validated !== true ||
      (pose.content_status !== "verified" && pose.content_status !== "published") ||
      image?.status !== "verified" || !image.asset_ref)
      block("POSE_REVIEW", `Az ászana tartalmi, képi vagy szakmai jóváhagyása hiányzik: ${poseId}`, poseId);
    if (!safeUrl) block("PUBLIC_IMAGE", `A pózhoz nem áll rendelkezésre igazoltan publikus URL: ${poseId}`, poseId);
    return {
      poseId, recordSha256: pose ? hash(pose) : "", publicImageUrl: safeUrl ?? "",
    };
  });
  return {
    eligible: blockers.length === 0, blockers,
    requiredPoseCount: report.requiredPoseIds.length,
    optionalPoseCount: report.optionalPoseIds.length,
    practiceId: script.practiceId, version: script.version,
    librarySha256: hash(snapshot),
    // This is a deliberately hard-coded deny, not a feature flag.
    publication: { eligible: false, blockers: ["V2_PUBLIC_PLAYER_NOT_IMPLEMENTED", "V2_RELEASE_PIPELINE_DISABLED", "V2_COVER_PUBLIC_RESOLUTION_PENDING"] },
  };
}

export function v2ReviewReceiptCurrent(
  gate: V2EditorialGate,
  receipt: { scriptSha256: string; librarySha256: string } | null,
  currentScriptSha: string,
): boolean {
  return Boolean(gate.eligible && receipt && receipt.scriptSha256 === currentScriptSha && receipt.librarySha256 === gate.librarySha256);
}
