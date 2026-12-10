import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { readAcceptedV2, selectAcceptedV2 } from "@/lib/kclYasuragiAccepted";
import { kclLocalRoot } from "@/lib/kclWorkspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdminRequest())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    if (!kclLocalRoot()) return NextResponse.json({ ok: true, localMode: false, accepted: null }, { headers: { "Cache-Control": "no-store" } });
    return NextResponse.json({ ok: true, localMode: true, accepted: await readAcceptedV2() }, { headers: { "Cache-Control": "no-store" } });
  }
  catch { return NextResponse.json({ error: "A helyi Yasuragi-forrás nem olvasható." }, { status: 409 }); }
}

export async function POST(request: Request) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (Number(request.headers.get("content-length") ?? 0) > 8_000) return NextResponse.json({ error: "Too large" }, { status: 413 });
  try {
    const raw = await request.text();
    if (raw.length > 8_000) return NextResponse.json({ error: "Too large" }, { status: 413 });
    const body: unknown = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid request");
    const input = body as Record<string, unknown>;
    if (Object.keys(input).sort().join("|") !== "draftId|expectedSha|sourceSha" ||
      (input.expectedSha !== null && typeof input.expectedSha !== "string") || typeof input.draftId !== "string" || typeof input.sourceSha !== "string") throw new Error("Invalid request");
    const accepted = await selectAcceptedV2(input.expectedSha, input.draftId, input.sourceSha);
    return NextResponse.json({ ok: true, accepted }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "A helyi kijelölés nem menthető. Frissítsd az elfogadott forrást és ellenőrizd a tervezet revízióját." }, { status: 409 }); }
}
