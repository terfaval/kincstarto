import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { readNativeV2AuthoringKit } from "@/features/yasuragi/lib/practice-v2-authoring-kit-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const PRIVATE = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    return NextResponse.json(await readNativeV2AuthoringKit(), {
      headers: { ...PRIVATE, "Content-Disposition": 'attachment; filename="yasuragi-authoring-kit-v2.json"' },
    });
  } catch (cause) {
    console.error("[Yasuragi v2 authoring kit]", process.env.NODE_ENV === "production" ? "failed" : cause);
    return NextResponse.json({ error: "A v2 Authoring Kit jelenleg nem exportálható." }, { status: 503, headers: PRIVATE });
  }
}
