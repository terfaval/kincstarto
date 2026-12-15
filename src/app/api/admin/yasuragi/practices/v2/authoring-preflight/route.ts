import { verifyYasuragiPracticeTask, PracticeTaskConflict } from "@/lib/kclYasuragiAuthoring";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { getYogiKnowledgeStore, normalizeSlug } from "@/lib/yogiKnowledgeStore";
import { PoseSchema } from "@/lib/yogiKnowledgeSchema";
import { validatePoseQuality } from "@/lib/yogiKnowledgeValidation";
import { ALLOWED_PROPS, AUTHORING_PROPS } from "@/lib/yogiPropCatalog";
import { buildYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import { inspectPracticeV2, type V2Issue } from "@/features/yasuragi/lib/practice-v2-validator";
import { parseV2AuthoringSource, buildV2PoseDependencies, compareV2PracticeVersions, type V2AuthoringPreflight } from "@/features/yasuragi/lib/practice-v2-authoring-bridge";
import { readPracticeV2Draft } from "@/features/yasuragi/lib/practice-v2-draft-store";
import { inspectV2HoldSwitchReadiness } from "@/features/yasuragi/lib/practice-v2-hold-switch";
import { cloudDraftsEnabled, cloudDraftsRequired, cloudPracticeBlockers } from "@/features/yasuragi/lib/kcl02-cloud-drafts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const PRIVATE = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
const respond = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: PRIVATE });
const MAX_BYTES = 600_000;
const DRAFT_ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;

