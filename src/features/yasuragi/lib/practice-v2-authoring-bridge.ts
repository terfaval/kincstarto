import { inspectPracticeV2, type V2Issue, type V2ValidationReport } from "./practice-v2-validator.ts";
import type { V2Practice } from "./practice-v2-types.ts";

/** V2 authoring envelope: proposals are WORK ITEMS, never library writes or permissions. */
export const YASURAGI_V2_AUTHORING_FORMAT = "yasuragi.authoring.v2" as const;
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const obj = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export type V2PoseProposalSource = {
  poseId: string;
  record: unknown;
  illustration: { brief: string };
};
export type V2AuthoringSource = {
  format: typeof YASURAGI_V2_AUTHORING_FORMAT;
  status: "draft";
  projectId: string;
  practice: V2Practice;
  poseProposals: V2PoseProposalSource[];
};
export type V2AuthoringParsed = {
  kind: "direct" | "unified" | "unsupported";
  practice: unknown;
  projectId: string | null;
  proposals: V2PoseProposalSource[];
  errors: V2Issue[];
};
export type V2PoseDependency = {
  poseId: string;
  required: boolean;
  label: string;
  state: "active_illustrated" | "active_no_image" | "inactive" | "proposed" | "missing";
  validated: boolean;
  proposal: boolean;
};
export type V2AuthoringPreflight = {
  format: "yasuragi.v2-authoring-preflight.v1";
  mode: "direct" | "unified" | "unsupported";
  projectId: string | null;
  ok: boolean;
  proposalCount: number;
  /** A failed or nonempty proposal package is NEVER written by this workflow. */
  canSavePracticeOnly: boolean;
  errors: V2Issue[];
  warnings: V2Issue[];
  dependencies: V2PoseDependency[];
  comparison: V2DraftComparison | null;
};
export type V2DraftComparison = {
  draftId: string;
  samePracticeId: boolean;
  changed: boolean;
  addedNodeIds: string[];
  removedNodeIds: string[];
  changedNodeIds: string[];
  metadataChanged: boolean;
  entryChanged: boolean;
  titleChanged: boolean;
  versionChanged: boolean;
};

/** Fail closed on unknown envelope fields. Direct v2 follows the existing validator unchanged. */
export function parseV2AuthoringSource(source: unknown): V2AuthoringParsed {
  if (obj(source) && source.format === "yasuragi.practice.v2")
    return { kind: "direct", practice: source, projectId: null, proposals: [], errors: [] };
  if (!obj(source) || source.format !== YASURAGI_V2_AUTHORING_FORMAT)
    return { kind: "unsupported", practice: null, projectId: null, proposals: [], errors: [{ path: "format", code: "FORMAT", message: "yasuragi.practice.v2 vagy yasuragi.authoring.v2 szükséges." }] };
  const errors: V2Issue[] = [];
  const fail = (path: string, code: string, message: string) => errors.push({ path, code, message });
  for (const key of Object.keys(source)) if (!["format", "status", "projectId", "practice", "poseProposals"].includes(key))
    fail(key, "UNKNOWN_FIELD", "Ismeretlen mező az egységes v2 csomagban.");
  if (source.status !== "draft") fail("status", "STATUS", "Csak draft csomag fogadható el.");
  if (typeof source.projectId !== "string" || !ID.test(source.projectId)) fail("projectId", "ID", "Érvényes, 1–80 karakteres projektazonosító szükséges.");
  const proposals: V2PoseProposalSource[] = [];
  if (!Array.isArray(source.poseProposals) || source.poseProposals.length > 32)
    fail("poseProposals", "PROPOSALS", "0–32 pózjavaslatot tartalmazó lista szükséges.");
  else {
    const ids = new Set<string>();
    source.poseProposals.forEach((candidate: unknown, index: number) => {
      const path = `poseProposals[${index}]`;
      if (!obj(candidate) || Object.keys(candidate).some(key => !["poseId", "record", "illustration"].includes(key))) {
        fail(path, "PROPOSAL", "A javaslat kizárólag poseId, record és illustration mezőt tartalmazhat."); return;
      }
      if (typeof candidate.poseId !== "string" || !ID.test(candidate.poseId) || ids.has(candidate.poseId)) {
        fail(`${path}.poseId`, "POSE_ID", "Érvényes és egyedi pózazonosító szükséges."); return;
      }
      ids.add(candidate.poseId);
      if (!obj(candidate.record) || !obj(candidate.illustration) ||
          Object.keys(candidate.illustration).some(key => key !== "brief") ||
          typeof candidate.illustration.brief !== "string" || candidate.illustration.brief.trim().length < 20 || candidate.illustration.brief.length > 3000) {
        fail(path, "PROPOSAL", "Teljes pózadatlap és 20–3000 karakteres képi brief szükséges."); return;
      }
      proposals.push({ poseId: candidate.poseId, record: candidate.record, illustration: { brief: candidate.illustration.brief } });
    });
  }
  return { kind: "unified", practice: source.practice, projectId: typeof source.projectId === "string" ? source.projectId : null, proposals, errors };
}

