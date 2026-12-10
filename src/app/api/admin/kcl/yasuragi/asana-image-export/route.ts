import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { getYogiKnowledgeStore } from "@/lib/yogiKnowledgeStore";
import { readKclReviewImage } from "@/lib/kclAsanaReviewImages";
import { registerKclAsanaImageExport } from "@/lib/kclAsanaImageExport";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const reply = (value: unknown, status = 200) => NextResponse.json(value, { status,
  headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });

/** Local browser export registers the exact server-visible image source before returning its ZIP. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  const root = kclLocalRoot();
  if (!root) return reply({ enabled: false }); // Existing legacy browser export remains read-only.
  if (Number(request.headers.get("content-length")) > 150_000) return reply({ error: "Túl nagy exportnyugta." }, 413);
  let value: unknown;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > 150_000) return reply({ error: "Túl nagy exportnyugta." }, 413);
    value = JSON.parse(raw);
  } catch { return reply({ error: "Hibás exportnyugta." }, 400); }
  try {
    const registered = await registerKclAsanaImageExport(root, value, () => getYogiKnowledgeStore().readPoseSnapshot(), readKclReviewImage);
    return reply({ enabled: true, ...registered });
  } catch (error) {
    return reply({ error: error instanceof Error ? error.message : "Az exportnyugta nem rögzíthető." }, 409);
  }
}
