import "server-only";
import { randomUUID } from "node:crypto";
import { fileWorkspace } from "./kclWorkspace.ts";
import { startup } from "./shioriUnified.ts";
import { readKclShiori, type ShioriTaskReceipt } from "./kclShioriStore.ts";
import { publicShioriHasPersonalFields } from "./shioriPrivateState.ts";
import { describeStartup, startupJson, startupHash, type StartupContext } from "./kclStartupManifest.ts";
import { shioriTaskScope, SHIORI_TASKS, isShioriTaskKind } from "./kclShioriAuthoringCore.ts";

const prefix = "shiori/authoring-tasks";
const idPattern = /^\d{13}-[a-f0-9-]{36}$/;
type Saved = { context: StartupContext; native: ReturnType<typeof startup>; nativeSha: string };
const key = (id: string) => {
  if (!idPattern.test(id)) throw new Error("Invalid task identity");
  return `${prefix}/${id}.json`;
};
export function shioriStartupFiles(task: Saved) {
  const { context, native } = task;
  if (!isShioriTaskKind(context.task)) throw new Error("Invalid Shiori task");
  const nativeBytes = startupJson(native);
  if (startupHash(nativeBytes) !== task.nativeSha || native.baseSha !== context.baseSha || publicShioriHasPersonalFields(native.library)) throw new Error("Invalid saved Startup snapshot");
  const title = SHIORI_TASKS[context.task];
  const brief = `# Shiori — ${title.label}\n\nFeladat: ${context.taskId}\nAlapverzió: ${context.baseSha}\nKijelölt könyv-ID-k: ${context.targetIds.join(", ") || "nincs külön kijelölés"}\n\n${title.instruction}\n\nA startup.json változatlan natív shiori.startup.v1, a teljes szerkesztői katalógussal. A kijelölés a módosítás hatóköre, nem a referenciaanyag szűrése. A Result marad shiori.result.v1 JSON, az eredeti baseSha értékkel. Visszatéréskor válaszd ki ugyanezt a mentett feladatot a Könyvtárműhelyben. A result-example.json formai példa, nem módosítandó rekordlista: a mintaazonosítót és mezőket ne másold át automatikusan. Képátvételhez a natív Borítóműhely használatos.\n\n${native.instructions}\n`;
  return [{ path: "TASK.md", role: "task-brief", bytes: Buffer.from(brief) }, { path: "startup.json", role: "native-startup", bytes: nativeBytes }, { path: "result-example.json", role: "native-result-example", bytes: startupJson(native.result_example) }];
}
export async function createShioriAuthoringTask(root: string, kind: unknown, targets: unknown, expectedBaseSha: unknown) {
  const live = await readKclShiori(root);
  if (live.sha256 !== expectedBaseSha) throw new Error("Startup base conflict");
  const scope = shioriTaskScope(kind, targets, live.library.books);
  const native = startup(live.library, live.sha256);
  const context: StartupContext = { taskId: `${Date.now()}-${randomUUID()}`, module: "shiori", task: scope.kind, createdAt: new Date().toISOString(), baseSha: live.sha256, targetIds: scope.targetIds, relatedIds: scope.relatedIds, context: `Teljes szerkesztői katalógus: ${native.library.books.length} könyv; személyes adatok nélkül.`, nativeFormat: native.format, resultFormat: "shiori.result.v1", imageSlots: [], limitations: ["A natív szerződés és Result-minta a Startupban van; külön gépi sémafájl nincs ebben a csomagban.", "A borítók saját natív exportfolyamata változatlan."] };
  const task = { context, native, nativeSha: startupHash(startupJson(native)) };
  const files = shioriStartupFiles(task);
  describeStartup(context, files);
  await fileWorkspace(root).create(key(context.taskId), startupJson(task));
  return context;
}
export async function readShioriAuthoringTask(root: string, id: string) {
  const raw = await fileWorkspace(root).read(key(id), 25_000_000);
  if (!raw) throw new Error("Startup task missing");
  const task = JSON.parse(raw.bytes.toString("utf8")) as Saved;
  if (task.context.taskId !== id || task.context.module !== "shiori" || task.native.format !== "shiori.startup.v1") throw new Error("Invalid Startup task");
  const files = shioriStartupFiles(task);
  describeStartup(task.context, files);
  shioriTaskScope(task.context.task, task.context.targetIds, task.native.library.books);
  return task;
}
export type ShioriListedTask = StartupContext & { receipt?: ShioriTaskReceipt };
export async function listShioriAuthoringTasks(root: string) {
  const live = await readKclShiori(root);
  const names = (await fileWorkspace(root).list(prefix)).filter(name => name.endsWith(".json") && idPattern.test(name.slice(0, -5))).sort().reverse();
  const tasks: ShioriListedTask[] = [];
  for (const name of names.slice(0, 30)) {
    const { context } = await readShioriAuthoringTask(root, name.slice(0, -5));
    const receipt = live.taskReceipts.find(r => r.taskId === context.taskId);
    tasks.push({ ...context, ...(receipt ? { receipt } : {}) });
  }
  return { tasks, total: names.length };
}
