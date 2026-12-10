import { startupHash, startupJson, type StartupContext, type StartupFile } from "./kclStartupManifest.ts";
export const YASURAGI_TASK_ID = /^\d{13}-[a-f0-9-]{36}$/;
export const YASURAGI_DRAFT_ID = /^\d{13}-[a-f0-9-]{36}\.json$/;
export type PracticeStartupMeta = { taskId: string; createdAt: string; kind: "new" | "revision"; draftId: string | null; practiceId: string | null; baselineSha: string | null; relatedPoseIds: string[]; title: string; catalogueRevision: string; limitations: string[] };
export type PracticeStartupSnapshot = { meta: PracticeStartupMeta; kit: unknown; practiceIndex: unknown; baseline: unknown; baseSha: string };
export function practiceStartupFiles(task: PracticeStartupSnapshot): { context: StartupContext; files: StartupFile[] } {
  const { meta, kit, practiceIndex, baseline } = task;
  if (!YASURAGI_TASK_ID.test(meta.taskId) || !["new", "revision"].includes(meta.kind) ||
      (meta.kind === "new" ? meta.draftId !== null || meta.practiceId !== null || meta.baselineSha !== null || baseline !== null :
        !meta.draftId || !YASURAGI_DRAFT_ID.test(meta.draftId) || !meta.practiceId || !meta.baselineSha || !/^[a-f0-9]{64}$/.test(meta.baselineSha) || !baseline || startupHash(JSON.stringify(baseline)) !== meta.baselineSha)) throw new Error("Invalid practice task identity");
  const baseSha = startupHash(startupJson({ meta, kit, practiceIndex, baseline }));
  if (baseSha !== task.baseSha) throw new Error("Practice Startup snapshot mismatch");
  const brief = `# Yasuragi – ${meta.kind === "new" ? "Új gyakorlás" : "Gyakorlás átdolgozása"}\n\n${meta.title}\nFeladat: ${meta.taskId}\nÁszanatár-revízió: ${meta.catalogueRevision}\n${meta.kind === "revision" ? `A practice.json a teljes kiinduló natív gyakorlás. Őrizd meg a practiceId-t (${meta.practiceId}); a változtatás új privát verzió legyen.` : "Új practiceId-t válassz, az indexben lévő azonosítókat ne használd újra."}\n\nAz authoring-kit.json változatlan natív yasuragi.authoring-kit.v2, teljes aktuális ászanakatalógussal és natív szerződéssel. A practice-index.json a rendelkezésre álló szerkesztett gyakorláskínálatot mutatja. A Result teljes yasuragi.practice.v2 vagy yasuragi.authoring.v2 JSON legyen, ne módosítsd a natív sémát. A mintát ne importáld tényleges tartalomként. A feladat ZIP-je önmagában nem elfogadás. Visszatéréskor a mentett feladatnál indítsd a natív előellenőrzést.\n\nKorlátok:\n${meta.limitations.map(x => `- ${x}`).join("\n")}\n`;
  const files: StartupFile[] = [{ path: "TASK.md", role: "task-brief", bytes: Buffer.from(brief) }, { path: "authoring-kit.json", role: "native-startup", bytes: startupJson(kit) }, { path: "practice-index.json", role: "catalogue-context", bytes: startupJson(practiceIndex) }];
  if (baseline !== null) files.push({ path: "practice.json", role: "native-baseline", bytes: startupJson(baseline) });
  return { context: { taskId: meta.taskId, module: "yasuragi", task: meta.kind === "new" ? "practice-new" : "practice-revision", createdAt: meta.createdAt, baseSha, targetIds: meta.practiceId ? [meta.practiceId] : [], relatedIds: meta.relatedPoseIds, context: "Teljes natív ászanakatalógus és elérhető gyakorlásindex", nativeFormat: "yasuragi.authoring-kit.v2", resultFormat: "yasuragi.practice.v2 | yasuragi.authoring.v2", imageSlots: [], limitations: meta.limitations }, files };
}

