import type { V2Node } from "./practice-v2-types";

/** Editorial order only: never interprets a branch as an actual playback route. */
export function getV2EditorNavigation(
  route: { path: readonly V2Node[]; other: readonly V2Node[] },
  selectedId: string,
): { previous: string | null; next: string | null; index: number; total: number; location: "default" | "alternative" | "metadata" | "unknown" } {
  const ids = ["catalogue", "entry", ...route.path.map(node => node.id), ...route.other.map(node => node.id)];
  const unique = [...new Set(ids)];
  const index = unique.indexOf(selectedId);
  const inDefault = route.path.some(node => node.id === selectedId);
  const inAlternative = route.other.some(node => node.id === selectedId);
  return {
    previous: index > 0 ? unique[index - 1] : null,
    next: index >= 0 && index < unique.length - 1 ? unique[index + 1] : null,
    index: index < 0 ? 0 : index + 1,
    total: unique.length,
    location: inDefault ? "default" : inAlternative ? "alternative" : index >= 0 ? "metadata" : "unknown",
  };
}
