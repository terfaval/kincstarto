import "server-only";
import { kclSourceMode } from "@/lib/kclWorkspace";
import { AUTHORING_PROPS } from "@/lib/yogiPropCatalog";
import type { V2Practice } from "./practice-v2-types";
import type { V2ValidationReport } from "./practice-v2-validator";

/** The pilot can only run alongside the published, read-only Yasuragi catalogue. */
export function cloudDraftsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.KCL02_YASURAGI_CLOUD_DRAFTS === "1" && kclSourceMode("yasuragi", env) === "repo";
}

export function cloudDraftsRequired(env: NodeJS.ProcessEnv = process.env): boolean {
  return kclSourceMode("yasuragi", env) === "repo";
}

/** Fail closed even when a caller skips the browser's preflight. */
export function cloudPracticeBlockers(script: V2Practice | null, report: V2ValidationReport): string[] {
  if (!script) return ["Érvénytelen v2 gyakorlás."];
  const problems: string[] = [];
  if (report.previewImagesAvailable !== true) problems.push("Hiányzó vagy nem elérhető ászanakép.");
  if (report.warnings.some(item => item.code === "UNKNOWN_EQUIPMENT" || item.code === "LEGACY_EQUIPMENT"))
    problems.push("Ismeretlen vagy legacy eszközkulcs.");
  const keys = new Set(AUTHORING_PROPS);
  if (script.catalogue.equipmentKeys?.some(key => !keys.has(key))) problems.push("Nem támogatott eszköz a katalógusban.");
  if (script.catalogue.coverAssetId) problems.push("Online borító még nem támogatott.");
  return problems;
}
