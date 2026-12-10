import type { Pose } from "@/lib/yogiKnowledgeSchema";
import { resolveYogiImageUrl } from "@/lib/yogiImageUrl";
import { ALLOWED_PROPS } from "@/lib/yogiPropCatalog";
import { publicPoseImageUrl } from "./practice-public-image.ts";
import { inspectPracticeV2 } from "./practice-v2-validator.ts";
import type { V2Practice } from "./practice-v2-types.ts";
import type { PosePreview } from "./practice-types.ts";
import { activeV2HoldSwitchPoseIds, type V2HoldSwitchGuides } from "./practice-v2-hold-switch.ts";

export type KclV2InventoryBlocker = { code: "STRUCTURE" | "EQUIPMENT" | "POSE_MISSING" | "POSE_CONTENT" | "POSE_IMAGE"; poseId?: string; detail: string };

/** Local trial guides use the same verified pose and image evidence as content acceptance. */
export function buildKclV2HoldSwitchGuides(script: V2Practice, library: readonly Pose[], previews: Readonly<Record<string, PosePreview>>,
  verifiedImagePoseIds: ReadonlySet<string>): V2HoldSwitchGuides {
  const byId = new Map(library.map(pose => [pose.id, pose]));
  const guides: V2HoldSwitchGuides = {};
  for (const id of activeV2HoldSwitchPoseIds(script)) {
    const pose = byId.get(id), preview = previews[id];
    if (!pose || pose.status !== "active" || !["verified", "published"].includes(pose.content_status) ||
      pose.mannequin_angled?.status !== "verified" || !verifiedImagePoseIds.has(id) || !preview?.imageUrl ||
      ![pose.name_hu, pose.setup, pose.entry, pose.exit, pose.pain_notes].every(value => typeof value === "string" && value.trim()))
      throw new Error(`Local v2 hold-switch dependency missing: ${id}`);
    guides[id] = { name: pose.name_hu, imageUrl: preview.imageUrl, setup: pose.setup, entry: pose.entry, exit: pose.exit,
      painNotes: pose.pain_notes, validated: pose.validated };
  }
  return guides;
}

/** All live paths come from the native v2 DAG validator. Blocked future references stay visible but do not grant publication. */
export function inspectKclV2Inventory(script: V2Practice, library: readonly Pose[], verifiedImagePoseIds: ReadonlySet<string> = new Set()) {
  const { report } = inspectPracticeV2(script, { equipmentKeys: ALLOWED_PROPS });
  const requiredPoseIds = report.requiredPoseIds;
  const alternativePoseIds = report.optionalPoseIds;
  const active = new Set([...requiredPoseIds, ...alternativePoseIds]);
  const allReferenced = new Set<string>();
  const addOption = (option: { imagePoseId: string; requiresPoseIds?: string[] }) => {
    allReferenced.add(option.imagePoseId);
    option.requiresPoseIds?.forEach(id => allReferenced.add(id));
  };
  if (script.entry.type === "prestart_choice") script.entry.options.forEach(addOption);
  for (const node of script.nodes) {
    if (node.type === "hold") { allReferenced.add(node.poseId); node.alternatives?.forEach(id => allReferenced.add(id)); }
    else if (node.type === "sequence") { node.poseIds.forEach(id => allReferenced.add(id)); node.substitutions?.forEach(item => item.poseIds.forEach(id => allReferenced.add(id))); }
    else node.options.forEach(addOption);
    if (node.type !== "choice" && node.timing.mode === "self_paced") node.timing.exit.steps?.forEach(step => step.poseIds.forEach(id => allReferenced.add(id)));
  }
  const blockedFuturePoseIds = [...allReferenced].filter(id => !active.has(id)).sort();
  const equipment = new Set(script.catalogue.equipmentKeys ?? []);
  for (const node of script.nodes) if (node.type !== "choice") node.guidance.equipment?.forEach(item => equipment.add(item.catalogKey));
  const equipmentKeys = [...equipment].sort((a, b) => a.localeCompare(b, "hu"));
  const blockers: KclV2InventoryBlocker[] = [];
  if (!report.ok || report.availableRouteCount < 1) blockers.push({ code: "STRUCTURE", detail: "A natív v2 szerkezet vagy elérhető útvonal hibás." });
  for (const key of equipmentKeys) if (!ALLOWED_PROPS.includes(key)) blockers.push({ code: "EQUIPMENT", detail: `Ismeretlen eszközkulcs: ${key}` });
  const byId = new Map(library.map(pose => [pose.id, pose]));
  const poses = [...active].sort().map(id => {
    const pose = byId.get(id);
    const resolved = resolveYogiImageUrl(pose?.mannequin_angled?.asset_ref);
    const imageUrl = publicPoseImageUrl(resolved) ??
      (/^\/api\/admin\/kcl\/yasuragi\/image\/[a-f0-9]{64}\.(?:png|webp)$/.test(resolved) ? resolved : null);
    if (!pose) blockers.push({ code: "POSE_MISSING", poseId: id, detail: `Hiányzó ászana: ${id}` });
    else {
      if (pose.status !== "active" || !["verified", "published"].includes(pose.content_status))
        blockers.push({ code: "POSE_CONTENT", poseId: id, detail: `Az ászana tartalma nem elfogadott: ${id}` });
      if (pose.mannequin_angled?.status !== "verified" || !imageUrl || !verifiedImagePoseIds.has(id))
        blockers.push({ code: "POSE_IMAGE", poseId: id, detail: `A megfelelő ászanakép bájtjai nem igazoltak: ${id}` });
    }
    return { id, role: requiredPoseIds.includes(id) ? "required" as const : "alternative" as const,
      imageUrl, imageStatus: pose?.mannequin_angled?.status ?? "missing", contentStatus: pose?.content_status ?? "missing",
      validatedLegacy: pose?.validated ?? null };
  });
  return { format: "kcl.yasuragi.v2-inventory.v1" as const, practiceId: script.practiceId, version: script.version,
    routeCount: report.availableRouteCount, requiredPoseIds, alternativePoseIds, blockedFuturePoseIds, equipmentKeys,
    poses, blockers, readyForOwnerReview: blockers.length === 0 };
}
