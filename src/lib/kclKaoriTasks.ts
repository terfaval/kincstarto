import "server-only";
import { randomUUID } from "node:crypto";
import { fileWorkspace, kclLocalRoot } from "./kclWorkspace.ts";
import { startupJson } from "./kclStartupManifest.ts";
import { KAORI_TASK_ID, KaoriTaskError, checkKaoriTask, createKaoriTask, taskMeta, assertKaoriTaskScope, type KaoriTask } from "./kclKaoriTaskCore.ts";
import { startup } from "../features/kaori/lib/unified";
import { Result, type CatalogGroups } from "../features/kaori/lib/schema";
import { readKaori } from "../features/kaori/lib/store";
const PREFIX = "kaori/authoring-tasks";
const LIMIT = 20_000_000;
function key(id: string) { if (!KAORI_TASK_ID.test(id)) throw new KaoriTaskError("Érvénytelen feladatazonosító."); return `${PREFIX}/${id}.json`; }
export async function readKaoriTask(root: string, id: string) {
  const raw = await fileWorkspace(root).read(key(id), LIMIT);
  if (!raw) throw new KaoriTaskError("A mentett feladat nem található.");
  const task = JSON.parse(raw.bytes.toString("utf8")) as KaoriTask;
  if (task.meta.taskId !== id) throw new KaoriTaskError("Eltérő feladatazonosság.");
  checkKaoriTask(task); return task;
}
export async function saveKaoriTask(root: string, kind: unknown, targetId: unknown, expectedSha: unknown) {
  const live = await readKaori();
  if (expectedSha !== live.sha) throw new KaoriTaskError("A katalógus megváltozott; frissítsd a műhelyt.");
  const kit = startup(live.catalog, live.sha);
  const task = createKaoriTask(taskMeta(`${Date.now()}-${randomUUID()}`,kind,targetId,kit),kit);
  const bytes = startupJson(task);
  if (bytes.length > LIMIT) throw new KaoriTaskError("Túl nagy Startup.");
  await fileWorkspace(root).create(key(task.meta.taskId),bytes); return task.meta;
}
export async function listKaoriTasks(root: string) {
  const ids = (await fileWorkspace(root).list(PREFIX)).filter(x => x.endsWith(".json") && KAORI_TASK_ID.test(x.slice(0,-5))).sort().reverse();
  return { total: ids.length, tasks: await Promise.all(ids.slice(0,30).map(async x => (await readKaoriTask(root,x.slice(0,-5))).meta)) };
}
export async function verifyKaoriTask(id: unknown, source: unknown, candidate: CatalogGroups, sha: string): Promise<string> {
  if (id === undefined || id === null) return "";
  const root = kclLocalRoot();
  if (!root || typeof id !== "string") throw new KaoriTaskError("A mentett feladat csak helyi módban használható.");
  const task = await readKaoriTask(root,id);
  assertKaoriTaskScope(task,Result.parse(source),candidate,sha);
  return task.sha;
}
