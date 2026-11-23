import type { V2Node, V2Practice } from "./practice-v2-types";

/** UX04a editorial navigation, never an alternative playback engine. */
export function getV2EditorRoute(script: V2Practice): { path: V2Node[]; other: V2Node[] } {
  const map = new Map(script.nodes.map(node => [node.id, node]));
  const entry = script.entry;
  const first = entry.type === "direct"
    ? entry.nextNodeId
    : entry.options.find(option => option.id === entry.defaultOptionId)?.nextNodeId;
  const ids = new Set<string>();
  const path: V2Node[] = [];
  let id = first;
  for (let guard = 0; id && id !== script.endNodeId && guard < script.nodes.length; guard++) {
    const node = map.get(id);
    if (!node || ids.has(id)) break;
    ids.add(id);
    path.push(node);
    id = node.type === "choice"
      ? node.options.find(option => option.id === node.defaultOptionId)?.nextNodeId
      : node.nextNodeId;
  }
  return { path, other: script.nodes.filter(node => !ids.has(node.id)) };
}

/** Must be exact JSON data, not a reference to the stored immutable record. */
export function cloneV2EditorScript(script: V2Practice): V2Practice {
  return JSON.parse(JSON.stringify(script)) as V2Practice;
}

/** Only the exact source successfully checked via the private API may be saved. */
export function canSaveV2EditorScript(current: string, original: string, verified: string, reportOk: boolean, busy: boolean): boolean {
  return Boolean(current && current !== original && current === verified && reportOk && !busy);
}
