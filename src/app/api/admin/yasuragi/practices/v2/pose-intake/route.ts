/** U03: one explicitly confirmed GPT pose proposal at a time, using the existing CAS pose library. */
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { getYogiKnowledgeStore, normalizeSlug } from "@/lib/yogiKnowledgeStore";
import { PoseRevisionConflict } from "@/lib/yogiPoseConcurrency";
import { readV2AuthoringProject } from "@/features/yasuragi/lib/practice-v2-authoring-project-store";
import { V2_AUTHORING_PROJECT_ID } from "@/features/yasuragi/lib/practice-v2-authoring-project";
import { assessV2PoseProposal } from "@/features/yasuragi/lib/practice-v2-pose-intake";
import { cloudDraftsEnabled } from "@/features/yasuragi/lib/kcl02-cloud-drafts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HEADERS = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: HEADERS });
const SHA = /^[a-f0-9]{64}$/;
const POSE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const MAX_BYTES = 4096;

export async function GET(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  if (cloudDraftsEnabled()) return reply({ error: "Online pózintake nem támogatott." }, 404);
  const url = new URL(request.url);
  if ([...url.searchParams.keys()].some(key => key !== "project") || !url.searchParams.has("project"))
    return reply({ error: "Egyetlen érvényes projektazonosító szükséges." }, 400);
  const projectId = url.searchParams.get("project") ?? "";
  if (!V2_AUTHORING_PROJECT_ID.test(projectId)) return reply({ error: "Érvénytelen projektazonosító." }, 400);
  try {
    const project = await readV2AuthoringProject(projectId);
    if (!project) return reply({ error: "A privát GPT-projekt nem található." }, 404);
    const { poses, revision } = await getYogiKnowledgeStore().readPoseSnapshot();
    const items = project.source.poseProposals.map(proposal => assessV2PoseProposal(proposal, poses, normalizeSlug).item);
    return reply({ ok: true, projectId, projectSha256: project.sha256, revision, items, publication: "not_supported" });
  } catch (cause) {
    console.error("[Yasuragi U03] preview", process.env.NODE_ENV === "production" ? "failed" : cause);
    return reply({ error: "A javaslatok aktuális ászanatári ellenőrzése sikertelen." }, 503);
  }
}

export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  if (cloudDraftsEnabled()) return reply({ error: "Online pózintake nem támogatott." }, 403);
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return reply({ error: "Túl nagy kérés." }, 413);
  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_BYTES) return reply({ error: "Túl nagy kérés." }, 413);
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return reply({ error: "Hibás kérés." }, 400);
    body = parsed as Record<string, unknown>;
  } catch { return reply({ error: "Érvénytelen JSON." }, 400); }
  if (Object.keys(body).sort().join("|") !== "confirm|expectedRevision|poseId|projectId|projectSha256" ||
      typeof body.projectId !== "string" || !V2_AUTHORING_PROJECT_ID.test(body.projectId) ||
      typeof body.poseId !== "string" || !POSE_ID.test(body.poseId) ||
      typeof body.projectSha256 !== "string" || !SHA.test(body.projectSha256) ||
      typeof body.expectedRevision !== "string" || !body.expectedRevision || body.expectedRevision.length > 256 ||
      body.confirm !== true) return reply({ error: "Azonosítók, aktuális revízió és kifejezett megerősítés szükséges." }, 400);
  try {
    const project = await readV2AuthoringProject(body.projectId);
    if (!project) return reply({ error: "A privát GPT-projekt nem található." }, 404);
    if (project.sha256 !== body.projectSha256) return reply({ error: "A GPT projektverzió nem egyezik. Töltsd újra." }, 409);
    const proposal = project.source.poseProposals.find(item => item.poseId === body.poseId);
    if (!proposal) return reply({ error: "Az ászana nem része a megőrzött GPT-projektnek." }, 404);
    const store = getYogiKnowledgeStore();
    const { poses, revision } = await store.readPoseSnapshot();
    if (revision !== body.expectedRevision) return reply({ error: "Az ászanatár revíziója megváltozott. Frissítsd az ellenőrzést." }, 409);
    const assessment = assessV2PoseProposal(proposal, poses, normalizeSlug);
    if (assessment.item.state === "collision") return reply({ error: assessment.item.reasons[0] }, 409);
    if (assessment.item.state !== "ready" || !assessment.record)
      return reply({ error: "A póz nem vehető át a jelenlegi formájában.", reasons: assessment.item.reasons }, 422);
    // CAS protects the entire pose snapshot against concurrent additions/edits.
    // Never update an existing pose, retry a possibly committed write, or mutate the source project.
    const savedRevision = await store.savePoses([...poses, assessment.record], revision);
    return reply({ ok: true, poseId: proposal.poseId, status: "draft", contentStatus: "draft", validated: false,
      revision: savedRevision, publication: "not_supported" }, 201);
  } catch (cause) {
    if (cause instanceof PoseRevisionConflict) return reply({ error: "Az ászanatár közben megváltozott. Frissítsd a listát; ne ismételd automatikusan.", error_code: "POSE_REVISION_CONFLICT" }, 409);
    console.error("[Yasuragi U03] create", process.env.NODE_ENV === "production" ? "failed" : cause);
    return reply({ error: "Az ászana felvételének eredménye nem igazolható. Ellenőrizd az ászanatárat, mielőtt újrapróbálod." }, 503);
  }
}