export type PracticeTaskBinding = { taskId: string; baseSha: string };
export type PracticeTaskDraftIdentity = { draftId: string; sha256: string; practiceId: string };
/** The native Result stays native. Its selected Startup is a separate, server-checked boundary. */
export function checkPracticeTaskScope(task: PracticeStartupSnapshot, practiceId: string, compareDraftId: unknown, current: readonly PracticeTaskDraftIdentity[]): string | null {
  practiceStartupFiles(task);
  const meta = task.meta;
  if ((compareDraftId ?? null) !== meta.draftId) return "A Result alapverziója nem a mentett Startuphoz tartozik.";
  const latest = current.filter(row => row.practiceId === practiceId).sort((a,b) => b.draftId.localeCompare(a.draftId))[0];
  if (meta.kind === "revision") {
    if (practiceId !== meta.practiceId) return "A Result másik gyakorláshoz tartozik.";
    if (!latest || latest.draftId !== meta.draftId || latest.sha256 !== meta.baselineSha) return "A gyakorlás alapverziója már nem aktuális. Készíts új Startupot.";
  } else {
    const index = task.practiceIndex as { drafts?: { practiceId?: string }[]; publicIndex?: { practiceId?: string }[] };
    if (!Array.isArray(index.drafts) || !Array.isArray(index.publicIndex)) throw new Error("Invalid saved practice index");
    if (latest || [...index.drafts, ...index.publicIndex].some(row => row.practiceId === practiceId)) return "Ez a gyakorlásazonosító már szerepel a gyakorláskínálatban. Indíts átdolgozási feladatot.";
  }
  return null;
}

/** Cover-only package: the exact saved practice and current native kit; not a practice Result task. */
export function practiceCoverStartupFiles(draft: { draftId: string; createdAt: string; sha256: string; script: { practiceId: string; title: string; format: string } }, kit: { format: string; catalogueRevision: string | null; generatedAt: string }) : { context: StartupContext; files: StartupFile[] } {
  if (!YASURAGI_DRAFT_ID.test(draft.draftId) || !/^[a-f0-9]{64}$/.test(draft.sha256) || startupHash(JSON.stringify(draft.script)) !== draft.sha256 || draft.script.format !== "yasuragi.practice.v2" || kit.format !== "yasuragi.authoring-kit.v2" || !kit.catalogueRevision) throw new Error("Invalid cover source");
  const limitations = ["Ez egy konkrét mentett tervezet borítófeladata, nem gyakorlás-Result import. Az aktuális Authoring Kit képi és tartalmi referenciaként szolgál.", "A borítót a kiinduló tervezet szerkesztőjében ellenőrizd, csatold és explicit új tervezetverzióként mentsd. A kép nem publikálható automatikusan.", "A ZIP letöltésenként az aktuális kitből készül; nem külön mentett borítóledger. A featuredPoseIds javaslat külön szerzői módosítás, nem automatikus import."];
  const files: StartupFile[] = [
    { path: "TASK.md", role: "task-brief", bytes: Buffer.from(`# Yasuragi – gyakorlásborító\n\n${draft.script.title}\nTervezet: ${draft.draftId}\n\nA Yasuragi Cover Studio jóváhagyott festészeti stílusában készíts önálló, karaktermentes, a konkrét gyakorlás hangulatához illő borítóillusztrációt. Használd a teljes natív practice.json-t és authoring-kit.json-t. A kimenet felülvizsgálatra szánt kép, nem kész elfogadás vagy kiadás. Ne módosítsd a gyakorlás JSON-ját automatikusan.\n\n${limitations.map(x => `- ${x}`).join("\n")}\n`) },
    { path: "practice.json", role: "native-practice", bytes: startupJson(draft.script) },
    { path: "authoring-kit.json", role: "native-startup", bytes: startupJson(kit) },
    { path: "draft-identity.json", role: "source-identity", bytes: startupJson({ draftId: draft.draftId, sha256: draft.sha256, createdAt: draft.createdAt, catalogueRevision: kit.catalogueRevision }) },
  ];
  const baseSha = startupHash(startupJson({ draftId: draft.draftId, draftSha: draft.sha256, kit }));
  return { context: { taskId: `cover-${draft.draftId.slice(0,-5)}-${baseSha.slice(0,12)}`, module: "yasuragi", task: "practice-cover", createdAt: kit.generatedAt, baseSha, targetIds: [draft.script.practiceId], relatedIds: [], context: "Konkrét immutábilis v2 tervezet és natív kit", nativeFormat: "yasuragi.practice.v2 + yasuragi.authoring-kit.v2", resultFormat: "PNG | WebP (privát natív képátvétel)", imageSlots: ["practice-cover"], limitations }, files };
}
