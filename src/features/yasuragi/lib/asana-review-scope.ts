/** A targeted view cannot accidentally import another pose or overwrite a full QA draft.
 * This is a UI task boundary, not a signed export ledger. Native server guards remain authoritative. */
export function assertReviewTarget(targetPoseId: string, value: unknown, kind: "review" | "apply" | "draft") {
  if (!targetPoseId) return;
  if (kind === "draft") throw new Error("Teljes QA-tervezetet csak a teljes katalógus nézetében tölthetsz vissza.");
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Érvénytelen képi Result.");
  const source = value as Record<string, unknown>;
  const items = source[kind === "review" ? "reviews" : "operations"];
  if (!Array.isArray(items) || !items.length || items.some(item => !item || typeof item !== "object" || item.poseId !== targetPoseId)) {
    throw new Error("A Result nem kizárólag a kijelölt ászanához tartozik.");
  }
}
