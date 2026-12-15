import { verifyYasuragiPracticeTask, readYasuragiTaskBinding, PracticeTaskConflict } from "@/lib/kclYasuragiAuthoring";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { getYogiKnowledgeStore, normalizeSlug } from "@/lib/yogiKnowledgeStore";
import { PoseSchema } from "@/lib/yogiKnowledgeSchema";
import { validatePoseQuality } from "@/lib/yogiKnowledgeValidation";
import { ALLOWED_PROPS } from "@/lib/yogiPropCatalog";
import { buildYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";
import { parseV2AuthoringSource, compareV2PracticeVersions, type V2AuthoringSource } from "@/features/yasuragi/lib/practice-v2-authoring-bridge";
import { readPracticeV2Draft } from "@/features/yasuragi/lib/practice-v2-draft-store";
import { createSavedV2AuthoringProject, V2_AUTHORING_PROJECT_ID, V2_AUTHORING_BASELINE_ID,
  type V2AuthoringBaseline } from "@/features/yasuragi/lib/practice-v2-authoring-project";
import { listV2AuthoringProjects, readV2AuthoringProject, saveV2AuthoringProject,
  V2ProjectCollision, V2ProjectUncertainSave } from "@/features/yasuragi/lib/practice-v2-authoring-project-store";
import { HistoryCursorError } from "@/features/yasuragi/lib/practice-history";
import { cloudDraftsEnabled } from "@/features/yasuragi/lib/kcl02-cloud-drafts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const PRIVATE = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
const respond = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: PRIVATE });
const MAX_BYTES = 600_000;

/** Admin-only private project history, never the public pose catalogue. */
export async function GET(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  if (cloudDraftsEnabled()) return respond({ error: "Online projektmentés nem támogatott." }, 404);
  const url = new URL(request.url);
  if ([...url.searchParams.keys()].some(key => key !== "project" && key !== "cursor") ||
      (url.searchParams.has("project") && url.searchParams.has("cursor"))) return respond({ error: "Érvénytelen lista- vagy projektkérés." }, 400);
  const projectId = url.searchParams.get("project");
  try {
    if (projectId !== null) {
      if (!V2_AUTHORING_PROJECT_ID.test(projectId)) return respond({ error: "Érvénytelen projektazonosító." }, 400);
      const project = await readV2AuthoringProject(projectId);
      if (!project) return respond({ error: "A privát GPT projekt nem található." }, 404);
      return respond({ ok: true, project, task: project.taskBinding ? await readYasuragiTaskBinding(project.taskBinding) : null, publication: "not_supported" });
    }
    return respond({ ok: true, ...await listV2AuthoringProjects(url.searchParams.get("cursor")), publication: "not_supported" });
  } catch (cause) {
    if (cause instanceof HistoryCursorError) return respond({ error: "Érvénytelen lapozási kurzor." }, 400);
    console.error("[Yasuragi U02] read", process.env.NODE_ENV === "production" ? "failed" : cause);
    return respond({ error: "A privát GPT-projektek most nem olvashatók." }, 503);
  }
}

