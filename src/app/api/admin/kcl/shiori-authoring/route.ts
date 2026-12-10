import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { readKclShiori } from "@/lib/kclShioriStore";
import { createShioriAuthoringTask, listShioriAuthoringTasks, readShioriAuthoringTask, shioriStartupFiles } from "@/lib/kclShioriAuthoring";
import { buildStartupZip } from "@/lib/kclStartupZip";
import { SpiritJsonImportError } from "@/lib/spiritJsonImport";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store, max-age=0" };
export async function GET(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  try {
    const root = kclLocalRoot();
    if (!root) return NextResponse.json({ localMode: false }, { headers });
    const id = new URL(request.url).searchParams.get("task");
    if (id !== null) {
      const task = await readShioriAuthoringTask(root, id);
      const zip = await buildStartupZip(task.context, shioriStartupFiles(task));
      return new Response(new Uint8Array(zip.bytes), { headers: { ...headers, "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="shiori-startup-${id}.zip"` } });
    }
    const live = await readKclShiori(root);
    return NextResponse.json({ localMode: true, baseSha: live.sha256, books: live.library.books.map(({ id, title, author }) => ({ id, title, author })), ...await listShioriAuthoringTasks(root) }, { headers });
  } catch { return NextResponse.json({ error: "A helyi feladatlista vagy Startup nem olvasható." }, { status: 503, headers }); }
}
export async function POST(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  try {
    const root = kclLocalRoot();
    if (!root) return NextResponse.json({ error: "A feladatcsomag csak helyi tartalommódban érhető el." }, { status: 403, headers });
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 100_000) return NextResponse.json({ error: "Túl nagy kérés." }, { status: 413, headers });
    const payload = JSON.parse(raw);
    if (!payload || typeof payload !== "object") return NextResponse.json({ error: "Érvénytelen kérés." }, { status: 400, headers });
    const task = await createShioriAuthoringTask(root, payload.kind, payload.targets, payload.baseSha);
    return NextResponse.json({ task }, { status: 201, headers });
  } catch (error) {
    if (error instanceof SpiritJsonImportError || error instanceof SyntaxError) return NextResponse.json({ error: error instanceof SpiritJsonImportError ? error.message : "Érvénytelen JSON." }, { status: 400, headers });
    if (error instanceof Error && error.message === "Startup base conflict") return NextResponse.json({ error: "A katalógus megváltozott. Frissítsd a feladatlistát." }, { status: 409, headers });
    return NextResponse.json({ error: "A helyi feladat nem hozható létre." }, { status: 503, headers });
  }
}