/** No data mutation; use the real v2 topology contract for pose inventory and validation. */
export function buildV2PoseDependencies(
  report: Pick<V2ValidationReport, "requiredPoseIds" | "optionalPoseIds">,
  library: readonly { id: string; name_hu: string; status: string; validated: boolean; imageUrl: string | null }[],
  proposals: readonly { poseId: string; nameHu: string }[],
): V2PoseDependency[] {
  const live = new Map(library.map(pose => [pose.id, pose]));
  const proposed = new Map(proposals.map(proposal => [proposal.poseId, proposal]));
  return [...report.requiredPoseIds.map(poseId => ({ poseId, required: true })),
    ...report.optionalPoseIds.map(poseId => ({ poseId, required: false }))].map(({ poseId, required }) => {
    const pose = live.get(poseId);
    const proposal = proposed.get(poseId);
    const state = pose ? pose.status !== "active" ? "inactive" : pose.imageUrl ? "active_illustrated" : "active_no_image"
      : proposal ? "proposed" : "missing";
    return { poseId, required, label: pose?.name_hu ?? proposal?.nameHu ?? poseId,
      state, validated: pose?.validated === true, proposal: Boolean(proposal) };
  });
}

/** Canonical object keys: formatting/key order must not produce false semantic changes. */
const stable = (value: unknown): string => JSON.stringify(value, (_key, item: unknown) =>
  obj(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);

/** Report identifiers/counts only; never emit a private baseline practice body. */
export function compareV2PracticeVersions(candidate: V2Practice, baseline: V2Practice, draftId: string): V2DraftComparison {
  const base = new Map(baseline.nodes.map(node => [node.id, node]));
  const next = new Map(candidate.nodes.map(node => [node.id, node]));
  return {
    draftId, samePracticeId: candidate.practiceId === baseline.practiceId,
    changed: stable(candidate) !== stable(baseline),
    addedNodeIds: candidate.nodes.filter(node => !base.has(node.id)).map(node => node.id),
    removedNodeIds: baseline.nodes.filter(node => !next.has(node.id)).map(node => node.id),
    changedNodeIds: candidate.nodes.filter(node => base.has(node.id) && stable(node) !== stable(base.get(node.id))).map(node => node.id),
    metadataChanged: stable(candidate.catalogue) !== stable(baseline.catalogue),
    entryChanged: stable(candidate.entry) !== stable(baseline.entry),
    titleChanged: candidate.title !== baseline.title,
    versionChanged: candidate.version !== baseline.version,
  };
}

export function inspectV2AuthoringStructure(source: unknown) {
  const parsed = parseV2AuthoringSource(source);
  const validation = inspectPracticeV2(parsed.practice);
  return { parsed, validation };
}
