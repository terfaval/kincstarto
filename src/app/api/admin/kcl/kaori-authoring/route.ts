import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { buildStartupZip } from "@/lib/kclStartupZip";
import { KaoriTaskError, kaoriTaskFiles } from "@/lib/kclKaoriTaskCore";
import { listKaoriTasks, readKaoriTask, saveKaoriTask } from "@/lib/kclKaoriTasks";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store, max-age=0" };
function fail(e: unknown) { return NextResponse.json({error: e instanceof KaoriTaskError ? e.message : "A helyi Kaori-feladat nem érhető el."},{status:e instanceof KaoriTaskError?400:503,headers}); }
export async function GET(request: Request) {
  const denied = await requireAdmin(); if (denied) return denied;
  try {
    const root = kclLocalRoot(); if (!root) return NextResponse.json({error:"Csak helyi módban."},{status:403,headers});
    const id = new URL(request.url).searchParams.get("taskId");
    if (id === null) return NextResponse.json(await listKaoriTasks(root),{headers});
    const task = await readKaoriTask(root,id);
    const {context,files} = kaoriTaskFiles(task);
    const zip = await buildStartupZip(context,files);
    return new Response(new Uint8Array(zip.bytes),{headers:{...headers,"Content-Type":"application/zip","Content-Disposition":`attachment; filename="kaori-startup-${id}.zip"`}});
  } catch(e) { return fail(e); }
}
export async function POST(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  try {
    const root = kclLocalRoot(); if (!root) return NextResponse.json({error:"Csak helyi módban."},{status:403,headers});
    const raw = await request.text(); if (Buffer.byteLength(raw)>8192) return NextResponse.json({error:"Túl nagy kérés."},{status:413,headers});
    const body = JSON.parse(raw);
    return NextResponse.json({task:await saveKaoriTask(root,body.kind,body.targetId,body.baseSha)},{headers});
  } catch(e) { return fail(e); }
}
