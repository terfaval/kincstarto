import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { createYasuragiPracticeTask, listYasuragiPracticeTasks, readYasuragiPracticeTask } from "@/lib/kclYasuragiAuthoring";
import { readPracticeV2Draft } from "@/features/yasuragi/lib/practice-v2-draft-store";
import { readNativeV2AuthoringKit } from "@/features/yasuragi/lib/practice-v2-authoring-kit-server";
import { practiceCoverStartupFiles, YASURAGI_DRAFT_ID, practiceStartupFiles } from "@/lib/kclYasuragiAuthoringCore";
import { buildStartupZip } from "@/lib/kclStartupZip";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
export async function GET(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  try {
    const root = kclLocalRoot();
    if (!root) return NextResponse.json({ localMode: false }, { headers });
    const params = new URL(request.url).searchParams;
    const id = params.get("task");
    const coverDraft = params.get("coverDraft");
    if (coverDraft !== null) {
      if (id !== null || !YASURAGI_DRAFT_ID.test(coverDraft)) return NextResponse.json({ error: "Érvénytelen borítófeladat." }, { status: 400, headers });
      const draft = await readPracticeV2Draft(coverDraft);
      if (!draft) return NextResponse.json({ error: "A tervezet nem található." }, { status: 404, headers });
      const { context, files } = practiceCoverStartupFiles(draft, await readNativeV2AuthoringKit());
      const zip = await buildStartupZip(context, files);
      return new Response(new Uint8Array(zip.bytes), { headers: { ...headers, "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="yasuragi-cover-${coverDraft.slice(0,-5)}.zip"` } });
    }
    if (id !== null) {
      const task = await readYasuragiPracticeTask(root, id);
      const { context, files } = practiceStartupFiles(task);
      const zip = await buildStartupZip(context, files);
      return new Response(new Uint8Array(zip.bytes), { headers: { ...headers, "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="yasuragi-startup-${id}.zip"` } });
    }
    return NextResponse.json({ localMode: true, ...await listYasuragiPracticeTasks(root) }, { headers });
  } catch { return NextResponse.json({ error: "A helyi gyakorlásfeladat nem olvasható." }, { status: 503, headers }); }
}
export async function POST(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  try {
    const root = kclLocalRoot();
    if (!root) return NextResponse.json({ error: "Csak helyi tartalommódban érhető el." }, { status: 403, headers });
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 4000) return NextResponse.json({ error: "Túl nagy kérés." }, { status: 413, headers });
    const payload = JSON.parse(raw);
    if (!payload || typeof payload !== "object" || Array.isArray(payload) || Object.keys(payload).sort().join("|") !== "draftId|kind") return NextResponse.json({ error: "Hibás feladatkérés." }, { status: 400, headers });
    const task = await createYasuragiPracticeTask(root, payload.kind, payload.draftId);
    return NextResponse.json({ task }, { status: 201, headers });
  } catch { return NextResponse.json({ error: "A Startup nem hozható létre. Ellenőrizd a helyi ászanatárat, a tervezetet és a gyakorlásindexet." }, { status: 503, headers }); }
}
