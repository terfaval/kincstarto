import "server-only";
import { readKclPoseImageAsset } from "./kclYasuragiImages.ts";
import { readApplyImage } from "../features/yasuragi/lib/asana-review-apply-images.ts";
import { ReviewApplyError } from "../features/yasuragi/lib/asana-review-apply.ts";

/** Local QA must not acquire remote masters or publish via legacy apply. */
export function assertKclReviewScaleOnly(result: unknown) {
  const ops = result && typeof result === "object" && "operations" in result ? result.operations : null;
  if (!Array.isArray(ops) || !ops.length || ops.some(op => !op || typeof op !== "object" || op.kind !== "scale")) {
    throw new ReviewApplyError("Helyi módban csak képkorrekció engedélyezett, a publikáció a Kiadáskezelő feladata.");
  }
}

export async function readKclReviewImage(ref: string) {
  const match = /^\/api\/admin\/kcl\/yasuragi\/image\/([a-f0-9]{64})\.(png|webp)$/.exec(ref);
  if (match) return readKclPoseImageAsset(match[1], match[2] as "png" | "webp");
  if (ref.startsWith("/yogi-images/")) return readApplyImage(ref);
  throw new ReviewApplyError("A távoli képet előbb ellenőrzötten a helyi munkatárba kell átvenni.");
}
