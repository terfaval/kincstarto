import { readEquipmentPolicy } from "@/lib/kclEquipmentStore";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/adminAuth";
import { kclLocalRoot } from "@/lib/kclWorkspace";
import { getYogiKnowledgeStore } from "@/lib/yogiKnowledgeStore";
import { PoseSchema } from "@/lib/yogiKnowledgeSchema";
import { createAsanaStartup, AsanaAuthoringError } from "@/features/yasuragi/lib/asana-authoring";
import { listAsanaTasks, readAsanaTask, saveAsanaTask } from "@/lib/kclAsanaTasks";
import { asanaTaskFiles } from "@/lib/kclAsanaTaskCore";
import { buildStartupZip } from "@/lib/kclStartupZip";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
const reply = (value: unknown, status = 200) => NextResponse.json(value, { status, headers });
export async function GET(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  try {
    const root = kclLocalRoot(); if (!root) return reply({ localMode: false });
    const id = new URL(request.url).searchParams.get("task");
    if (id === null) return reply({ localMode: true, ...await listAsanaTasks(root) });
    const { context, files } = asanaTaskFiles(await readAsanaTask(root,id));
    const zip = await buildStartupZip(context,files);
    return new Response(new Uint8Array(zip.bytes), { headers: { ...headers, "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="yasuragi-asana-${id}.zip"` } });
  } catch (err) { return reply({ error: err instanceof AsanaAuthoringError ? err.message : "A helyi ászanafeladat nem olvasható." }, 400); }
}
export async function POST(request: Request) {
  const denied = await requireAdmin(request); if (denied) return denied;
  try {
    const root = kclLocalRoot(); if (!root) return reply({ error: "Csak helyi tartalommódban érhető el." },403);
    if (Number(request.headers.get("content-length")) > 4000) return reply({ error: "Túl nagy kérés." },413);
    const raw = await request.text(); if (Buffer.byteLength(raw) > 4000) return reply({ error: "Túl nagy kérés." },413);
    const input = JSON.parse(raw);
    if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).sort().join("|") !== "kind|targetId") return reply({ error: "Hibás feladatkérés." },400);
    const { poses,revision } = await getYogiKnowledgeStore().readPoseSnapshot();
    const startup = { ...createAsanaStartup(poses,revision,new Date().toISOString()), equipmentPolicy: await readEquipmentPolicy(), poseSchema: z.toJSONSchema(PoseSchema) };
    return reply({ task: await saveAsanaTask(root,input.kind,input.targetId,startup) },201);
  } catch (err) { return reply({ error: err instanceof AsanaAuthoringError ? err.message : "A Startup nem hozható létre." },400); }
}
