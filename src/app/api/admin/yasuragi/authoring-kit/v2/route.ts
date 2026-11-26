import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/adminAuth";
import { PoseSchema } from "@/lib/yogiKnowledgeSchema";
import { ALLOWED_PROPS } from "@/lib/yogiPropCatalog";
import { getYogiKnowledgeStore } from "@/lib/yogiKnowledgeStore";
import { buildV2AuthoringKit } from "@/features/yasuragi/lib/practice-v2-authoring-kit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const PRIVATE = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const library = await getYogiKnowledgeStore().listPoses();
    const kit = buildV2AuthoringKit(library, ALLOWED_PROPS, new Date().toISOString());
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
