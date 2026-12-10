import type { PosePreview } from "./practice-types";
import type { V2HoldSwitch, V2Session } from "./practice-v2-runtime";
import type { V2HoldNode, V2Practice } from "./practice-v2-types";
import type { V2Issue } from "./practice-v2-validator";

/** A private, current catalogue projection, not authored transition copy or approval. */
export type V2HoldSwitchGuide = { name: string; imageUrl: string; setup: string; entry: string; exit: string; painNotes: string; validated: boolean };
export type V2HoldSwitchGuides = Record<string, V2HoldSwitchGuide>;
type SourcePose = { id: string; status: string; content_status: string; name_hu: string; setup: string; entry: string; exit: string; pain_notes: string; validated: boolean; mannequin_angled?: { status: string; asset_ref: string | null } };

const textReady = (s: unknown): s is string => typeof s === "string" && s.trim().length > 0;
const safeUrl = (s: unknown): s is string => typeof s === "string" && s.startsWith("/") && !s.startsWith("//") && !s.includes("..") && !s.includes("\\");

/** Hold alternatives reachable from the current entry, excluding blocked future branches. */
export function activeV2HoldSwitchPoseIds(script: V2Practice): Set<string> {
  const nodes = new Map(script.nodes.map(node => [node.id, node]));
  const pending = script.entry.type === "direct" ? [script.entry.nextNodeId]
    : script.entry.options.filter(option => option.availability !== "blocked_missing_pose").map(option => option.nextNodeId);
  const seen = new Set<string>(), poses = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const node = nodes.get(id);
    if (!node) continue;
    if (node.type === "choice") pending.push(...node.options.filter(option => option.availability !== "blocked_missing_pose").map(option => option.nextNodeId));
    else {
      pending.push(node.nextNodeId);
      if (node.type === "hold" && node.alternatives?.length) for (const poseId of [node.poseId, ...node.alternatives]) poses.add(poseId);
    }
  }
  return poses;
}

/** A server-resolved preview URL, not a loaded or approved image. */
export function hasV2ResolvedPoseImage(poseId: string, previews: Readonly<Record<string, PosePreview>>): boolean {
  return Object.hasOwn(previews, poseId) && previews[poseId]?.id === poseId && safeUrl(previews[poseId]?.imageUrl);
}

/** Same eligibility for authoring export, import diagnostics and the private player. Never proof of browser image loading. */
export function projectV2HoldSwitchInventory(all: readonly SourcePose[], previews: Readonly<Record<string, PosePreview>>, wanted?: ReadonlySet<string>): V2HoldSwitchGuides {
  const entries = all.flatMap(pose => {
    if ((wanted && !wanted.has(pose.id)) || !hasV2ResolvedPoseImage(pose.id, previews)) return [];
    const photo = previews[pose.id];
    if (pose.status !== "active" || pose.content_status !== "published" || pose.mannequin_angled?.status !== "verified" || !pose.mannequin_angled.asset_ref ||
      ![pose.name_hu, pose.setup, pose.entry, pose.exit, pose.pain_notes].every(textReady)) return [];
    return [[pose.id, { name: pose.name_hu, imageUrl: photo.imageUrl, setup: pose.setup, entry: pose.entry, exit: pose.exit, painNotes: pose.pain_notes, validated: pose.validated === true }] as const];
  });
  // Duplicate rows are ambiguous rather than an implicit last-wins authority.
  const counts = new Map<string, number>();
  for (const pose of all) counts.set(pose.id, (counts.get(pose.id) ?? 0) + 1);
  return Object.fromEntries(entries.filter(([id]) => counts.get(id) === 1));
}
/** Only already authored hold IDs, from the very same pose snapshot as preview images. */
export function buildV2HoldSwitchGuides(script: V2Practice, all: readonly SourcePose[], previews: Readonly<Record<string, PosePreview>>): V2HoldSwitchGuides {
  const wanted = new Set(script.nodes.flatMap(node => node.type === "hold" && node.alternatives?.length ? [node.poseId, ...node.alternatives] : []));
  return projectV2HoldSwitchInventory(all, previews, wanted);
}

/** Import warnings for declared alternatives on available paths. No changes to draft or availability. */
export function inspectV2HoldSwitchReadiness(script: V2Practice, all: readonly SourcePose[], previews: Readonly<Record<string, PosePreview>>): V2Issue[] {
  const guides = buildV2HoldSwitchGuides(script, all, previews);
  const byId = new Map(script.nodes.map((node, index) => [node.id, { node, index }]));
  const seen = new Set<string>();
  const pending = script.entry.type === "direct" ? [script.entry.nextNodeId] : script.entry.options.filter(option => option.availability !== "blocked_missing_pose").map(option => option.nextNodeId);
  const warnings: V2Issue[] = [];
  while (pending.length) {
    const id = pending.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const found = byId.get(id);
    if (!found) continue;
    const { node, index } = found;
    if (node.type === "choice") {
      pending.push(...node.options.filter(option => option.availability !== "blocked_missing_pose").map(option => option.nextNodeId));
      continue;
    }
    pending.push(node.nextNodeId);
    if (node.type !== "hold" || !node.alternatives?.length) continue;
    for (const poseId of [node.poseId, ...node.alternatives]) {
      if (!Object.hasOwn(guides, poseId)) warnings.push({
        path: `nodes[${index}].${poseId === node.poseId ? "poseId" : "alternatives"}`,
        code: "HOLD_SWITCH_UNAVAILABLE",
        message: `${node.name} (${node.id}): ${poseId} nem alkalmas a jelenlegi katalógusból feloldott vezetett váltásra. Ellenőrizd az aktív/published állapotot, a verified képet és a setup, entry, exit, pain_notes mezőket. ${poseId === node.poseId ? "Az alapváltozat hiánya miatt ebből a tartásból a váltás nem indulhat." : "Ez a változat a lejátszóban nem választható."}`,
      });
    }
  }
  return warnings;
}
export function holdSwitchChoices(node: V2HoldNode, currentPoseId: string, guides: Readonly<V2HoldSwitchGuides>, failedImageIds: ReadonlySet<string>) {
  return [node.poseId, ...(node.alternatives ?? [])].map(poseId => ({ poseId, selected: poseId === currentPoseId,
    available: Object.hasOwn(guides, poseId) && Object.hasOwn(guides, currentPoseId) && !failedImageIds.has(poseId) && !failedImageIds.has(currentPoseId) }));
}
/** UI guard for snapshot availability. The reducer separately enforces authored IDs and clocks. */
export function requestableHoldSwitch(node: V2HoldNode, session: V2Session, target: string, guides: Readonly<V2HoldSwitchGuides>, loaded: ReadonlySet<string>, failed: ReadonlySet<string>): V2HoldSwitch | null {
  const from = session.visiblePoseIds[0];
  if (session.nodeId !== node.id || session.phase !== "active" || session.pauseReasons.length || session.pendingHoldSwitch || !loaded.has(from) || !loaded.has(target)) return null;
  const option = holdSwitchChoices(node, from, guides, failed).find(item => item.poseId === target);
  return option?.available && !option.selected ? { nodeId: node.id, fromPoseId: from, toPoseId: target } : null;
}
