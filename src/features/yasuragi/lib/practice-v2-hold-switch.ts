import type { PosePreview } from "./practice-types";
import type { V2HoldSwitch, V2Session } from "./practice-v2-runtime";
import type { V2HoldNode, V2Practice } from "./practice-v2-types";

/** A private, current catalogue projection, not authored transition copy or approval. */
export type V2HoldSwitchGuide = { name: string; imageUrl: string; setup: string; entry: string; exit: string; painNotes: string; validated: boolean };
export type V2HoldSwitchGuides = Record<string, V2HoldSwitchGuide>;
type SourcePose = { id: string; status: string; content_status: string; name_hu: string; setup: string; entry: string; exit: string; pain_notes: string; validated: boolean; mannequin_angled?: { status: string; asset_ref: string | null } };

const textReady = (s: unknown): s is string => typeof s === "string" && s.trim().length > 0;
const safeUrl = (s: unknown): s is string => typeof s === "string" && s.startsWith("/") && !s.startsWith("//") && !s.includes("..") && !s.includes("\\");

/** Only already authored hold IDs, from the very same pose snapshot as preview images. */
export function buildV2HoldSwitchGuides(script: V2Practice, all: readonly SourcePose[], previews: Readonly<Record<string, PosePreview>>): V2HoldSwitchGuides {
  const wanted = new Set(script.nodes.flatMap(node => node.type === "hold" && node.alternatives?.length ? [node.poseId, ...node.alternatives] : []));
  const entries = all.flatMap(pose => {
    if (!wanted.has(pose.id) || !Object.hasOwn(previews, pose.id)) return [];
    const photo = previews[pose.id];
    if (pose.status !== "active" || pose.content_status !== "published" || pose.mannequin_angled?.status !== "verified" || !pose.mannequin_angled.asset_ref ||
      photo.id !== pose.id || !safeUrl(photo.imageUrl) || ![pose.name_hu, pose.setup, pose.entry, pose.exit, pose.pain_notes].every(textReady)) return [];
    return [[pose.id, { name: pose.name_hu, imageUrl: photo.imageUrl, setup: pose.setup, entry: pose.entry, exit: pose.exit, painNotes: pose.pain_notes, validated: pose.validated === true }] as const];
  });
  // Duplicate rows are ambiguous rather than an implicit last-wins authority.
  const counts = new Map<string, number>();
  for (const pose of all) counts.set(pose.id, (counts.get(pose.id) ?? 0) + 1);
  return Object.fromEntries(entries.filter(([id]) => counts.get(id) === 1));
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
