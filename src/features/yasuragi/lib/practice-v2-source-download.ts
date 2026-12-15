import { createHash } from "node:crypto";
import type { SavedPracticeV2Draft } from "./practice-v2-draft-store";

// Match the existing workshop file input limit, measured in UTF-8 bytes.
export const MAX_V2_SOURCE_DOWNLOAD_BYTES = 500_000;
const DRAFT_ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;

/** Read-only portable authoring source, not a transfer receipt or public release. */
export function createV2DraftSourceDownload(draft: Pick<SavedPracticeV2Draft, "draftId" | "sha256" | "script">):
  { ok: true; filename: string; body: string } | { ok: false; reason: "too_large" } {
  if (!DRAFT_ID.test(draft.draftId)) throw new Error("Invalid v2 draft identity");
  // Use exactly the same serialization as the immutable native draft hash.
  const body = JSON.stringify(draft.script);
  if (createHash("sha256").update(body, "utf8").digest("hex") !== draft.sha256)
    throw new Error("V2 draft source hash mismatch");
  if (Buffer.byteLength(body, "utf8") > MAX_V2_SOURCE_DOWNLOAD_BYTES)
    return { ok: false, reason: "too_large" };
  return { ok: true, filename: `yasuragi-practice-${draft.draftId}`, body };
}