/** Read-only. The v1 proposal-create API cannot be called from this endpoint. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  if (cloudDraftsRequired() && !cloudDraftsEnabled()) return respond({ error: "A felhőműhely ki van kapcsolva." }, 404);
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return respond({ error: "Másik eredet nem engedélyezett." }, 403);
  const length = request.headers.get("content-length");
  if (length && Number(length) > MAX_BYTES) return respond({ error: "Túl nagy importcsomag." }, 413);
  let payload: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_BYTES) return respond({ error: "Túl nagy importcsomag." }, 413);
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return respond({ error: "Érvénytelen JSON kérés." }, 400);
    payload = parsed as Record<string, unknown>;
  } catch { return respond({ error: "Érvénytelen JSON kérés." }, 400); }
  if (Object.keys(payload).some(key => key !== "source" && key !== "compareDraftId" && key !== "taskId") || payload.source === undefined ||
      (payload.compareDraftId != null && (typeof payload.compareDraftId !== "string" || !DRAFT_ID.test(payload.compareDraftId)))) {
    return respond({ error: "Nem támogatott előellenőrzési kérés." }, 400);
  }

  try {
    // Use ONE authoritative library snapshot for state, ID collisions and safe image previews.
    const library = await getYogiKnowledgeStore().listPoses();
    const previews = buildYasuragiPosePreviews(library);
    const parsed = parseV2AuthoringSource(payload.source);
    const { script, report } = inspectPracticeV2(parsed.practice, { poses: previews, equipmentKeys: ALLOWED_PROPS, authoringEquipmentKeys: AUTHORING_PROPS });
    if (cloudDraftsEnabled() && parsed.kind === "unified")
      parsed.errors.push({ path: "format", code: "CLOUD_UNSUPPORTED", message: "Online csak önálló yasuragi.practice.v2 gyakorlás támogatott." });
    if (script && report.ok && !parsed.errors.length) await verifyYasuragiPracticeTask(payload.taskId, script.practiceId, payload.compareDraftId);
    const errors: V2Issue[] = [...parsed.errors];
    if (cloudDraftsEnabled()) for (const message of cloudPracticeBlockers(script, report))
      errors.push({ path: "practice", code: "CLOUD_DEPENDENCY", message });
    const warnings: V2Issue[] = script && report.ok ? inspectV2HoldSwitchReadiness(script, library, previews) : [];
    const proposals: { poseId: string; nameHu: string }[] = [];
    const reserved = new Set<string>();
    for (const [i, proposal] of parsed.proposals.entries()) {
      const path = `poseProposals[${i}]`;
      const validated = PoseSchema.safeParse(proposal.record);
      if (!validated.success) {
        errors.push({ path: `${path}.record`, code: "POSE_SCHEMA", message: `A pózadatlap nem felel meg a könyvtári sémának: ${validated.error.issues.slice(0, 3).map(item => item.path.join(".")).join(", ")}` });
        continue;
      }
      const record = validated.data;
      for (const key of record.props) if (!AUTHORING_PROPS.includes(key)) warnings.push({ path: `${path}.record.props`, code: ALLOWED_PROPS.includes(key) ? "LEGACY_EQUIPMENT" : "UNKNOWN_EQUIPMENT", message: `Új pózjavaslatban felülvizsgálandó eszközkulcs: ${key}. Használd az aktuális authoringKeys listát.` });
      if (record.id !== proposal.poseId || record.status !== "draft" || record.content_status !== "draft" ||
          record.validated !== false || record.mannequin_angled.status !== "missing" || record.mannequin_angled.asset_ref !== null) {
        errors.push({ path, code: "PROPOSAL_STATE", message: "Csak azonos ID-jú, jóváhagyatlan, képnélküli draft pózjavaslat fogadható el." });
        continue;
      }
      const normalizedSlug = normalizeSlug(record.slug);
      if (!normalizedSlug || library.some(pose => pose.id === proposal.poseId || normalizeSlug(pose.slug) === normalizedSlug) || reserved.has(normalizedSlug)) {
        errors.push({ path, code: "POSE_COLLISION", message: "Az ászana ID-ja vagy slugja ütközik a könyvtárral vagy egy másik javaslattal. Felülírás nem megengedett." });
        continue;
      }
      reserved.add(normalizedSlug);
      const quality = validatePoseQuality(record);
      if (quality.hardErrors.length) {
        errors.push({ path, code: "POSE_QUALITY", message: `Szerkesztői hiányosság a pózadatlapban: ${quality.hardErrors.slice(0, 3).join("; ")}` });
        continue;
      }
      proposals.push({ poseId: proposal.poseId, nameHu: record.name_hu });
      if (quality.warnings.length) warnings.push({ path, code: "POSE_QUALITY_WARNING", message: `${quality.warnings.length} szerkesztői figyelmeztetés a javaslatnál.` });
    }
    const dependencies = buildV2PoseDependencies(report, library.map(pose => ({
      id: pose.id, name_hu: pose.name_hu, status: pose.status, validated: pose.validated, imageUrl: previews[pose.id]?.imageUrl ?? null,
    })), proposals);
    for (const proposal of proposals) if (!dependencies.some(item => item.poseId === proposal.poseId))
      warnings.push({ path: "poseProposals", code: "UNREFERENCED_POSE", message: `A gyakorlás nem hivatkozik a javasolt ászanára: ${proposal.poseId}` });
    const knownMissing = dependencies.filter(item => item.state === "missing" && item.required);
    if (knownMissing.length) warnings.push({ path: "practice", code: "MISSING_POSES", message: `${knownMissing.length} kötelező ászana hiányzik, és nincs hozzá javaslat.` });

    let comparison: V2AuthoringPreflight["comparison"] = null;
    if (payload.compareDraftId && script) {
      const previous = await readPracticeV2Draft(payload.compareDraftId as string);
      if (!previous) return respond({ error: "A kiválasztott összehasonlítási tervezet nem található." }, 404);
      comparison = compareV2PracticeVersions(script, previous.script, previous.draftId);
      if (!comparison.samePracticeId) warnings.push({ path: "comparison", code: "OTHER_PRACTICE", message: "A kiválasztott régi verzió másik gyakorláshoz tartozik." });
    }
    const ok = Boolean(script && report.ok && errors.length === 0);
    const preflight: V2AuthoringPreflight = {
      format: "yasuragi.v2-authoring-preflight.v1", mode: parsed.kind, projectId: parsed.projectId,
      ok, proposalCount: parsed.proposals.length,
      canSavePracticeOnly: ok && parsed.proposals.length === 0 && (!comparison || comparison.samePracticeId),
      errors, warnings, dependencies, comparison,
    };
    const poses: Record<string, { id: string; name: string; imageUrl: string | null }> = Object.create(null);
    for (const id of [...report.requiredPoseIds, ...report.optionalPoseIds]) {
      if (previews[id]) poses[id] = { id, name: previews[id].name, imageUrl: previews[id].imageUrl };
    }
    return respond({ ok, report, poses, preflight, publication: "not_supported" });
  } catch (cause) {
    if (cause instanceof PracticeTaskConflict) return respond({ error: cause.message }, 409);
    console.error("[Yasuragi v2 authoring preflight]", process.env.NODE_ENV === "production" ? "failed" : cause);
    return respond({ error: "Az ászanatár vagy az összehasonlítás nem olvasható. Nem történt mentés." }, 503);
  }
}
