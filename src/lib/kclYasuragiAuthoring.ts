import "server-only";
import { randomUUID } from "node:crypto";
import { fileWorkspace, kclLocalRoot } from "./kclWorkspace.ts";
import { startupHash, startupJson } from "./kclStartupManifest.ts";
import { practiceStartupFiles, checkPracticeTaskScope, type PracticeTaskBinding, YASURAGI_TASK_ID, YASURAGI_DRAFT_ID, type PracticeStartupSnapshot, type PracticeStartupMeta } from "./kclYasuragiAuthoringCore.ts";
import { readPracticeV2Draft } from "@/features/yasuragi/lib/practice-v2-draft-store";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";
import { listRepoKclV1Practices } from "./kclYasuragiV1Repo";
import { listRepoKclV2Practices } from "./kclYasuragiRepo";
const PREFIX = "yasuragi/authoring-tasks";
const LIMIT = 20_000_000;
const key = (id: string) => {
  if (!YASURAGI_TASK_ID.test(id)) throw new Error("Invalid practice task ID");
  return `${PREFIX}/${id}.json`;
};
export async function readYasuragiPracticeTask(root: string, id: string) {
  const raw = await fileWorkspace(root).read(key(id), LIMIT);
  if (!raw) throw new Error("Practice task not found");
  const task = JSON.parse(raw.bytes.toString("utf8")) as PracticeStartupSnapshot;
  if (task.meta.taskId !== id) throw new Error("Practice task identity mismatch");
  practiceStartupFiles(task);
  return task;
}
export async function listYasuragiPracticeTasks(root: string) {
  const ids = (await fileWorkspace(root).list(PREFIX)).filter(x => x.endsWith(".json") && YASURAGI_TASK_ID.test(x.slice(0, -5))).sort().reverse();
  const tasks: PracticeStartupMeta[] = [];
  for (const id of ids.slice(0, 30)) tasks.push((await readYasuragiPracticeTask(root, id.slice(0, -5))).meta);
  return { tasks, total: ids.length };
}
// Readers can be substituted only by internal fixture callers, not by the HTTP request.
export async function createYasuragiPracticeTask(root: string, kind: unknown, draftId: unknown,
    readKit = async () => (await import("@/features/yasuragi/lib/practice-v2-authoring-kit-server")).readNativeV2AuthoringKit(), publicReaders = [listRepoKclV1Practices, listRepoKclV2Practices] as const) {
  if (!(kind === "new" && draftId === null || kind === "revision" && typeof draftId === "string" && YASURAGI_DRAFT_ID.test(draftId))) throw new Error("Invalid practice task request");
  const baseline = kind === "revision" ? await readPracticeV2Draft(draftId as string) : null;
  if (kind === "revision" && !baseline) throw new Error("Practice draft not found");
  const kit = await readKit();
  if (!kit.catalogueRevision) throw new Error("Missing catalogue revision");
  const ids = (await fileWorkspace(root).list("yasuragi/practice-v2-drafts")).filter(x => YASURAGI_DRAFT_ID.test(x)).sort();
  if (ids.length > 300) throw new Error("Practice index exceeds 300 drafts; export halted rather than silently truncating");
  const drafts = [];
  for (const id of ids) {
    const draft = await readPracticeV2Draft(id);
    if (!draft) throw new Error("Practice index changed during export");
    const s = draft.script;
    drafts.push({ practiceId: s.practiceId, title: s.title, version: s.version, draftId: id, sourceSha: draft.sha256, summaryShort: s.catalogue.summaryShort, intensity: s.catalogue.intensity, primaryTimeOfDay: s.catalogue.primaryTimeOfDay, focusTags: s.catalogue.focusTags ?? [], equipmentKeys: s.catalogue.equipmentKeys ?? [], duration: inspectPracticeV2(s).report.durationEstimate, status: "saved-draft" });
  }
  const limitations = ["A mentett v2 tervezetek teljes indexe; nem elfogadási leltár. A korábbi GPT-projektek és az élő legacy Blob-kínálat nincsenek benne.", "A pózcsaládok a helyi natív regiszterből származnak; mentett helyi állomány hiányában a repó pilotja az alap, nem igazolt éles leltár. A natív készlet kép-feloldhatóságot jelez, nem bájtos kép- vagy szakmai jóváhagyást. A Result mindig új natív előellenőrzést igényel.", "A feladathoz kötött Result újra ellenőrzi a mentett Startupot, a gyakorlásazonosságot és az aktuális helyi tervezetelőzményt. A teljes éles azonosítóleltár külön kapu."];
  const publicIndex: unknown[] = [];
  for (const [label, read] of [["v1", publicReaders[0]], ["v2", publicReaders[1]]] as const) {
    try {
      const rows = await read();
      for (const row of rows) publicIndex.push({ source: `repo-${label}`, practiceId: row.practiceId, title: row.title, version: row.version, durationSec: row.durationSec, status: "repo-release" });
    } catch { limitations.push(`A repó ${label} publikus katalógusa nem olvasható; nem tekinthető üresnek.`); }
  }
  const baselineReport = baseline ? inspectPracticeV2(baseline.script).report : null;
  const meta: PracticeStartupMeta = { taskId: `${Date.now()}-${randomUUID()}`, createdAt: new Date().toISOString(), kind, draftId: baseline?.draftId ?? null, practiceId: baseline?.script.practiceId ?? null, baselineSha: baseline?.sha256 ?? null, relatedPoseIds: baselineReport ? [...new Set([...baselineReport.requiredPoseIds, ...baselineReport.optionalPoseIds])].sort() : [], title: baseline?.script.title ?? "Új gyakorlás", catalogueRevision: kit.catalogueRevision, limitations };
  // Check the draft index did not change during read-only export assembly.
  const currentIds = (await fileWorkspace(root).list("yasuragi/practice-v2-drafts")).filter(x => YASURAGI_DRAFT_ID.test(x)).sort();
  if (currentIds.join("|") !== ids.join("|")) throw new Error("Practice index changed during export");
  const data = { meta, kit, practiceIndex: { drafts, publicIndex }, baseline: baseline?.script ?? null };
  const task = { ...data, baseSha: startupHash(startupJson(data)) };
  practiceStartupFiles(task);
  const bytes = startupJson(task);
  if (bytes.length > LIMIT) throw new Error("Practice Startup exceeds bound");
  await fileWorkspace(root).create(key(meta.taskId), bytes);
  return (await readYasuragiPracticeTask(root, meta.taskId)).meta;
}

