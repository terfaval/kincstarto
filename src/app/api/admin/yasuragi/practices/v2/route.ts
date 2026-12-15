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
import { listCloudPracticeV2DraftIds, readCloudPracticeV2DraftBytes } from "@/features/yasuragi/lib/practice-v2-draft-store";
import { buildTransferPackage } from "@/features/yasuragi/lib/kcl02-transfer-core";
import { getYogiKnowledgeStore } from "@/lib/yogiKnowledgeStore";
import { buildYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import { commitLocalCloudTransfer, inspectLocalCloudTransfer } from "@/features/yasuragi/lib/kcl02-transfer-local";
import { MAX_TRANSFER_BYTES } from "@/features/yasuragi/lib/kcl02-transfer-core";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { cloudInventoryPage, readCloudPilotInventory } from "@/features/yasuragi/lib/kcl02-cloud-inventory";
import { archiveCloudTransfer, listLocalCloudTransfers, readArchivedCleanupProof } from "@/features/yasuragi/lib/kcl02-cleanup-local";
import { commitCloudCleanup, previewCloudCleanup } from "@/features/yasuragi/lib/kcl02-cleanup-cloud";
import { MAX_CLEANUP_REQUEST_BYTES, parseCleanupRequest } from "@/features/yasuragi/lib/kcl02-cleanup-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const PRIVATE = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
const respond = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: PRIVATE });
const DRAFT_ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
const MAX_REQUEST_BYTES = 600_000;

