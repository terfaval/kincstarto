import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { reviewKclShiori } from "@/lib/kclShioriProjection";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

/** Read-only projection preflight. It does not write release files or switch public sources. */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const root = kclLocalRoot();
    if (!root) return NextResponse.json({ error: "A helyi tartalommód nincs engedélyezve." }, { status: 404, headers });
    const review = await reviewKclShiori(root);
    const candidate = review.candidate;
    return NextResponse.json({
      source: candidate?.source ?? null,
      baselineSha: review.baselineSha,
      acceptedSha: review.acceptedSha,
      readyForRelease: Boolean(candidate?.readyForRelease && !review.blocked),
      blocked: review.blocked,
      bookChanges: review.diff,
      coverStates: review.covers,
      covers: candidate?.covers.length ?? 0,
      files: candidate?.files.map(file => ({ path: file.path, sha256: file.sha256, bytes: file.bytes.length })) ?? [],
    }, { headers });
  } catch (error) {
    console.error("[kcl-shiori-projection]", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "A Shiori kiadásjelölt nem készíthető el." }, { status: 409, headers });
  }
}
