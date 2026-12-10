import { startupHash, startupJson, type StartupContext, type StartupFile } from "./kclStartupManifest.ts";
import type { CatalogGroups, KaoriResult, Kind } from "../features/kaori/lib/schema";
import type { startup } from "../features/kaori/lib/unified";

export const KAORI_TASK_ID = /^\d{13}-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export type KaoriTaskKind = "tea" | "profile" | "new-tea";
export type KaoriTaskMeta = { taskId: string; createdAt: string; kind: KaoriTaskKind; targetId: string | null; label: string; baseSha: string };
type Kit = ReturnType<typeof startup>;
export type KaoriTask = { meta: KaoriTaskMeta; kit: Kit; sha: string };
const groups = ["ingredients", "methods", "teas", "preparationProfiles"] as const;
export class KaoriTaskError extends Error {}

export function taskMeta(taskId: string, kind: unknown, targetId: unknown, kit: Kit): KaoriTaskMeta {
  const target = kind === "tea" ? kit.catalog.teas.find(r => r.id === targetId) : kind === "profile" ? kit.catalog.preparationProfiles.find(r => r.id === targetId) : null;
  if (!KAORI_TASK_ID.test(taskId) || !/^[a-f0-9]{64}$/.test(kit.baseSha) || !(kind === "new-tea" && targetId === null || (kind === "tea" || kind === "profile") && target)) throw new KaoriTaskError("Érvénytelen Kaori-feladat vagy célrekord.");
  const label = target ? "title" in target ? `Tea gondozása: ${target.title}` : `Profil gondozása: ${kit.catalog.teas.find(t => t.id === target.teaId)?.title ?? target.teaId} / ${kit.catalog.methods.find(m => m.id === target.methodId)?.title ?? target.methodId}` : "Új tea és elkészítési profiljai";
  return { taskId, createdAt: kit.generatedAt, kind: kind as KaoriTaskKind, targetId: target?.id ?? null, label, baseSha: kit.baseSha };
}
export function createKaoriTask(meta: KaoriTaskMeta, kit: Kit): KaoriTask {
  // Backup paths and internal release history are not GPT reference material.
  const safeKit = { ...kit, releases: [] };
  return { meta, kit: safeKit, sha: startupHash(startupJson({ meta, kit: safeKit })) };
}
export function checkKaoriTask(task: KaoriTask) {
  if (task.kit.format !== "kaori.startup.v1" || task.kit.releases.length !== 0 || task.sha !== startupHash(startupJson({ meta: task.meta, kit: task.kit })) || JSON.stringify(task.meta) !== JSON.stringify(taskMeta(task.meta.taskId, task.meta.kind, task.meta.targetId, task.kit))) throw new KaoriTaskError("A mentett Kaori-feladat sérült.");
}
export function kaoriTaskFiles(task: KaoriTask): { context: StartupContext; files: StartupFile[] } {
  checkKaoriTask(task);
  const { meta, kit } = task;
  const teaId = meta.kind === "tea" ? meta.targetId : kit.catalog.preparationProfiles.find(p => p.id === meta.targetId)?.teaId;
  const tea = kit.catalog.teas.find(t => t.id === teaId);
  const profiles = kit.catalog.preparationProfiles.filter(p => p.teaId === teaId);
  const related = [...(tea?.ingredients.map(i => `ingredients/${i.ingredientId}`) ?? []), ...profiles.map(p => `methods/${p.methodId}`), ...profiles.map(p => `preparationProfiles/${p.id}`), ...(tea ? [`teas/${tea.id}`] : [])];
  const targetIds = meta.targetId ? [`${meta.kind === "tea" ? "teas" : "preparationProfiles"}/${meta.targetId}`] : [];
  const scope = meta.kind === "tea" ? "Csak a kiválasztott tea és a hozzá tartozó profilok módosíthatók vagy új profilok javasolhatók." : meta.kind === "profile" ? "Csak a kiválasztott meglévő profil módosítható. Tea- és módszerazonossága nem változhat." : "Pontosan egy új tea és annak új profiljai hozhatók létre.";
  const instructions = `# ${meta.label}\n\n${scope}\nAz összetevők és módszerek kizárólag hivatkozások, nem módosíthatók. Ha hiányzik egy rekord, jelezd, ne találd ki. A teljes katalógus referencia, nem szerkesztési hatókör. A natív kaori.result.v1 JSON-t add vissza, alapértelmezésben save_draft szándékkal. A szakmai jóváhagyást és a kiadást ne állítsd késznek.\n\nAlaprevízió: ${meta.baseSha}\nFeladat: ${meta.taskId}\n`;
  return { context: { taskId: meta.taskId, module: "kaori", task: meta.kind, createdAt: meta.createdAt, baseSha: meta.baseSha, targetIds, relatedIds: [...new Set(related)].filter(x => !targetIds.includes(x)), context: meta.label, nativeFormat: "kaori.startup.v1", resultFormat: "kaori.result.v1", imageSlots: [], limitations: [scope, "A teljes referencia-katalógus nem szerkesztési hatókör.", "A natív revízió- és szakmai kapuk változatlanok."] }, files: [{ path: "TASK.md", role: "task", bytes: Buffer.from(instructions) }, { path: "startup.json", role: "native-startup", bytes: startupJson(kit) }, { path: "result-example.json", role: "native-result-example", bytes: startupJson(kit.resultExample) }] };
}
/** Called only after the native strict planner has validated every operation and link. */
export function assertKaoriTaskScope(task: KaoriTask, source: KaoriResult, candidate: CatalogGroups, currentSha: string) {
  checkKaoriTask(task);
  const { meta, kit } = task;
  if (meta.baseSha !== currentSha || source.baseSha !== currentSha) throw new KaoriTaskError("A mentett feladat elavult; készíts új Startupot.");
  const c = source.changes;
  if (c.ingredients.length || c.methods.length) throw new KaoriTaskError("Ez a feladat nem módosíthat összetevőt vagy módszert.");
  if (meta.kind === "profile") {
    const before = kit.catalog.preparationProfiles.find(p => p.id === meta.targetId)!;
    const after = candidate.preparationProfiles.find(p => p.id === meta.targetId);
    if (c.teas.length || c.preparationProfiles.length !== 1 || c.preparationProfiles.some(p => p.op !== "patch" || p.id !== meta.targetId) || !after || after.teaId !== before.teaId || after.methodId !== before.methodId) throw new KaoriTaskError("A Result kilép a kiválasztott profil hatóköréből.");
    return;
  }
  const teaId = meta.kind === "new-tea" ? c.teas[0]?.id : meta.targetId;
  if (meta.kind === "new-tea" ? c.teas.length !== 1 || c.teas[0].op !== "create" : c.teas.some(t => t.op !== "patch" || t.id !== teaId)) throw new KaoriTaskError("A Result kilép a kiválasztott tea hatóköréből.");
  const tea = candidate.teas.find(t => t.id === teaId);
  if (!tea) throw new KaoriTaskError("A céltea nem található a javasolt katalógusban.");
  for (const op of c.preparationProfiles) {
    const before = kit.catalog.preparationProfiles.find(p => p.id === op.id);
    const after = candidate.preparationProfiles.find(p => p.id === op.id);
    if (!after || after.teaId !== teaId || !tea.preparationIds.includes(op.id) || op.op === "patch" && (meta.kind === "new-tea" || !before || before.teaId !== teaId || before.methodId !== after.methodId)) throw new KaoriTaskError("Idegen vagy átkötött elkészítési profil a Resultban.");
  }
}
export function kaoriChangeDetails(before: CatalogGroups, after: CatalogGroups, source: KaoriResult) {
  return groups.flatMap(kind => source.changes[kind].map(change => {
    const old = before[kind].find(r => r.id === change.id);
    const next = after[kind].find(r => r.id === change.id)!;
    const a = (old ?? {}) as unknown as Record<string, unknown>, b = next as unknown as Record<string, unknown>;
    const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => k !== "id" && k !== "revision" && JSON.stringify(a[k]) !== JSON.stringify(b[k]));
    const display = (value: unknown) => { if (value === undefined) return "—"; const text = typeof value === "string" ? value : JSON.stringify(value); return text.length > 600 ? `${text.slice(0,600)}… (rövidítve)` : text; };
    return { kind: kind as Kind, id: change.id, op: change.op, fields, diff: fields.map(field => ({field,before:display(a[field]),after:display(b[field])})) };
  }));
}
