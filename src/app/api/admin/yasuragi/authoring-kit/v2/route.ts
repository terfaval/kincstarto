import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/adminAuth";
import { PoseSchema } from "@/lib/yogiKnowledgeSchema";
import { ALLOWED_PROPS } from "@/lib/yogiPropCatalog";
import { getYogiKnowledgeStore } from "@/lib/yogiKnowledgeStore";
import { buildV2AuthoringKit } from "@/features/yasuragi/lib/practice-v2-authoring-kit";
import { readFamilyRegistry } from "@/features/yasuragi/lib/pose-family-registry";
import { getFamilyRegistryBackend } from "@/features/yasuragi/lib/pose-family-registry-store";
import { buildYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import pilot from "../../../../../../../data/yogi/pose-families.pilot.v1.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const PRIVATE = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const registry = await readFamilyRegistry(getFamilyRegistryBackend(), pilot);
    const { poses, revision } = await getYogiKnowledgeStore().readPoseSnapshot();
    const previews = buildYasuragiPosePreviews(poses);
    const kit = buildV2AuthoringKit(poses, ALLOWED_PROPS, new Date().toISOString(), {
      catalogueRevision: revision, registry, previews,
    });
    // The canonical PoseSchema must be included; never substitute a hand-written subset.
    const poseSchema = z.toJSONSchema(PoseSchema);
    return NextResponse.json({ ...kit, poseSchema }, {
      headers: { ...PRIVATE, "Content-Disposition": 'attachment; filename="yasuragi-authoring-kit-v2.json"' },
    });
  } catch (cause) {
    console.error("[Yasuragi v2 authoring kit]", process.env.NODE_ENV === "production" ? "failed" : cause);
    return NextResponse.json({ error: "A v2 Authoring Kit jelenleg nem exportálható." }, { status: 503, headers: PRIVATE });
  }
}
