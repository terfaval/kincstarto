import { verifyAsanaTask } from "@/lib/kclAsanaTasks";
/** U07c: one guarded CAS commit for selected GPT editorial edits and new draft asanas. */
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { cloudDraftsEnabled } from "@/features/yasuragi/lib/kcl02-cloud-drafts";
import { getYogiKnowledgeStore, normalizeSlug } from "@/lib/yogiKnowledgeStore";
import { PoseSchema } from "@/lib/yogiKnowledgeSchema";
import { PoseRevisionConflict } from "@/lib/yogiPoseConcurrency";
import { validatePoseQuality } from "@/lib/yogiKnowledgeValidation";
import { AsanaAuthoringError, planAsanaResult } from "@/features/yasuragi/lib/asana-authoring";
import { prepareAsanaResultApply } from "@/features/yasuragi/lib/asana-authoring-apply";
import { assessV2PoseProposal } from "@/features/yasuragi/lib/practice-v2-pose-intake";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HEADERS = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
const reply = (value: unknown, status = 200) => NextResponse.json(value, { status, headers: HEADERS });
const MAX_BYTES = 550_000; // Result max 500KB plus bounded selection envelope.

export async function POST(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  if (cloudDraftsEnabled()) return reply({ error: "Online ászanaírás nem támogatott." }, 403);
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return reply({ error: "A kérés túl nagy." }, 413);
  let payload: unknown;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_BYTES) return reply({ error: "A kérés túl nagy." }, 413);
    payload = JSON.parse(raw) as unknown;
  } catch { return reply({ error: "Érvénytelen JSON." }, 400); }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return reply({ error: "Hibás kérés." }, 400);
  const body = payload as Record<string, unknown>;
  if (Object.keys(body).sort().join("|") !== "confirm|expectedRevision|result|selectedPoseIds" ||
      body.confirm !== true || typeof body.expectedRevision !== "string" ||
      body.expectedRevision.length < 1 || body.expectedRevision.length > 256) {
    return reply({ error: "Kifejezett megerősítés és érvényes ászanatári revízió szükséges." }, 400);
  }
  // Rebuild the complete plan against the current store. Never trust a browser preview or candidate Pose.
  try {
    const store = getYogiKnowledgeStore();
    const { poses, revision } = await store.readPoseSnapshot();
    if (revision !== body.expectedRevision) return reply({ error: "Az ászanatár közben megváltozott. Új előellenőrzés szükséges.", error_code: "POSE_REVISION_CONFLICT" }, 409);
    const plan = planAsanaResult(body.result, poses, revision);
    await verifyAsanaTask(request.headers.get("X-KCL-Asana-Task"), body.result, revision);
    const staged = prepareAsanaResultApply(plan, poses, body.selectedPoseIds, normalizeSlug,
      (candidate) => {
        const parsed = PoseSchema.safeParse(candidate);
        if (!parsed.success) return ["A módosított adatlap nem felel meg a PoseSchema szerződésnek."];
        return validatePoseQuality(parsed.data).hardErrors;
      },
      (proposal, current) => {
        const assessment = assessV2PoseProposal(proposal, current, normalizeSlug);
        return { record: assessment.item.state === "ready" ? assessment.record : null,
          reasons: assessment.item.state === "ready" ? [] : assessment.item.reasons };
      });
    // Entire catalogue committed once; a conflict cannot partially apply the Result.
    const savedRevision = await store.savePoses(staged.poses, revision);
    return reply({ ok: true, revision: savedRevision, updated: staged.updated, created: staged.created,
      approval: "unchanged", images: "unchanged", publication: "not_supported" });
  } catch (error) {
    if (error instanceof AsanaAuthoringError) {
      const stale = /revíziója megváltozott/.test(error.message);
      return reply({ error: error.message }, stale ? 409 : 422);
    }
    if (error instanceof PoseRevisionConflict) return reply({ error: "Revízióütközés: frissítsd az ászanatárat, és ellenőrizd újra az eredményt.", error_code: "POSE_REVISION_CONFLICT" }, 409);
    console.error("[yasuragi-asana-authoring-apply]", process.env.NODE_ENV === "production" ? "failed" : error);
    return reply({ error: "A mentés eredménye nem igazolható. Ellenőrizd a katalógust, mielőtt újra próbálod." }, 503);
  }
}
