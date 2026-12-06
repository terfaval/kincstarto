/** AK03/1: editorial catalogue families, NOT executable practice alternatives. */
export const POSE_FAMILY_PILOT_FORMAT = "yasuragi.pose-families.pilot.v1";
export const POSE_FAMILY_RELATION_KINDS = [
  "related_movement", "functional_relative", "functional_alternative",
  "movement_from_base", "sequence_component",
] as const;
export type PoseFamilyRelationKind = typeof POSE_FAMILY_RELATION_KINDS[number];
export type PoseFamilyMember = { poseId: string; differenceHu: string };
export type PoseFamily = {
  familyId: string;
  labelHu: string;
  representativePoseId: string;
  rationaleHu: string;
  members: PoseFamilyMember[];
};
export type PoseFamilyRelation = {
  fromPoseId: string;
  toPoseId: string;
  kind: PoseFamilyRelationKind;
  rationaleHu: string;
};
export type PoseFamilyPilot = {
  format: typeof POSE_FAMILY_PILOT_FORMAT;
  status: "proposal_only";
  sourceCatalogueRevision: string;
  sourceGeneratedAt: string;
  families: PoseFamily[];
  relations: PoseFamilyRelation[];
};
// Minimal, explicitly projected canonical metadata. No asset references or mutable pose payloads.
export type PoseFamilyPose = {
  poseId: string;
  nameHu: string;
  status: "draft" | "active" | "archived";
  contentStatus: "draft" | "verified" | "published" | "archived";
  validated: boolean;
  imageReady: boolean;
};
export class PoseFamilyContractError extends Error {}

const POSE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const FAMILY_ID = /^family_[a-z0-9][a-z0-9_]{0,63}$/;
const relationKinds = new Set<string>(POSE_FAMILY_RELATION_KINDS);
const fail = (message: string): never => { throw new PoseFamilyContractError(message); };
function object(value: unknown, keys: readonly string[], label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) {
    return fail(`${label}: invalid object`);
  }
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== keys.length || keys.some(k => !Object.prototype.hasOwnProperty.call(row, k))) {
    return fail(`${label}: unexpected or missing fields`);
  }
  return row;
}
function text(value: unknown, max: number, label: string): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) return fail(`${label}: invalid text`);
  return value;
}
function id(value: unknown, pattern: RegExp, label: string): string {
  if (typeof value !== "string" || !pattern.test(value)) return fail(`${label}: invalid id`);
  return value;
}
function list(value: unknown, min: number, max: number, label: string): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) return fail(`${label}: invalid list length`);
  return value;
}

/** Strict proposal contract: no implicit members, singleton groups, duplicate membership or publication fields. */
export function parsePoseFamilyPilot(value: unknown): PoseFamilyPilot {
  const root = object(value, ["format", "status", "sourceCatalogueRevision", "sourceGeneratedAt", "families", "relations"], "pilot");
  if (root.format !== POSE_FAMILY_PILOT_FORMAT || root.status !== "proposal_only") return fail("Unsupported family pilot format/status");
  const sourceCatalogueRevision = text(root.sourceCatalogueRevision, 512, "sourceCatalogueRevision");
  const sourceGeneratedAt = text(root.sourceGeneratedAt, 64, "sourceGeneratedAt");
  if (!Number.isFinite(Date.parse(sourceGeneratedAt))) return fail("Invalid sourceGeneratedAt");
  const familyIds = new Set<string>();
  const memberships = new Set<string>();
  const families = list(root.families, 0, 512, "families").map(raw => {
    const row = object(raw, ["familyId", "labelHu", "representativePoseId", "rationaleHu", "members"], "family");
    const familyId = id(row.familyId, FAMILY_ID, "familyId");
    if (familyIds.has(familyId)) return fail(`Duplicate family: ${familyId}`);
    familyIds.add(familyId);
    const representativePoseId = id(row.representativePoseId, POSE_ID, "representativePoseId");
    const members = list(row.members, 2, 32, "members").map(rawMember => {
      const member = object(rawMember, ["poseId", "differenceHu"], "member");
      const poseId = id(member.poseId, POSE_ID, "member.poseId");
      if (memberships.has(poseId)) return fail(`Duplicate membership: ${poseId}`);
      memberships.add(poseId);
      return { poseId, differenceHu: text(member.differenceHu, 1000, "differenceHu") };
    });
    if (!members.some(m => m.poseId === representativePoseId)) return fail(`Representative outside family: ${familyId}`);
    return { familyId, representativePoseId, labelHu: text(row.labelHu, 160, "labelHu"), rationaleHu: text(row.rationaleHu, 2000, "rationaleHu"), members };
  });
  const edges = new Set<string>();
  const relations = list(root.relations, 0, 4096, "relations").map(raw => {
    const row = object(raw, ["fromPoseId", "toPoseId", "kind", "rationaleHu"], "relation");
    const fromPoseId = id(row.fromPoseId, POSE_ID, "fromPoseId");
    const toPoseId = id(row.toPoseId, POSE_ID, "toPoseId");
    if (fromPoseId === toPoseId) return fail(`Self relation: ${fromPoseId}`);
    if (typeof row.kind !== "string" || !relationKinds.has(row.kind)) return fail("Unknown relation kind");
    const kind = row.kind as PoseFamilyRelationKind;
    const key = `${fromPoseId}|${toPoseId}|${kind}`;
    if (edges.has(key)) return fail(`Duplicate relation: ${key}`);
    edges.add(key);
    return { fromPoseId, toPoseId, kind, rationaleHu: text(row.rationaleHu, 2000, "relation.rationaleHu") };
  });
  return { format: POSE_FAMILY_PILOT_FORMAT, status: "proposal_only", sourceCatalogueRevision, sourceGeneratedAt, families, relations };
}