/** Single append-only save of a whole package. No draft, pose, approval or publication writes. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  if (cloudDraftsEnabled()) return respond({ error: "Online projektmentés nem támogatott." }, 403);
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return respond({ error: "Túl nagy GPT csomag." }, 413);
  let payload: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_BYTES) return respond({ error: "Túl nagy GPT csomag." }, 413);
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return respond({ error: "Hibás JSON." }, 400);
    payload = parsed as Record<string, unknown>;
  } catch { return respond({ error: "Hibás JSON." }, 400); }
  if (Object.keys(payload).some(key => key !== "source" && key !== "compareDraftId" && key !== "taskId") || payload.source === undefined ||
      (payload.compareDraftId !== undefined && (typeof payload.compareDraftId !== "string" || !V2_AUTHORING_BASELINE_ID.test(payload.compareDraftId))))
    return respond({ error: "Nem támogatott projektmentési kérés." }, 400);
  const parsed = parseV2AuthoringSource(payload.source);
  if (parsed.kind !== "unified" || parsed.errors.length || parsed.proposals.length === 0 || !parsed.projectId)
    return respond({ error: "Csak érvényes, új ászanajavaslatot tartalmazó yasuragi.authoring.v2 projekt menthető.", issues: parsed.errors }, 422);
  const structure = inspectPracticeV2(parsed.practice);
  if (!structure.script || !structure.report.ok) return respond({ error: "Hibás v2 gyakorlásszerkezet.", issues: structure.report.errors }, 422);
  let baseline: V2AuthoringBaseline | null = null;
  try {
    if (typeof payload.compareDraftId === "string") {
      const previous = await readPracticeV2Draft(payload.compareDraftId);
      if (!previous) return respond({ error: "A kiválasztott alapverzió nem található." }, 404);
      if (!compareV2PracticeVersions(structure.script, previous.script, previous.draftId).samePracticeId)
        return respond({ error: "Az alapverzió másik gyakorláshoz tartozik." }, 409);
      baseline = { draftId: previous.draftId, sha256: previous.sha256 };
    }
    // An existing exact project remains idempotent even when the live pose catalogue changes later.
    const taskBinding = await verifyYasuragiPracticeTask(payload.taskId, structure.script.practiceId, payload.compareDraftId);
    const candidate = createSavedV2AuthoringProject(payload.source as V2AuthoringSource, baseline, new Date().toISOString(), taskBinding);
    const existing = await readV2AuthoringProject(parsed.projectId);
    if (existing) {
      if (existing.sha256 !== candidate.sha256) return respond({ error: "A projektazonosító már másik tartalomhoz tartozik." }, 409);
      return respond({ ok: true, created: false, projectId: existing.projectId, sha256: existing.sha256,
        baselineDraftId: existing.baseline?.draftId ?? null, publication: "not_supported" });
    }
    // Revalidate at write-time, not by trusting an earlier browser preflight.
    const library = await getYogiKnowledgeStore().listPoses();
    const previews = buildYasuragiPosePreviews(library);
    const checked = inspectPracticeV2(parsed.practice, { poses: previews, equipmentKeys: ALLOWED_PROPS });
    if (!checked.script || !checked.report.ok) return respond({ error: "Az aktuális katalógussal hibás a v2 gyakorlás.", issues: checked.report.errors }, 422);
    const reserved = new Set<string>();
    for (const [index, proposal] of parsed.proposals.entries()) {
      const checkedPose = PoseSchema.safeParse(proposal.record);
      if (!checkedPose.success) return respond({ error: `Hibás pózadatlap a(z) ${index + 1}. javaslatnál.` }, 422);
      const pose = checkedPose.data;
      if (pose.id !== proposal.poseId || pose.status !== "draft" || pose.content_status !== "draft" ||
          pose.validated !== false || pose.mannequin_angled?.status !== "missing" || pose.mannequin_angled?.asset_ref !== null)
        return respond({ error: "Csak jóváhagyatlan, képnélküli, azonos ID-jú pózjavaslat tárolható." }, 422);
      const slug = normalizeSlug(pose.slug);
      if (!slug || reserved.has(slug) || library.some(item => item.id === pose.id || normalizeSlug(item.slug) === slug))
        return respond({ error: `Pózazonosító- vagy slugütközés: ${proposal.poseId}. A könyvtár érintetlen.` }, 409);
      reserved.add(slug);
      if (validatePoseQuality(pose).hardErrors.length) return respond({ error: `Szerkesztőileg hiányos pózjavaslat: ${proposal.poseId}.` }, 422);
    }
    if (taskBinding) await verifyYasuragiPracticeTask(taskBinding.taskId, structure.script.practiceId, payload.compareDraftId, taskBinding);
    const stored = await saveV2AuthoringProject(payload.source as V2AuthoringSource, baseline, taskBinding);
    return respond({ ok: true, created: stored.created, projectId: stored.item.projectId,
      sha256: stored.item.sha256, baselineDraftId: stored.item.baseline?.draftId ?? null,
      publication: "not_supported" }, stored.created ? 201 : 200);
  } catch (cause) {
    if (cause instanceof PracticeTaskConflict) return respond({ error: cause.message }, 409);
    if (cause instanceof V2ProjectCollision) return respond({ error: cause.message }, 409);
    if (cause instanceof V2ProjectUncertainSave) return respond({ error: cause.message }, 502);
    console.error("[Yasuragi U02] save", process.env.NODE_ENV === "production" ? "failed" : cause);
    return respond({ error: "A GPT projekt mentése nem igazolható. Ellenőrizd a projektlistát; ne ismételd automatikusan." }, 503);
  }
}