async function boundedBody(request: Request, maximum: number) {
  const declared = request.headers.get("content-length");
  if (declared !== null && (!Number.isSafeInteger(Number(declared)) || Number(declared) > maximum)) throw new Error("REQUEST_TOO_LARGE");
  if (!request.body) throw new Error("EMPTY_REQUEST");
  const reader = request.body.getReader(), chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maximum) throw new Error("REQUEST_TOO_LARGE");
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
  return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
}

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
  if (url.searchParams.has("cleanup")) {
    const operation = url.searchParams.get("cleanup");
    if (url.searchParams.getAll("cleanup").length !== 1 || url.searchParams.getAll("cursor").length > 1 ||
        url.searchParams.getAll("draftId").length > 1 ||
        [...url.searchParams.keys()].some(key => !["cleanup", "cursor", "draftId"].includes(key)))
      return respond({ error: "Érvénytelen felhőtárhely-kérés." }, 400);
    try {
      if (operation === "inventory" && cloudDraftsEnabled() && !url.searchParams.has("draftId"))
        return respond({ ok: true, ...cloudInventoryPage(await readCloudPilotInventory(), url.searchParams.get("cursor")) });
      if (operation === "local" && kclLocalRoot() && !url.searchParams.has("draftId"))
        return respond({ ok: true, ...await listLocalCloudTransfers(url.searchParams.get("cursor")) });
      if (operation === "proof" && kclLocalRoot() && !url.searchParams.has("cursor")) {
        const id = url.searchParams.get("draftId") ?? "";
        const proof = await readArchivedCleanupProof(id);
        return new Response(JSON.stringify(proof, null, 2), { headers: { ...PRIVATE, "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="kcl-yasuragi-cleanup-proof-${id}.json"` } });
      }
      return respond({ error: "A felhőtárhely-művelet ebben a módban nem érhető el." }, 404);
    } catch (cause) {
      if (cause instanceof Error && /kurzor|megváltozott/.test(cause.message)) return respond({ error: cause.message }, 409);
      serverDiagnostic("CLEANUP_GET", cause);
      return respond({ error: "A felhőtárhely vagy az archívum most nem ellenőrizhető." }, 503);
    }
  }
  if (url.searchParams.has("transfer")) {
    if (!cloudDraftsEnabled()) return respond({ error: "A felhőtervezet-export ki van kapcsolva." }, 404);
    if (url.searchParams.get("transfer") !== "1" || [...url.searchParams.keys()].some(key => !["transfer", "cursor", "limit"].includes(key)) ||
        url.searchParams.getAll("transfer").length !== 1 || url.searchParams.getAll("cursor").length > 1 || url.searchParams.getAll("limit").length > 1)
      return respond({ error: "Érvénytelen átadási exportkérés." }, 400);
    const limitText = url.searchParams.get("limit") ?? "3";
    if (!/^[1-3]$/.test(limitText)) return respond({ error: "Az oldal mérete 1–3 tétel lehet." }, 400);
    try {
      const cursor = url.searchParams.get("cursor");
      const page = await listCloudPracticeV2DraftIds(cursor, Number(limitText));
      const { poses } = await getYogiKnowledgeStore().readPoseSnapshot();
      const previews = buildYasuragiPosePreviews(poses);
      const sources = [];
      for (const id of page.ids) {
        const source = await readCloudPracticeV2DraftBytes(id);
        const { script, report } = inspectPracticeV2(source.draft.script, { poses: previews, equipmentKeys: ALLOWED_PROPS, authoringEquipmentKeys: AUTHORING_PROPS });
        if (cloudPracticeBlockers(script, report).length) throw new Error("A felhőtervezet függőségei már nem igazoltak.");
        sources.push(source);
      }
      const pack = buildTransferPackage(sources, cursor, page.nextCursor);
      return new Response(JSON.stringify(pack), { headers: { ...PRIVATE, "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="kcl-yasuragi-transfer-${pack.exportId}.json"` } });
    } catch (cause) {
      if (cause instanceof HistoryCursorError) return respond({ error: "Érvénytelen exportkurzor." }, 400);
      if (cause instanceof Error && cause.message === "CLOUD_LIST_CHANGED")
        return respond({ error: "A felhőtervezetlista az oldalak között megváltozott. Indítsd újra az exportot az első oldaltól." }, 409);
      if (cause instanceof Error && cause.message === "EXPORT_TOO_LARGE")
        return respond({ error: "Az exportoldal meghaladja a 3 MiB korlátot. Próbáld kisebb, 1 vagy 2 tételes oldallal." }, 413);
      serverDiagnostic("TRANSFER", cause);
      return respond({ error: "A felhőtervezetek átadási csomagja most nem állítható elő." }, 503);
    }
  }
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
  const transfer = new URL(request.url).searchParams.get("transfer");
  const cleanupUrl = new URL(request.url);
  const cleanup = cleanupUrl.searchParams.get("cleanup");
  if (cleanup !== null) {
    if (cleanupUrl.searchParams.getAll("cleanup").length !== 1 || [...cleanupUrl.searchParams.keys()].some(key => key !== "cleanup"))
      return respond({ error: "Érvénytelen felhőtárhely-kérés." }, 400);
    if (!["archive", "preview", "delete"].includes(cleanup)) return respond({ error: "Érvénytelen felhőtárhely-művelet." }, 400);
    if (cleanup === "archive" ? !kclLocalRoot() : !cloudDraftsEnabled())
      return respond({ error: "A felhőtárhely-művelet ebben a módban nem érhető el." }, 403);
    if (cleanup === "delete" && (request.headers.get("X-KCL-Cleanup-Confirmed") !== "delete-cloud-drafts" ||
        request.headers.get("X-KCL-Archive-Retained") !== "yes"))
      return respond({ error: "A törléshez külön tulajdonosi és archívum-megőrzési jóváhagyás szükséges." }, 400);
    let raw: string;
    try { raw = await boundedBody(request, cleanup === "archive" ? MAX_TRANSFER_BYTES + 16_384 : MAX_CLEANUP_REQUEST_BYTES); }
    catch (cause) { return respond({ error: cause instanceof Error && cause.message === "REQUEST_TOO_LARGE" ? "A kérés túl nagy." : "Hiányzó vagy nem UTF-8 kérés." },
      cause instanceof Error && cause.message === "REQUEST_TOO_LARGE" ? 413 : 400); }
    try {
      if (cleanup === "archive") {
        const body: unknown = JSON.parse(raw);
        if (!body || typeof body !== "object" || Array.isArray(body) ||
            Object.keys(body).sort().join("|") !== "draftId|transferPackage" ||
            typeof (body as Record<string, unknown>).draftId !== "string" ||
            !((body as Record<string, unknown>).transferPackage === null || typeof (body as Record<string, unknown>).transferPackage === "string"))
          return respond({ error: "Hibás archiválási kérés." }, 422);
        const input = body as { draftId: string; transferPackage: string | null };
        return respond({ ok: true, proof: await archiveCloudTransfer(input.draftId, input.transferPackage) });
      }
      const proofs = parseCleanupRequest(raw);
      if (cleanup === "preview") return respond({ ok: true, ...await previewCloudCleanup(proofs) });
      const expected = request.headers.get("X-KCL-Cleanup-Preview-Sha") ?? "";
      return respond({ ok: true, receipt: await commitCloudCleanup(proofs, expected) });
    } catch (cause) {
      if (cause instanceof Error && /megváltozott|előnézet/.test(cause.message)) return respond({ error: cause.message }, 409);
      if (cause instanceof Error && /eredeti T02 csomagot|helyi natív tervezet hiányzik|archív példány hiányzik/.test(cause.message))
        return respond({ error: cause.message }, 409);
      if (cause instanceof SyntaxError || cause instanceof Error && /Hibás|Érvénytelen|Túlméretezett|Ismételt/.test(cause.message))
        return respond({ error: "Hibás vagy sérült felhőtárhely-kérés." }, 422);
      serverDiagnostic("CLEANUP_POST", cause);
      return respond({ error: "Az archívum vagy a felhőobjektum nem ellenőrizhető; a műveletet ne ismételd vakon." }, 503);
    }
  }
  if (transfer !== null) {
    if (transfer !== "preview" && transfer !== "commit") return respond({ error: "Érvénytelen átadási művelet." }, 400);
    if (!kclLocalRoot()) return respond({ error: "Az átvétel csak a helyi munkatárban érhető el." }, 403);
    const declared = request.headers.get("content-length");
    if (declared !== null && (!Number.isSafeInteger(Number(declared)) || Number(declared) > MAX_TRANSFER_BYTES))
      return respond({ error: "Az átadási csomag túl nagy." }, 413);
    if (!request.body) return respond({ error: "Hiányzó átadási csomag." }, 400);
    const reader = request.body.getReader(), chunks: Uint8Array[] = [];
    let length = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > MAX_TRANSFER_BYTES) return respond({ error: "Az átadási csomag túl nagy." }, 413);
        chunks.push(value);
      }
    } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
    let raw: string;
    try { raw = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)); }
    catch { return respond({ error: "Az átadási csomag nem UTF-8." }, 400); }
    try {
      if (transfer === "preview") return respond({ ok: true, ...await inspectLocalCloudTransfer(raw) });
      const expected = request.headers.get("X-KCL-Transfer-Preview-Sha") ?? "";
      if (request.headers.get("X-KCL-Transfer-Confirmed") !== "adopt") return respond({ error: "Az átvétel kifejezett jóváhagyást igényel." }, 400);
      return respond({ ok: true, ...await commitLocalCloudTransfer(raw, expected) });
    } catch (cause) {
      if (cause instanceof SyntaxError || cause instanceof Error && /Hibás|Érvénytelen|Túlméretezett|nem egyeznek|lenyomata hibás/.test(cause.message))
        return respond({ error: "Hibás vagy sérült átadási csomag." }, 422);
      if (cause instanceof Error && /megváltozott|előnézet/.test(cause.message)) return respond({ error: cause.message }, 409);
      serverDiagnostic("TRANSFER_LOCAL", cause);
      return respond({ error: "A helyi átvétel nem ellenőrizhető; a csomag megmaradt." }, 503);
    }
  }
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
    if (cause instanceof Error && cause.message === "CLOUD_PILOT_QUOTA_REACHED")
      return respond({ error: "A felhőtervezetek pilotkorlátja elérhető. Vedd át és ürítsd a már archivált tervezeteket a Kiadáskezelőben." }, 413);
    if (cause instanceof Error && cause.message.includes("Ne ismételd automatikusan"))
      return respond({ error: "A mentés kimenetele bizonytalan. Ellenőrizd a v2 tervezetlistát, ne ismételd automatikusan." }, 502);
    return respond({ error: "A privát v2 tervezet nem menthető; a meglévő verziók érintetlenek." }, 503);
  }
}