type Diagnostic = {
  severity: "error" | "notice";
  code: "missing_family_member" | "missing_relation_pose" | "not_active_published" | "image_not_ready" | "source_revision_changed";
  poseId?: string;
  familyId?: string;
  relationIndex?: number;
};

/** Resolve against ONE current canonical snapshot, without applying or repairing any catalogue data.
 * Missing references remain visible and block reference integrity; no inferred replacement representative.
 * A different pose revision is a provenance notice, not approval of the new geometry or an apply token.
 */
export function buildPoseFamilyReview(value: unknown, poses: readonly PoseFamilyPose[], catalogueRevision: string) {
  const pilot = parsePoseFamilyPilot(value);
  const byId = new Map<string, PoseFamilyPose>();
  for (const pose of poses) {
    const poseId = id(pose.poseId, POSE_ID, "catalogue.poseId");
    if (byId.has(poseId)) return fail(`Duplicate canonical pose: ${poseId}`);
    // Explicit projection protects against callers with richer records at runtime.
    byId.set(poseId, { poseId, nameHu: pose.nameHu, status: pose.status, contentStatus: pose.contentStatus,
      validated: pose.validated === true, imageReady: pose.imageReady === true });
  }
  const diagnostics: Diagnostic[] = [];
  const sourceRevisionMatches = pilot.sourceCatalogueRevision === catalogueRevision;
  if (!sourceRevisionMatches) diagnostics.push({ severity: "notice", code: "source_revision_changed" });
  const assigned = new Set<string>();
  const families = pilot.families.map(family => {
    const members = family.members.map(member => {
      const pose = byId.get(member.poseId) ?? null;
      if (!pose) diagnostics.push({ severity: "error", code: "missing_family_member", poseId: member.poseId, familyId: family.familyId });
      else {
        assigned.add(member.poseId);
        if (pose.status !== "active" || pose.contentStatus !== "published") diagnostics.push({ severity: "notice", code: "not_active_published", poseId: member.poseId, familyId: family.familyId });
        if (!pose.imageReady) diagnostics.push({ severity: "notice", code: "image_not_ready", poseId: member.poseId, familyId: family.familyId });
      }
      return { ...member, isRepresentative: member.poseId === family.representativePoseId, pose };
    });
    return { ...family, members, referencesValid: members.every(member => member.pose !== null) };
  });
  const relations = pilot.relations.map((relation, relationIndex) => {
    const fromPose = byId.get(relation.fromPoseId) ?? null;
    const toPose = byId.get(relation.toPoseId) ?? null;
    for (const poseId of [relation.fromPoseId, relation.toPoseId]) {
      if (!byId.has(poseId)) diagnostics.push({ severity: "error", code: "missing_relation_pose", poseId, relationIndex });
    }
    return { ...relation, fromPose, toPose, referencesValid: fromPose !== null && toPose !== null };
  });
  const standalonePoseIds = [...byId.keys()].filter(poseId => !assigned.has(poseId));
  return {
    format: "yasuragi.pose-families.review.v1" as const,
    mode: "review_only" as const,
    status: "proposal_only" as const,
    saved: false as const,
    runtimeAlternatives: false as const,
    catalogueRevision,
    sourceCatalogueRevision: pilot.sourceCatalogueRevision,
    sourceGeneratedAt: pilot.sourceGeneratedAt,
    sourceRevisionMatches,
    referencesValid: diagnostics.every(d => d.severity !== "error"),
    counts: { catalogue: byId.size, families: families.length, assigned: assigned.size, standalone: standalonePoseIds.length, relations: relations.length },
    families, relations, standalonePoseIds, diagnostics,
  };
}
