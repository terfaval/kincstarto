import { createHash } from "node:crypto";
import { YASURAGI_TASK_ID, type PracticeTaskBinding } from "../../../lib/kclYasuragiAuthoringCore.ts";
import { parseV2AuthoringSource, type V2AuthoringSource } from "./practice-v2-authoring-bridge.ts";
import { inspectPracticeV2 } from "./practice-v2-validator.ts";

/** U02: an authoring project is ONE immutable bundle; never a live pose or released practice. */
export const V2_AUTHORING_PROJECT_FORMAT = "yasuragi.v2-authoring-project.v1" as const;
export const V2_AUTHORING_PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
export const V2_AUTHORING_BASELINE_ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
const HASH = /^[a-f0-9]{64}$/;
const obj = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

export type V2AuthoringBaseline = { draftId: string; sha256: string };
export type SavedV2AuthoringProject = {
  format: typeof V2_AUTHORING_PROJECT_FORMAT;
  projectId: string;
  createdAt: string;
  sha256: string;
  source: V2AuthoringSource;
  baseline: V2AuthoringBaseline | null;
  taskBinding?: PracticeTaskBinding;
};
export type V2AuthoringProjectSummary = {
  projectId: string; createdAt: string; sha256: string; practiceId: string; title: string;
  proposalCount: number; baselineDraftId: string | null;
};

/** Stable hashing prevents whitespace and JSON-key order from manufacturing a new version. */
export function canonicalV2ProjectJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => obj(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
}
function validTaskBinding(value: unknown): value is PracticeTaskBinding {
  return obj(value) && Object.keys(value).sort().join("|") === "baseSha|taskId" && typeof value.taskId === "string" && YASURAGI_TASK_ID.test(value.taskId) && typeof value.baseSha === "string" && HASH.test(value.baseSha);
}
export function v2AuthoringProjectDigest(source: V2AuthoringSource, baseline: V2AuthoringBaseline | null, taskBinding?: PracticeTaskBinding): string {
  return createHash("sha256").update(canonicalV2ProjectJson({ source, baseline, ...(taskBinding ? { taskBinding } : {}) })).digest("hex");
}
export function createSavedV2AuthoringProject(source: V2AuthoringSource, baseline: V2AuthoringBaseline | null, createdAt: string, taskBinding?: PracticeTaskBinding): SavedV2AuthoringProject {
  if (taskBinding !== undefined && !validTaskBinding(taskBinding)) throw new Error("Érvénytelen Startup-kapcsolat.");
  if (!V2_AUTHORING_PROJECT_ID.test(source.projectId)) throw new Error("Érvénytelen GPT projektazonosító.");
  if (baseline && (!V2_AUTHORING_BASELINE_ID.test(baseline.draftId) || !HASH.test(baseline.sha256))) throw new Error("Érvénytelen alapverzió.");
  const parsed = parseV2AuthoringSource(source);
  if (parsed.kind !== "unified" || parsed.errors.length || parsed.proposals.length < 1 || !inspectPracticeV2(parsed.practice).report.ok)
    throw new Error("Csak teljes, szerkezetileg érvényes és pózjavaslatot tartalmazó v2 GPT projekt őrizhető meg.");
  if (!Number.isFinite(Date.parse(createdAt))) throw new Error("Érvénytelen időbélyeg.");
  return {
    format: V2_AUTHORING_PROJECT_FORMAT, projectId: source.projectId,
    createdAt, sha256: v2AuthoringProjectDigest(source, baseline, taskBinding), source, baseline, ...(taskBinding ? { taskBinding } : {}),
  };
}
export function parseSavedV2AuthoringProject(raw: string, expectedProjectId: string): SavedV2AuthoringProject {
  if (Buffer.byteLength(raw, "utf8") > 700_000) throw new Error("Túlméretezett privát GPT projekt.");
  const data: unknown = JSON.parse(raw);
  if (!obj(data) || !["baseline|createdAt|format|projectId|sha256|source", "baseline|createdAt|format|projectId|sha256|source|taskBinding"].includes(Object.keys(data).sort().join("|")) ||
      data.format !== V2_AUTHORING_PROJECT_FORMAT || data.projectId !== expectedProjectId ||
      typeof data.sha256 !== "string" || !HASH.test(data.sha256) ||
      typeof data.createdAt !== "string" || !Number.isFinite(Date.parse(data.createdAt)) ||
      !obj(data.source) || !obj(data.source.practice)) throw new Error("Sérült privát GPT projektrekord.");
  const baseline = data.baseline;
  if (baseline !== null && (!obj(baseline) || Object.keys(baseline).sort().join("|") !== "draftId|sha256" ||
      typeof baseline.draftId !== "string" || !V2_AUTHORING_BASELINE_ID.test(baseline.draftId) ||
      typeof baseline.sha256 !== "string" || !HASH.test(baseline.sha256))) throw new Error("Sérült v2 projektkapcsolat.");
  if (data.taskBinding !== undefined && !validTaskBinding(data.taskBinding)) throw new Error("Sérült Startup-kapcsolat.");
  const source = data.source as V2AuthoringSource;
  if (source.projectId !== expectedProjectId || v2AuthoringProjectDigest(source, baseline as V2AuthoringBaseline | null, data.taskBinding as PracticeTaskBinding | undefined) !== data.sha256)
    throw new Error("A privát GPT projekt ellenőrzőösszege hibás.");
  const parsed = parseV2AuthoringSource(source);
  if (parsed.kind !== "unified" || parsed.errors.length || parsed.proposals.length < 1 || !inspectPracticeV2(parsed.practice).report.ok)
    throw new Error("A tárolt GPT projekt szerkezete hibás.");
  return data as SavedV2AuthoringProject;
}
export function summarizeV2AuthoringProject(item: SavedV2AuthoringProject): V2AuthoringProjectSummary {
  return { projectId: item.projectId, createdAt: item.createdAt, sha256: item.sha256,
    practiceId: item.source.practice.practiceId, title: item.source.practice.title,
    proposalCount: item.source.poseProposals.length, baselineDraftId: item.baseline?.draftId ?? null };
}
