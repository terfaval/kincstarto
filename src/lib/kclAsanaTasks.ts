import "server-only";
import { randomUUID } from "node:crypto";
import { fileWorkspace, kclLocalRoot } from "./kclWorkspace.ts";
import { startupJson } from "./kclStartupManifest.ts";
import { ASANA_TASK_ID, asanaTaskFiles, assertAsanaTaskScope, createAsanaTask, type AsanaTask, type AsanaTaskMeta } from "./kclAsanaTaskCore.ts";
import { AsanaAuthoringError, createAsanaStartup } from "../features/yasuragi/lib/asana-authoring.ts";
const PREFIX = "yasuragi/asana-authoring-tasks";
const MAX_BYTES = 20_000_000;
function key(id: string) { if (!ASANA_TASK_ID.test(id)) throw new AsanaAuthoringError("Érvénytelen ászanafeladat-azonosító."); return `${PREFIX}/${id}.json`; }
export async function readAsanaTask(root: string, id: string) {
  const raw = await fileWorkspace(root).read(key(id), MAX_BYTES);
  if (!raw) throw new AsanaAuthoringError("A mentett ászanafeladat nem található.");
  const task = JSON.parse(raw.bytes.toString("utf8")) as AsanaTask;
  if (task.meta.taskId !== id) throw new AsanaAuthoringError("Eltérő ászanafeladat-azonosság.");
  asanaTaskFiles(task); return task;
}
export async function saveAsanaTask(root: string, kind: unknown, targetId: unknown, startup: ReturnType<typeof createAsanaStartup> & { poseSchema: unknown }) {
  if (!(kind === "new" && targetId === null || kind === "edit" && typeof targetId === "string" && startup.catalogue.some(p => p.id === targetId))) throw new AsanaAuthoringError("Válassz létező ászanát, vagy indíts új ászanafeladatot.");
  const target = startup.catalogue.find(p => p.id === targetId);
  const meta: AsanaTaskMeta = { taskId: `${Date.now()}-${randomUUID()}`, createdAt: startup.generatedAt, kind: kind as "edit" | "new", targetId: target?.id ?? null, label: target ? `Ászana gondozása: ${String(target.fields.name_hu ?? target.id)}` : "Új ászana vagy önálló variáció", revision: startup.baseRevision };
  const task = createAsanaTask(meta, startup);
  const bytes = startupJson(task); if (bytes.length > MAX_BYTES) throw new AsanaAuthoringError("Túl nagy ászana Startup.");
  await fileWorkspace(root).create(key(meta.taskId), bytes); return meta;
}
export async function listAsanaTasks(root: string) {
  const ids = (await fileWorkspace(root).list(PREFIX)).filter(x => x.endsWith(".json") && ASANA_TASK_ID.test(x.slice(0,-5))).sort().reverse();
  return { total: ids.length, tasks: await Promise.all(ids.slice(0,30).map(async x => (await readAsanaTask(root,x.slice(0,-5))).meta)) };
}
export async function verifyAsanaTask(id: string | null, source: unknown, revision: string) {
  if (id === null) return; // Existing unbound native JSON workflow remains available.
  const root = kclLocalRoot(); if (!root) throw new AsanaAuthoringError("A mentett feladat csak helyi módban használható.");
  assertAsanaTaskScope(await readAsanaTask(root,id), source, revision);
}
