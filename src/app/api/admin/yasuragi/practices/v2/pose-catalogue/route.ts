import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { loadYasuragiPosePreviews } from "@/features/yasuragi/lib/practice-library";
import { buildV2EditorPoseCatalogue } from "@/features/yasuragi/lib/practice-v2-pose-catalogue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const PRIVATE = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };

/** Read-only, authenticated and compact. Does not expose the raw pose library or write anything. */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const catalogue = buildV2EditorPoseCatalogue(await loadYasuragiPosePreviews());
    return NextResponse.json({ ok: true, ...catalogue, publication: "not_supported" }, { headers: PRIVATE });
  } catch (cause) {
    if (process.env.NODE_ENV === "production") console.error("[Yasuragi UX04e] POSE_CATALOGUE_UNAVAILABLE");
    else console.error("[Yasuragi UX04e] POSE_CATALOGUE_UNAVAILABLE", cause);
    return NextResponse.json({ ok: false, error: "A teljes aktív ászanakatalógus most nem olvasható. Nem módosult a tervezet." }, { status: 503, headers: PRIVATE });
  }
}
