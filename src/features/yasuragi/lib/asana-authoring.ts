import type { Pose } from "@/lib/yogiKnowledgeSchema";
import { buildEquipmentAuthoringPolicy } from "../../../lib/yogiPropCatalog.ts";
import { ASANA_LIST_KEYS, ASANA_TEXT_KEYS } from "./asana-studio.ts";

/** U07b is deliberately a read-only contract. No pose, image or publication writes. */
export const ASANA_AUTHORING_FORMAT = "yasuragi.asana.result.v1";
export const ASANA_STARTUP_FORMAT = "yasuragi.asana.startup.v1";
export const MAX_ASANA_UPDATES = 32;
export const MAX_ASANA_PROPOSALS = 16;
export const ASANA_AUTHORABLE_KEYS = [
  ...ASANA_TEXT_KEYS, ...ASANA_LIST_KEYS,
  "duration", "category", "level", "purpose", "related_pose_ids", "anatomy_refs",
] as const;
export type AsanaAuthorableKey = typeof ASANA_AUTHORABLE_KEYS[number];
const keys = new Set<string>(ASANA_AUTHORABLE_KEYS);
const stringKeys = new Set<string>([...ASANA_TEXT_KEYS, "category", "level"]);
const listKeys = new Set<string>([...ASANA_LIST_KEYS, "purpose", "related_pose_ids", "anatomy_refs"]);
const idPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const own = (value: object, name: string) => Object.prototype.hasOwnProperty.call(value, name);
const plain = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype);
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (plain(value)) return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  return value;
}
const same = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
export class AsanaAuthoringError extends Error {}

export function createAsanaStartup(poses: readonly Pose[], revision: string, generatedAt: string) {
  const catalogue = poses.map((pose) => ({
    id: pose.id, slug: pose.slug, status: pose.status, contentStatus: pose.content_status,
    validated: pose.validated, imageReady: pose.mannequin_angled?.status === "verified" && Boolean(pose.mannequin_angled.asset_ref),
    fields: Object.fromEntries(ASANA_AUTHORABLE_KEYS.map((key) => [key, pose[key]])),
  }));
  return {
    format: ASANA_STARTUP_FORMAT, generatedAt, baseRevision: revision,
    purpose: "Meglévő ászanák szerkesztői javítása és új, jóváhagyatlan ászanajavaslatok előkészítése.",
    instruction: "A Result JSON kizárólag javaslat. Képeket, validálást, státuszt és publikációt soha ne módosíts. A props mező szerkesztésekor kövesd az equipmentPolicy szabályait; a lehetséges használatot a modifications szövegében konkretizáld. A meglévő régi kulcsokat ne cseréld felülvizsgálat nélkül.",
    maxUpdates: MAX_ASANA_UPDATES, maxPoseProposals: MAX_ASANA_PROPOSALS,
    editableFields: [...ASANA_AUTHORABLE_KEYS],
    equipmentPolicy: buildEquipmentAuthoringPolicy(),
    resultTemplate: { format: ASANA_AUTHORING_FORMAT, baseRevision: revision, updates: [], poseProposals: [] },
    proposalContract: "A poseProposals minden eleme {poseId,record,illustration:{brief}}; a teljes recordnak érvényes, képnélküli és nem validált draft PoseSchema-adatlapnak kell lennie. Azonosítók és slugok nem ütközhetnek.",
    catalogue,
  };
}

function checkedPatch(changes: unknown): Partial<Pose> {
  if (!plain(changes) || Object.keys(changes).length === 0) throw new AsanaAuthoringError("Hiányzó vagy üres módosítási mezők.");
  const candidate: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(changes)) {
    if (!keys.has(key)) throw new AsanaAuthoringError(`Nem authorolható mező: ${key.slice(0, 60)}`);
    if (key === "duration") {
      if (!plain(value) || Object.keys(value).sort().join("|") !== "max_seconds|min_seconds" ||
        !Number.isSafeInteger(value.min_seconds) || !Number.isSafeInteger(value.max_seconds) ||
        (value.min_seconds as number) < 1 || (value.max_seconds as number) < (value.min_seconds as number)) {
        throw new AsanaAuthoringError("Az időtartamhoz egész, pozitív min_seconds és max_seconds szükséges.");
      }
    } else if (stringKeys.has(key)) {
      if (key === "sanskrit_name" && value === null) { /* accepted optional field */ }
      else if (typeof value !== "string" || value.length > 5000 || !value.trim()) throw new AsanaAuthoringError(`Hibás szövegmező: ${key}`);
    } else if (listKeys.has(key)) {
      if (!Array.isArray(value) || value.length > 60 || value.some((part) => typeof part !== "string" || part.length > 600 || !part.trim())) {
        throw new AsanaAuthoringError(`Hibás lista: ${key}`);
      }
    }
    candidate[key] = value;
  }
  return candidate as Partial<Pose>;
}

