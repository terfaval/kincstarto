import { verifyYasuragiPracticeTask, PracticeTaskConflict } from "@/lib/kclYasuragiAuthoring";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { ALLOWED_PROPS, AUTHORING_PROPS } from "@/lib/yogiPropCatalog";
import { loadYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";
import { listPracticeV2Drafts, readPracticeV2Draft, savePracticeV2Draft } from "@/features/yasuragi/lib/practice-v2-draft-store";
import { HistoryCursorError } from "@/features/yasuragi/lib/practice-history";
import { createV2DraftSourceDownload } from "@/features/yasuragi/lib/practice-v2-source-download";
import { cloudDraftsEnabled, cloudDraftsRequired, cloudPracticeBlockers } from "@/features/yasuragi/lib/kcl02-cloud-drafts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const PRIVATE = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
const respond = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: PRIVATE });
const DRAFT_ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
const MAX_REQUEST_BYTES = 600_000;

function safePoseMap(all: Awaited<ReturnType<typeof loadYasuragiPosePreviews>>, ids: readonly string[]) {
  const result: Record<string, { id: string; name: string; imageUrl: string | null }> = Object.create(null);
  for (const id of ids) {
    if (!Object.hasOwn(all, id)) continue;
    const pose = all[id];
    result[id] = { id: pose.id, name: pose.name, imageUrl: pose.imageUrl };
  }
  return result;
}
function serverDiagnostic(phase: string, cause: unknown) {
  if (process.env.NODE_ENV === "production") console.error(`[Yasuragi Y1c] ${phase}`);
  else console.error(`[Yasuragi Y1c] ${phase}`, cause);
}

export async function GET(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  if (cloudDraftsRequired() && !cloudDraftsEnabled()) return respond({ error: "A felhőműhely ki van kapcsolva." }, 404);
  const url = new URL(request.url);
  const draftId = url.searchParams.get("draft");
  const download = url.searchParams.get("download");
  if (download !== null && (download !== "1" || !draftId))
    return respond({ error: "A letöltéshez érvényes tervezetazonosító szükséges." }, 400);
  try {
    if (!draftId) {
      const page = await listPracticeV2Drafts(url.searchParams.get("cursor"));
      const wanted = [...new Set(page.items.flatMap(item => item.featuredPoseIds))];
      let featuredPoses: Record<string, { id: string; name: string; imageUrl: string | null }> = Object.create(null);
      let posePreviewsUnavailable = false;
      if (wanted.length) {
        try { featuredPoses = safePoseMap(await loadYasuragiPosePreviews(), wanted); }
        catch (cause) {
          // A transient pose-library issue must not hide otherwise healthy immutable drafts.
          serverDiagnostic("FEATURED_POSES", cause);
          posePreviewsUnavailable = true;
        }
      }
      return respond({ ok: true, ...page, featuredPoses, posePreviewsUnavailable, publication: "not_supported" });
    }
    if (!DRAFT_ID.test(draftId)) return respond({ error: "Érvénytelen v2 tervezetazonosító." }, 400);
    const draft = await readPracticeV2Draft(draftId);
    if (!draft) return respond({ error: "A v2 tervezet nem található." }, 404);
    if (download === "1") {
      // Export only the validated native script. No dependency fetch or publication state.
      const file = createV2DraftSourceDownload(draft);
      if (!file.ok) return respond({ error: "A gyakorlás meghaladja a Műhely 500 KB-os importkorlátját." }, 413);
      return new Response(file.body, { headers: {
        ...PRIVATE, "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${file.filename}"`,
      } });
    }
    const all = await loadYasuragiPosePreviews();
    const { report } = inspectPracticeV2(draft.script, { poses: all, equipmentKeys: ALLOWED_PROPS });
    const poses = safePoseMap(all, [...report.requiredPoseIds, ...report.optionalPoseIds]);
    return respond({ ok: true, draft, report, poses, publication: "not_supported" });
  } catch (cause) {
    if (cause instanceof HistoryCursorError) return respond({ error: "Érvénytelen v2 tervezetlista-kurzor." }, 400);
    serverDiagnostic("READ", cause);
    return respond({ error: "A v2 tervezetlista vagy az ászanatár most nem olvasható." }, 503);
  }
}

export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  if (cloudDraftsRequired() && !cloudDraftsEnabled()) return respond({ error: "A felhőműhely ki van kapcsolva." }, 404);
  if (Number(request.headers.get("content-length")) > MAX_REQUEST_BYTES) return respond({ error: "A v2 import túl nagy." }, 413);
  let payload: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_REQUEST_BYTES) return respond({ error: "A v2 import túl nagy." }, 413);
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return respond({ error: "Hibás JSON-kérés." }, 400);
    payload = parsed as Record<string, unknown>;
  } catch { return respond({ error: "Hibás JSON-kérés." }, 400); }
  if ((payload.action !== "preview" && payload.action !== "save") ||
      Object.keys(payload).some(key => key !== "action" && key !== "source" && key !== "taskId" && key !== "compareDraftId") ||
      (payload.compareDraftId !== undefined && payload.taskId === undefined))
    return respond({ error: "Az Y1c csak preview és save műveletet támogat." }, 400);
  let all: Awaited<ReturnType<typeof loadYasuragiPosePreviews>>;
  try { all = await loadYasuragiPosePreviews(); }
  catch (cause) { serverDiagnostic("POSE_LIBRARY", cause); return respond({ error: "Az ászanatár jelenleg nem olvasható. Mentés nem történt." }, 503); }
  const { script, report } = inspectPracticeV2(payload.source, { poses: all, equipmentKeys: ALLOWED_PROPS,
    ...(cloudDraftsEnabled() ? { authoringEquipmentKeys: AUTHORING_PROPS } : {}) });
  const poses = safePoseMap(all, [...report.requiredPoseIds, ...report.optionalPoseIds]);
  if (payload.taskId !== undefined && script && report.ok) {
    try { await verifyYasuragiPracticeTask(payload.taskId, script.practiceId, payload.compareDraftId); }
    catch (cause) { return respond({ error: cause instanceof PracticeTaskConflict ? cause.message : "A mentett Startup nem ellenőrizhető." }, cause instanceof PracticeTaskConflict ? 409 : 503); }
  }
  const cloudBlockers = cloudDraftsEnabled() ? cloudPracticeBlockers(script, report) : [];
  if (payload.action === "preview") return respond({ ok: report.ok && cloudBlockers.length === 0, report, poses, cloudBlockers,
    ...(cloudBlockers.length ? { error: cloudBlockers.join(" ") } : {}), publication: "not_supported" });
  if (!script || !report.ok) return respond({ ok: false, report, error: "A v2 tervezet szerkezetileg hibás; mentés nem történt." }, 422);
  if (cloudBlockers.length) return respond({ ok: false, report, cloudBlockers, error: cloudBlockers.join(" ") }, 422);
  try {
    const saved = await savePracticeV2Draft(script);
    return respond({ ok: true, report, draftId: saved.draftId, sha256: saved.sha256, createdAt: saved.createdAt, publication: "not_supported" }, 201);
  } catch (cause) {
    serverDiagnostic("SAVE", cause);
    if (cause instanceof Error && cause.message.includes("Ne ismételd automatikusan"))
      return respond({ error: "A mentés kimenetele bizonytalan. Ellenőrizd a v2 tervezetlistát, ne ismételd automatikusan." }, 502);
    return respond({ error: "A privát v2 tervezet nem menthető; a meglévő verziók érintetlenek." }, 503);
  }
}
