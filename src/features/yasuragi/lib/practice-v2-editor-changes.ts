import type { V2Practice } from "./practice-v2-types";

export type V2EditorChangeFlag = "new" | "modified";
export type V2EditorChangeSummary = {
  catalogue: boolean;
  entry: boolean;
  nodes: Record<string, V2EditorChangeFlag>;
  removedCount: number;
  touchedCount: number;
};

/** Read-only editorial comparison; no writes, route changes or approval semantics. */
export function getV2EditorChangeSummary(baseline: string, current: V2Practice): V2EditorChangeSummary {
  const result: V2EditorChangeSummary = {
    catalogue: false, entry: false, nodes: Object.create(null) as Record<string, V2EditorChangeFlag>,
    removedCount: 0, touchedCount: 0,
  };
  if (!baseline) return result;
  try {
    const original = JSON.parse(baseline) as V2Practice;
    if (!Array.isArray(original.nodes) || !Array.isArray(current.nodes)) return result;
    result.catalogue = JSON.stringify([original.title, original.version, original.catalogue]) !==
      JSON.stringify([current.title, current.version, current.catalogue]);
    result.entry = JSON.stringify(original.entry) !== JSON.stringify(current.entry);
    const oldNodes = new Map(original.nodes.map(node => [node.id, JSON.stringify(node)]));
    const currentIds = new Set<string>();
    for (const node of current.nodes) {
      currentIds.add(node.id);
      if (!oldNodes.has(node.id)) result.nodes[node.id] = "new";
      else if (oldNodes.get(node.id) !== JSON.stringify(node)) result.nodes[node.id] = "modified";
    }
    result.removedCount = original.nodes.filter(node => !currentIds.has(node.id)).length;
    result.touchedCount = Number(result.catalogue) + Number(result.entry) +
      Object.keys(result.nodes).length + result.removedCount;
    return result;
  } catch {
    // Malformed baseline cannot be treated as a reliable diff; the save gate remains separate.
    return result;
  }
}
