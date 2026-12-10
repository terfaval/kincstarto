import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { readKclV2Inventory } from "@/lib/kclYasuragiInventory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const practiceId = new URL(request.url).searchParams.get("practiceId") ?? "";
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(practiceId)) return NextResponse.json({ error: "Érvénytelen gyakorlásazonosító." }, { status: 400 });
  try { return NextResponse.json({ ok: true, snapshot: await readKclV2Inventory(practiceId) }, { headers: { "Cache-Control": "private, no-store" } }); }
  catch { return NextResponse.json({ error: "A helyi Yasuragi-függőségi leltár nem készíthető el." }, { status: 409 }); }
}
