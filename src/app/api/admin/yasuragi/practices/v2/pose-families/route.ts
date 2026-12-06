import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { getYogiKnowledgeStore } from "@/lib/yogiKnowledgeStore";
import { readFamilyRegistry } from "@/features/yasuragi/lib/pose-family-registry";
import { getFamilyRegistryBackend } from "@/features/yasuragi/lib/pose-family-registry-store";
import { buildPoseFamilyReview } from "@/features/yasuragi/lib/pose-families";
import { buildYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import { buildV2EditorPoseCatalogue } from "@/features/yasuragi/lib/practice-v2-pose-catalogue";
import { projectV2FamilyCatalogue } from "@/features/yasuragi/lib/practice-v2-family-editor";
import pilot from "../../../../../../../../data/yogi/pose-families.pilot.v1.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const PRIVATE = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };

/** AK03/3: explicit authoring suggestions only; no pose, registry, draft or player mutation. */
export async function GET() {
  const denied = await requireAdmin(); if (denied) return denied;
  try {
    const snapshot = await readFamilyRegistry(getFamilyRegistryBackend(), pilot);
    // Resolve family metadata and images against the SAME current canonical pose snapshot.
    const { poses, revision } = await getYogiKnowledgeStore().readPoseSnapshot();
    const review = buildPoseFamilyReview(snapshot.proposal, poses.map(pose => ({ poseId: pose.id, nameHu: pose.name_hu,
      status: pose.status, contentStatus: pose.content_status, validated: pose.validated,
      imageReady: pose.mannequin_angled?.status === "verified" && Boolean(pose.mannequin_angled.asset_ref) })), revision);
    const photos = buildV2EditorPoseCatalogue(buildYasuragiPosePreviews(poses)).poses;
    return NextResponse.json({ ok: true, catalogue: projectV2FamilyCatalogue(review, snapshot.savedAt === null ? "repo_pilot" : "stored", snapshot.revision, photos) }, { headers: PRIVATE });
  } catch (cause) {
    console.error("[yasuragi-v2-family-choices]", cause instanceof Error ? cause.name : "unknown");
    return NextResponse.json({ ok: false, error: "A mentett pózcsaládok most nem olvashatók. Nem módosult a tervezet." }, { status: 503, headers: PRIVATE });
  }
}
