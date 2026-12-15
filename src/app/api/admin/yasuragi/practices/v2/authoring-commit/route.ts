import { createHash } from "node:crypto";
import { verifyYasuragiPracticeTask, PracticeTaskConflict } from "@/lib/kclYasuragiAuthoring";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { getYogiKnowledgeStore, normalizeSlug } from "@/lib/yogiKnowledgeStore";
import { PoseSchema } from "@/lib/yogiKnowledgeSchema";
import { ALLOWED_PROPS } from "@/lib/yogiPropCatalog";
import { buildYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import { readV2AuthoringProject } from "@/features/yasuragi/lib/practice-v2-authoring-project-store";
import { V2_AUTHORING_PROJECT_ID } from "@/features/yasuragi/lib/practice-v2-authoring-project";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";
import { listPracticeV2Drafts, readPracticeV2Draft, savePracticeV2Draft, type PracticeV2DraftSummary } from "@/features/yasuragi/lib/practice-v2-draft-store";
import { cloudDraftsEnabled } from "@/features/yasuragi/lib/kcl02-cloud-drafts";
import { assessV2ProjectDraftIntake, checkU04Baseline, u04ReviewFingerprint } from "@/features/yasuragi/lib/practice-v2-project-commit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HEADERS = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: HEADERS });
const SHA = /^[a-f0-9]{64}$/;
const MAX_BYTES = 2048;
const MAX_HISTORY_PAGES = 40;

/** Complete bounded history; never assume an initial page is the latest. */
async function latestForPractice(practiceId: string): Promise<PracticeV2DraftSummary | null> {
  let cursor: string | null = null;
  let latest: PracticeV2DraftSummary | null = null;
  const seen = new Set<string>();
  for (let index = 0; index < MAX_HISTORY_PAGES; index++) {
    const page = await listPracticeV2Drafts(cursor);
    for (const item of page.items) if (item.practiceId === practiceId && (!latest || item.draftId > latest.draftId)) latest = item;
    if (!page.hasMore) return latest;
    if (!page.nextCursor || seen.has(page.nextCursor)) throw new Error("Nem teljes a v2 tervezetelőzmények listája.");
    seen.add(page.nextCursor);
    cursor = page.nextCursor;
  }
  throw new Error("Túl sok privát tervezet: a legújabb verzió nem igazolható.");
}

/** Always use the immutable stored U02 project, never a client-supplied practice body. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  if (cloudDraftsEnabled()) return reply({ error: "Online projektátvétel nem támogatott." }, 403);
  const contentLength = request.headers.get("content-length");
  if (contentLength && (!Number.isFinite(Number(contentLength)) || Number(contentLength) > MAX_BYTES)) return reply({ error: "Túl nagy kérés." }, 413);
  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_BYTES) return reply({ error: "Túl nagy kérés." }, 413);
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return reply({ error: "Hibás JSON-kérés." }, 400);
    body = parsed as Record<string, unknown>;
  } catch { return reply({ error: "Hibás JSON-kérés." }, 400); }
  if (typeof body.projectId !== "string" || !V2_AUTHORING_PROJECT_ID.test(body.projectId) ||
      typeof body.projectSha256 !== "string" || !SHA.test(body.projectSha256) ||
      (body.action !== "review" && body.action !== "save") ||
      Object.keys(body).some(key => !["action", "projectId", "projectSha256", "reviewSha256", "confirm"].includes(key)) ||
      (body.action === "review" && (body.reviewSha256 !== undefined || body.confirm !== undefined)) ||
      (body.action === "save" && (typeof body.reviewSha256 !== "string" || !SHA.test(body.reviewSha256) || body.confirm !== true)))
    return reply({ error: "Érvénytelen projekt-, ellenőrzési vagy megerősítési kérés." }, 400);
  try {
    const project = await readV2AuthoringProject(body.projectId);
    if (!project) return reply({ error: "A GPT projekt nem található." }, 404);
    if (project.sha256 !== body.projectSha256) return reply({ error: "A GPT projekt ellenőrzőösszege eltér." }, 409);
    const { poses, revision } = await getYogiKnowledgeStore().readPoseSnapshot();
    if (!project.source.poseProposals.every(item => PoseSchema.safeParse(item.record).success))
      return reply({ error: "A GPT projekt egyik pózadata nem felel meg az aktuális sémának." }, 422);
    const previews = buildYasuragiPosePreviews(poses);
    const { script, report } = inspectPracticeV2(project.source.practice, { poses: previews, equipmentKeys: ALLOWED_PROPS });
    if (!script || !report.ok) return reply({ error: "A GPT projekt gyakorlása már nem felel meg a v2 szerződésnek.", issues: report.errors }, 422);
    if (project.taskBinding) await verifyYasuragiPracticeTask(project.taskBinding.taskId, script.practiceId, project.baseline?.draftId, project.taskBinding);
    const assessment = assessV2ProjectDraftIntake(project.source.poseProposals, poses, report.requiredPoseIds, report.optionalPoseIds, normalizeSlug);
    const newest = await latestForPractice(script.practiceId);
    const baselineRecord = project.baseline ? await readPracticeV2Draft(project.baseline.draftId) : null;
    const baselineError = checkU04Baseline(project.baseline, newest ? { draftId: newest.draftId, sha256: newest.sha256 } : null,
      project.baseline ? baselineRecord?.script.practiceId === script.practiceId : true);
    if (baselineError) { assessment.issues.push(baselineError); assessment.ready = false; }
    const practiceSha256 = createHash("sha256").update(JSON.stringify(script)).digest("hex");
    if (newest && newest.sha256 === practiceSha256) {
      assessment.issues.push("A gyakorlás azonos a legutóbbi mentett v2 tervezettel. Új példány nem szükséges.");
      assessment.ready = false;
    }
    const reviewSha256 = u04ReviewFingerprint({ projectSha256: project.sha256, catalogueRevision: revision,
      latest: newest ? { draftId: newest.draftId, sha256: newest.sha256 } : null, practiceSha256, assessment });
    const review = { ready: assessment.ready, issues: assessment.issues, proposals: assessment.proposals,
      missingRequiredIds: assessment.missingRequiredIds, missingOptionalIds: assessment.missingOptionalIds,
      baselineDraftId: project.baseline?.draftId ?? null, newestDraftId: newest?.draftId ?? null,
      practiceId: script.practiceId, practiceTitle: script.title, practiceVersion: script.version,
      nodeCount: report.nodeCount, imagePreviewAvailable: report.previewImagesAvailable === true, reviewSha256 };
    if (body.action === "review") return reply({ ok: true, review, publication: "not_supported" });
    if (reviewSha256 !== body.reviewSha256) return reply({ error: "Az ászanatár vagy a tervezetállapot megváltozott. Futtasd újra az ellenőrzést." }, 409);
    if (!assessment.ready) return reply({ error: "A GPT projekt még nem menthető gyakorlásverzióként.", issues: assessment.issues }, 422);
    if (project.taskBinding) await verifyYasuragiPracticeTask(project.taskBinding.taskId, script.practiceId, project.baseline?.draftId, project.taskBinding);
    const saved = await savePracticeV2Draft(script);
    return reply({ ok: true, draftId: saved.draftId, sha256: saved.sha256, createdAt: saved.createdAt,
      projectId: project.projectId, publication: "not_supported" }, 201);
  } catch (cause) {
    if (cause instanceof PracticeTaskConflict) return reply({ error: cause.message }, 409);
    console.error("[Yasuragi U04]", process.env.NODE_ENV === "production" ? "failed" : cause);
    if (cause instanceof Error && /Ne ismételd automatikusan|visszaellenőrzése sikertelen/.test(cause.message))
      return reply({ error: "A mentés kimenetele bizonytalan. Ellenőrizd a tervezetlistát; ne ismételd automatikusan." }, 502);
    return reply({ error: "A privát GPT projekt vagy az aktuális ászanatár nem ellenőrizhető. Mentés nem indult." }, 503);
  }
}