export class PracticeTaskConflict extends Error {}
/** Re-read the immutable Startup and current local draft history at every bound preflight/write. */
export async function verifyYasuragiPracticeTask(taskId: unknown, practiceId: string, compareDraftId: unknown, expected?: PracticeTaskBinding): Promise<PracticeTaskBinding | undefined> {
  if (taskId === undefined && expected === undefined) return undefined; // Explicit unbound native workflow.
  const root = kclLocalRoot();
  if (!root || typeof taskId !== "string" || !YASURAGI_TASK_ID.test(taskId)) throw new PracticeTaskConflict("Érvénytelen vagy nem helyi Startup-feladat.");
  const task = await readYasuragiPracticeTask(root, taskId);
  if (expected && (expected.taskId !== taskId || expected.baseSha !== task.baseSha)) throw new PracticeTaskConflict("A mentett GPT-projekt Startup-azonossága eltér.");
  const ids = (await fileWorkspace(root).list("yasuragi/practice-v2-drafts")).filter(id => YASURAGI_DRAFT_ID.test(id)).sort();
  if (ids.length > 300) throw new PracticeTaskConflict("Túl sok tervezet az ellenőrzéshez; a mentés nem folytatható.");
  const current = [];
  for (const id of ids) {
    const draft = await readPracticeV2Draft(id);
    if (!draft) throw new PracticeTaskConflict("A tervezetlista közben megváltozott.");
    current.push({ draftId: id, sha256: draft.sha256, practiceId: draft.script.practiceId });
  }
  const after = (await fileWorkspace(root).list("yasuragi/practice-v2-drafts")).filter(id => YASURAGI_DRAFT_ID.test(id)).sort();
  if (after.join("|") !== ids.join("|")) throw new PracticeTaskConflict("A tervezetlista közben megváltozott.");
  const issue = checkPracticeTaskScope(task, practiceId, compareDraftId, current);
  if (issue) throw new PracticeTaskConflict(issue);
  return { taskId, baseSha: task.baseSha };
}
export async function readYasuragiTaskBinding(binding: PracticeTaskBinding): Promise<PracticeStartupMeta> {
  const root = kclLocalRoot();
  if (!root) throw new PracticeTaskConflict("A kötött Startup csak helyi módban olvasható.");
  const task = await readYasuragiPracticeTask(root, binding.taskId);
  if (task.baseSha !== binding.baseSha) throw new PracticeTaskConflict("A mentett Startup lenyomata eltér.");
  return task.meta;
}
