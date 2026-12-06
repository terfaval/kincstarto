import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { getYogiKnowledgeStore } from "@/lib/yogiKnowledgeStore";
import { buildPoseFamilyReview } from "@/features/yasuragi/lib/pose-families";
import pilot from "../../../../../../../data/yogi/pose-families.pilot.v1.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };

/** AK03/1: private, read-only catalogue projection. No editor/save/import/runtime integration. */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const { poses, revision } = await getYogiKnowledgeStore().readPoseSnapshot();
    const review = buildPoseFamilyReview(pilot, poses.map(pose => ({
      poseId: pose.id,
      nameHu: pose.name_hu,
      status: pose.status,
      contentStatus: pose.content_status,
      validated: pose.validated,
      imageReady: pose.mannequin_angled?.status === "verified" && Boolean(pose.mannequin_angled.asset_ref),
    })), revision);
    return NextResponse.json(review, { headers });
  } catch (error) {
    console.error("[yasuragi-pose-families]", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "A pózcsaládok ellenőrzése nem sikerült." }, { status: 503, headers });
  }
}
