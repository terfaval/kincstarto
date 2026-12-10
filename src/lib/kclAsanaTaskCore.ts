import { startupHash, startupJson, type StartupContext, type StartupFile } from "./kclStartupManifest.ts";
import { AsanaAuthoringError, type createAsanaStartup } from "../features/yasuragi/lib/asana-authoring.ts";
export const ASANA_TASK_ID = /^\d{13}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const POSE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
type Native = ReturnType<typeof createAsanaStartup> & { poseSchema: unknown };
export type AsanaTaskMeta = { taskId: string; createdAt: string; kind: "edit" | "new"; targetId: string | null; label: string; revision: string };
export type AsanaTask = { meta: AsanaTaskMeta; startup: Native; baseSha: string };
export function createAsanaTask(meta: AsanaTaskMeta, startup: Native): AsanaTask {
  const task = { meta, startup, baseSha: startupHash(startupJson({ meta, startup })) };
  asanaTaskFiles(task); return task;
}
export function asanaTaskFiles(task: AsanaTask): { context: StartupContext; files: StartupFile[] } {
  const { meta, startup } = task;
  if (!ASANA_TASK_ID.test(meta.taskId) || !Number.isFinite(Date.parse(meta.createdAt)) || !meta.revision || startup.baseRevision !== meta.revision || startup.format !== "yasuragi.asana.startup.v1" || !Array.isArray(startup.catalogue) || task.baseSha !== startupHash(startupJson({ meta, startup }))) throw new AsanaAuthoringError("Sérült ászana Startup-feladat.");
  if (!(meta.kind === "new" && meta.targetId === null || meta.kind === "edit" && typeof meta.targetId === "string" && POSE_ID.test(meta.targetId) && startup.catalogue.some(p => p.id === meta.targetId))) throw new AsanaAuthoringError("Érvénytelen ászanafeladat.");
  const targetIds = meta.targetId ? [meta.targetId] : [];
  const instruction = meta.kind === "edit" ? `Kizárólag a(z) ${meta.targetId} meglévő ászana adatlapját módosítsd; ne adj új pózjavaslatot.` : "Kizárólag új, önálló, még nem létező ászanákra adj natív poseProposals javaslatot; meglévő rekordot ne módosíts.";
  const limitations = ["A teljes natív katalógus referencia, nem teljes szerkesztési hatókör.", "A natív Result baseRevision változatlan. Kép, családregiszter, jóváhagyás és publikáció nem része ennek a feladatnak."];
  return { context: { taskId: meta.taskId, module: "yasuragi", task: `asana-${meta.kind}`, createdAt: meta.createdAt, baseSha: task.baseSha, targetIds, relatedIds: [], context: meta.label, nativeFormat: startup.format, resultFormat: "yasuragi.asana.result.v1", imageSlots: [], limitations }, files: [
    { path: "TASK.md", role: "task", bytes: Buffer.from(`# ${meta.label}\n\n${instruction}\n\nA startup.json a natív szerződés. A Result JSON-t a műhelyben ehhez a mentett feladathoz töltsd vissza.\n\n${limitations.join("\n")}`, "utf8") },
    { path: "startup.json", role: "native-startup", bytes: startupJson(startup) },
    { path: "result-example.json", role: "native-result-template", bytes: startupJson(startup.resultTemplate) },
  ] };
}
/** Called only after native planning validated the exact Result structure. */
export function assertAsanaTaskScope(task: AsanaTask, source: unknown, revision: string) {
  asanaTaskFiles(task);
  if (revision !== task.meta.revision) throw new AsanaAuthoringError("Az ászanatár revíziója megváltozott. Friss Startup Kit szükséges.");
  const result = source as { updates: { poseId: string }[]; poseProposals: unknown[] };
  if (task.meta.kind === "edit" ? result.poseProposals.length !== 0 || result.updates.some(u => u.poseId !== task.meta.targetId) : result.updates.length !== 0) throw new AsanaAuthoringError("A Result kívül esik a mentett ászanafeladat hatókörén.");
}
