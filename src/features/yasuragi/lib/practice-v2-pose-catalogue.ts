import type { PosePreview } from "./practice-types";

/** Admin-only editorial catalogue; these are active POSES, not approved practice assets. */
export type V2CataloguePose = {
  id: string;
  name: string;
  imageUrl: string;
  validated: boolean;
};
export const MAX_V2_EDITOR_CATALOGUE = 512;
const POSE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;

/** Use the existing safe Yasuragi image resolver output, never raw Blob references. */
export function buildV2EditorPoseCatalogue(previews: Readonly<Record<string, PosePreview>>): {
  poses: V2CataloguePose[];
  activeCount: number;
  withoutImages: number;
} {
  const entries = Object.values(previews);
  // Fail explicitly rather than pretending a truncated set is the full catalogue.
  if (entries.length > MAX_V2_EDITOR_CATALOGUE) throw new Error("POSE_CATALOGUE_LIMIT");
  const poses = entries.filter(pose =>
    POSE_ID.test(pose.id) &&
    typeof pose.name === "string" && pose.name.trim().length > 0 &&
    typeof pose.imageUrl === "string" &&
    pose.imageUrl.startsWith("/") && !pose.imageUrl.startsWith("//") && !pose.imageUrl.includes("..")
  ).map(pose => ({ id: pose.id, name: pose.name, imageUrl: pose.imageUrl, validated: pose.validated === true }));
  poses.sort((a, b) => a.name.localeCompare(b.name, "hu") || a.id.localeCompare(b.id));
  return { poses, activeCount: entries.length, withoutImages: entries.length - poses.length };
}
