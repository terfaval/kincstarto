import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { acceptKclV2Practice, readKclV2Acceptance } from "@/lib/kclYasuragiAcceptance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const idOk = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(value);
const noStore = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const practiceId = new URL(request.url).searchParams.get("practiceId");
  if (!idOk(practiceId)) return NextResponse.json({ error: "Érvénytelen gyakorlásazonosító." }, { status: 400 });
  try { return NextResponse.json({ ok: true, acceptance: await readKclV2Acceptance(practiceId) }, { headers: noStore }); }
  catch { return NextResponse.json({ error: "A helyi Yasuragi-elfogadás nem olvasható." }, { status: 409 }); }
}

export async function POST(request: Request) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (Number(request.headers.get("content-length") ?? 0) > 4_000) return NextResponse.json({ error: "Too large" }, { status: 413 });
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > 4_000) return NextResponse.json({ error: "Too large" }, { status: 413 });
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid request");
    const input = value as Record<string, unknown>;
    if (Object.keys(input).sort().join("|") !== "decision|expectedInventorySha|expectedSha|practiceId" || !idOk(input.practiceId) ||
      typeof input.expectedInventorySha !== "string" || !/^[a-f0-9]{64}$/.test(input.expectedInventorySha) ||
      (input.expectedSha !== null && (typeof input.expectedSha !== "string" || !/^[a-f0-9]{64}$/.test(input.expectedSha))) ||
      !input.decision || typeof input.decision !== "object" || Array.isArray(input.decision) ||
      Object.keys(input.decision).sort().join("|") !== "fullPreviewChecked|miniPreviewChecked|ownerAccepted") throw new Error("Invalid request");
    const decision = input.decision as Record<string, unknown>;
    if (decision.fullPreviewChecked !== true || decision.miniPreviewChecked !== true || decision.ownerAccepted !== true) throw new Error("Incomplete decision");
    const acceptance = await acceptKclV2Practice(input.practiceId, input.expectedSha as string | null,
      { fullPreviewChecked: true, miniPreviewChecked: true, ownerAccepted: true }, process.cwd(), input.expectedInventorySha);
    return NextResponse.json({ ok: true, acceptance }, { headers: noStore });
  } catch { return NextResponse.json({ error: "Az elfogadás nem rögzíthető. Frissítsd a tervezetet, a leltárt és a nyugtát." }, { status: 409 }); }
}