export type AsanaUpdatePreview = { poseId: string; nameHu: string; fields: string[]; before: Pose; after: Pose };
export type AsanaProposalPreview = { poseId: string; record: unknown; illustration: { brief: string } };
export type AsanaPreviewPlan = {
  baseRevision: string; changes: AsanaUpdatePreview[]; proposals: AsanaProposalPreview[];
  unchanged: number;
};

/** Strict, bounded preflight. The result is not persisted by this function or the U07b endpoint. */
export function planAsanaResult(source: unknown, poses: readonly Pose[], revision: string): AsanaPreviewPlan {
  if (!plain(source) || Object.keys(source).some((k) => !["format", "baseRevision", "updates", "poseProposals"].includes(k)) ||
      source.format !== ASANA_AUTHORING_FORMAT || typeof source.baseRevision !== "string" ||
      !Array.isArray(source.updates) || !Array.isArray(source.poseProposals)) {
    throw new AsanaAuthoringError("Érvénytelen ászana Result JSON szerkezet.");
  }
  if (source.baseRevision !== revision) throw new AsanaAuthoringError("Az ászanatár revíziója megváltozott. Friss Startup Kit szükséges.");
  if (source.updates.length > MAX_ASANA_UPDATES || source.poseProposals.length > MAX_ASANA_PROPOSALS) {
    throw new AsanaAuthoringError("Túl sok módosítás vagy új ászanajavaslat.");
  }
  const byId = new Map(poses.map((pose) => [pose.id, pose]));
  const seen = new Set<string>();
  const changes: AsanaUpdatePreview[] = [];
  let unchanged = 0;
  for (const update of source.updates as unknown[]) {
    if (!plain(update) || Object.keys(update).sort().join("|") !== "changes|poseId" ||
        typeof update.poseId !== "string" || !idPattern.test(update.poseId) || seen.has(update.poseId)) {
      throw new AsanaAuthoringError("Ismételt vagy érvénytelen módosítási azonosító.");
    }
    seen.add(update.poseId);
    const existing = byId.get(update.poseId);
    if (!existing) throw new AsanaAuthoringError(`Nem létező ászana: ${update.poseId}`);
    const patch = checkedPatch(update.changes);
    const fields = Object.keys(patch).filter((key) => !same(existing[key as AsanaAuthorableKey], patch[key as AsanaAuthorableKey]));
    if (!fields.length) { unchanged++; continue; }
    const candidate = { ...existing, ...patch } as Pose;
    changes.push({ poseId: existing.id, nameHu: existing.name_hu, fields, before: existing, after: candidate });
  }
  const proposals: AsanaProposalPreview[] = [];
  for (const proposal of source.poseProposals as unknown[]) {
    if (!plain(proposal) || Object.keys(proposal).sort().join("|") !== "illustration|poseId|record" ||
        typeof proposal.poseId !== "string" || !idPattern.test(proposal.poseId) || seen.has(proposal.poseId) ||
        !plain(proposal.illustration) || Object.keys(proposal.illustration).join("|") !== "brief" ||
        typeof proposal.illustration.brief !== "string" || !proposal.illustration.brief.trim() || proposal.illustration.brief.length > 5000 ||
        !plain(proposal.record)) throw new AsanaAuthoringError("Érvénytelen vagy ismételt új ászanajavaslat.");
    seen.add(proposal.poseId);
    proposals.push({ poseId: proposal.poseId, record: proposal.record, illustration: { brief: proposal.illustration.brief } });
  }
  return { baseRevision: revision, changes, proposals, unchanged };
}
