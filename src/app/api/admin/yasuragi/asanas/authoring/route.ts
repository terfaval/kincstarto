import { readEquipmentPolicy } from "@/lib/kclEquipmentStore";
import { verifyAsanaTask } from "@/lib/kclAsanaTasks";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/adminAuth";
import { getYogiKnowledgeStore, normalizeSlug } from "@/lib/yogiKnowledgeStore";
import { PoseSchema } from "@/lib/yogiKnowledgeSchema";
import { getEquipmentAuthoringWarnings } from "@/lib/yogiPropCatalog";
import { validatePoseQuality } from "@/lib/yogiKnowledgeValidation";
import { assessV2PoseProposal } from "@/features/yasuragi/lib/practice-v2-pose-intake";
import { AsanaAuthoringError, createAsanaStartup, planAsanaResult } from "@/features/yasuragi/lib/asana-authoring";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HEADERS = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
const reply = (value: unknown, status = 200) => NextResponse.json(value, { status, headers: HEADERS });
const MAX_BYTES = 500_000;

/** GET exports only bounded editorial fields: never raw image asset refs or storage credentials. */
export async function GET() {
  const denied = await requireAdmin(); if (denied) return denied;
  try {
    const { poses, revision } = await getYogiKnowledgeStore().readPoseSnapshot();
    const result = createAsanaStartup(poses, revision, new Date().toISOString());
    const poseSchema = z.toJSONSchema(PoseSchema);
    return NextResponse.json({ ...result, equipmentPolicy: await readEquipmentPolicy(), poseSchema }, { headers: { ...HEADERS, "Content-Disposition": 'attachment; filename="yasuragi-asana-startup-v1.json"' } });
  } catch (err) {
    console.error("[yasuragi-asana-startup]", err instanceof Error ? err.name : "unknown");
    return reply({ error: "Az aktuális ászanatár nem olvasható." }, 503);
  }
}

/** U07b POST is strictly read-only; mutations remain exclusively in existing guarded pose/image routes. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return reply({ error: "A Result JSON túl nagy." }, 413);
  let source: unknown;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_BYTES) return reply({ error: "A Result JSON túl nagy." }, 413);
    source = JSON.parse(raw) as unknown;
  } catch { return reply({ error: "A Result JSON nem olvasható." }, 400); }
  try {
    const { poses, revision } = await getYogiKnowledgeStore().readPoseSnapshot();
    const plan = planAsanaResult(source, poses, revision);
    await verifyAsanaTask(request.headers.get("X-KCL-Asana-Task"), source, revision);
    const updates = plan.changes.map((item) => {
      const parsed = PoseSchema.safeParse(item.after);
      const quality = parsed.success ? validatePoseQuality(parsed.data) : null;
      const errors = parsed.success ? (quality?.hardErrors ?? []) : ["A módosított adatlap nem felel meg a jelenlegi ászanasémának."];
      return { poseId: item.poseId, nameHu: item.nameHu, fields: item.fields,
        comparison: item.fields.map((key) => ({ key, before: item.before[key as keyof typeof item.before], after: item.after[key as keyof typeof item.after] })),
        state: errors.length ? "invalid" : "ready", reasons: errors.slice(0, 8), warnings: [...getEquipmentAuthoringWarnings(item.after.props, item.before.props), ...(quality?.warnings ?? [])].slice(0, 8) };
    });
    const proposedSlugs = new Set<string>();
    const proposals = plan.proposals.map((item) => {
      const assessment = assessV2PoseProposal(item, poses, normalizeSlug);
      const slug = assessment.record ? normalizeSlug(assessment.record.slug) : "";
      if (assessment.item.state === "ready" && proposedSlugs.has(slug)) {
        return { ...assessment.item, state: "collision" as const,
          reasons: ["Több új javaslat azonos slugot használ. Egyedivé kell tenni őket."] };
      }
      if (slug) proposedSlugs.add(slug);
      return assessment.record ? { ...assessment.item, reasons: [...getEquipmentAuthoringWarnings(assessment.record.props), ...assessment.item.reasons].slice(0, 8) } : assessment.item;
    });
    return reply({ ok: true, baseRevision: revision, updates, proposals, unchanged: plan.unchanged,
      ready: updates.every((item) => item.state === "ready") && proposals.every((item) => item.state === "ready"),
      mode: "preview_only", saved: false, publication: "not_supported" });
  } catch (err) {
    if (err instanceof AsanaAuthoringError) {
      const stale = /revíziója megváltozott/.test(err.message);
      return reply({ error: err.message }, stale ? 409 : 400);
    }
    console.error("[yasuragi-asana-preflight]", err instanceof Error ? err.name : "unknown");
    return reply({ error: "Az ászana-result előellenőrzése nem sikerült." }, 503);
  }
}
