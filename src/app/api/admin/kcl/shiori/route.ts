import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { initializeKclShiori, readKclShiori } from "@/lib/kclShioriStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers });
function localRoot() {
  try { return kclLocalRoot(); } catch { return null; }
}

export async function GET() {
  const denied = await requireAdmin(); if (denied) return denied;
  const root = localRoot(); if (!root) return json({ error: "A helyi tartalommód nincs engedélyezve." }, 404);
  try {
    const snapshot = await readKclShiori(root);
    return json({ initialized: true, source: snapshot.source, sha256: snapshot.sha256, books: snapshot.library.books.length, paths: snapshot.library.paths?.length ?? 0 });
  } catch { return json({ initialized: false }, 404); }
}

/** Explicit one-time intake of a reviewed public-only native Shiori catalogue. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  const root = localRoot(); if (!root) return json({ error: "A helyi tartalommód nincs engedélyezve." }, 404);
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > 5_000_000) return json({ error: "A katalógus túl nagy." }, 413);
    const payload = JSON.parse(raw) as { action?: string; source?: string; library?: unknown };
    if (payload.action !== "initialize" || !["fixture", "verified-live"].includes(payload.source ?? "")) return json({ error: "Érvénytelen inicializálás." }, 400);
    const snapshot = await initializeKclShiori(root, payload.library, payload.source as "fixture" | "verified-live");
    return json({ initialized: true, source: snapshot.source, sha256: snapshot.sha256, books: snapshot.library.books.length, paths: snapshot.library.paths?.length ?? 0 }, 201);
  } catch (error) {
    if (error instanceof Error && /already exists|conflict/i.test(error.message)) return json({ error: "A helyi Shiori-katalógus már inicializált. Nem írható felül." }, 409);
    return json({ error: "Az inicializálás sikertelen. Ellenőrizd a nyilvános forrást és a helyi tárat." }, 400);
  }
}
