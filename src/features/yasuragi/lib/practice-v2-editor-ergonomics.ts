import type { V2Node, V2Practice } from "./practice-v2-types";
import { cloneV2EditorScript, getV2EditorRoute } from "./practice-v2-editor.ts";

export type V2BranchLane = {
  ownerId: string; ownerName: string; optionId: string; label: string;
  targetId: string; pathIds: string[]; joinId: string | null;
  isDefault: boolean; blocked: boolean;
};

/** Editorial-only view. Never used by playback or persistence. */
export function getV2EditorialBranchLanes(script: V2Practice): V2BranchLane[] {
  const map = new Map(script.nodes.map(node => [node.id, node]));
  const primaryPath = getV2EditorRoute(script).path.map(node => node.id);
  const choices = [
    ...(script.entry.type === "prestart_choice" ? [{ id: "entry", name: "Induló választás", options: script.entry.options, defaultOptionId: script.entry.defaultOptionId }] : []),
    ...script.nodes.filter((node): node is Extract<V2Node, { type: "choice" }> => node.type === "choice")
      .map(node => ({ id: node.id, name: node.name, options: node.options, defaultOptionId: node.defaultOptionId })),
  ];
  return choices.flatMap(choice => choice.options.map(option => {
    const isDefault = option.id === choice.defaultOptionId;
    const choiceIndex = primaryPath.indexOf(choice.id);
    const allowedJoin = new Set(choiceIndex >= 0 ? primaryPath.slice(choiceIndex + 1) : primaryPath);
    allowedJoin.add(script.endNodeId);
    const pathIds: string[] = [];
    const visited = new Set<string>();
    let cursor: string | undefined = option.nextNodeId;
    let joinId: string | null = null;
    for (let i = 0; cursor && i <= script.nodes.length; i++) {
      if (cursor === choice.id && choice.id !== "entry") break;
      if (allowedJoin.has(cursor)) { joinId = cursor; break; }
      if (primaryPath.includes(cursor) || visited.has(cursor)) break;
      visited.add(cursor);
      const node = map.get(cursor);
      if (!node) break;
      pathIds.push(cursor);
      cursor = node.type === "choice"
        ? node.options.find(item => item.id === node.defaultOptionId)?.nextNodeId
        : node.nextNodeId;
    }
    return {
      ownerId: choice.id, ownerName: choice.name, optionId: option.id,
      label: option.label, targetId: option.nextNodeId, pathIds, joinId, isDefault,
      blocked: option.availability === "blocked_missing_pose",
    };
  }));
}

export type V2CueWindow = {
  id: string; index: number; atSec: number; latestSec: number; minVisibleSec: number;
  maxVisibleSec: number; startPercent: number; windowPercent: number; minimumPercent: number;
  valid: boolean;
};

/** Percentages are display-only; original second values are not rounded or rewritten. */
export function getV2CueWindows(node: Extract<V2Node, { type: "hold" | "sequence" }>): {
  activeSec: number; windows: V2CueWindow[];
} {
  const activeSec = node.timing.mode === "fixed" ? node.timing.durationSec : node.timing.maxActiveSec;
  const denominator = Number.isFinite(activeSec) && activeSec > 0 ? activeSec : 1;
  const pct = (seconds: number) => Math.min(100, Math.max(0, (seconds / denominator) * 100));
  return { activeSec, windows: node.guidance.cues.map((cue, index) => ({
    id: cue.id, index, atSec: cue.atLocalSec, latestSec: cue.latestStartLocalSec,
    minVisibleSec: cue.minVisibleSec, maxVisibleSec: cue.maxVisibleSec,
    startPercent: pct(cue.atLocalSec),
    windowPercent: Math.max(0, pct(cue.latestStartLocalSec) - pct(cue.atLocalSec)),
    minimumPercent: Math.max(0, pct(cue.atLocalSec + cue.minVisibleSec) - pct(cue.atLocalSec)),
    valid: Number.isInteger(cue.atLocalSec) && Number.isInteger(cue.latestStartLocalSec)
      && Number.isInteger(cue.minVisibleSec) && Number.isInteger(cue.maxVisibleSec)
      && cue.atLocalSec >= 0 && cue.latestStartLocalSec >= cue.atLocalSec
      && cue.latestStartLocalSec + cue.minVisibleSec <= activeSec
      && cue.minVisibleSec > 0 && cue.maxVisibleSec >= cue.minVisibleSec,
  })).sort((a, b) => a.atSec - b.atSec || a.index - b.index) };
}

/** Replaces a visible pose only when the change cannot silently retarget an authored M cue. */
export function replaceV2VisiblePose(
  source: V2Practice, nodeId: string, slot: number, poseId: string, knownPoseIds: readonly string[],
): { ok: true; script: V2Practice } | { ok: false; error: string } {
  const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
  if (!knownPoseIds.includes(poseId)) return fail("A kiválasztott ászana nincs az ellenőrzött, betöltött képek között.");
  const current = source.nodes.find(node => node.id === nodeId);
  if (!current || current.type === "choice") return fail("Csak tartás vagy mozgássor képe cserélhető.");
  if (!Number.isInteger(slot) || slot < 0 || (current.type === "hold" ? slot !== 0 : slot >= current.poseIds.length)) return fail("Érvénytelen képpozíció.");
  const previous = current.type === "hold" ? current.poseId : current.poseIds[slot];
  if (previous === poseId) return fail("Ez az ászana már szerepel ezen a helyen.");
  if (current.guidance.cues.some(cue => cue.poseIds?.includes(previous)))
    return fail("Egy M-instrukció ehhez a pózhoz kötött. Előbb igazítsd a pózhoz kapcsolt instrukciót.");
  if (current.type === "hold" && current.alternatives?.length)
    return fail("A tartáshoz helyi alternatívák tartoznak. Az alappóz cseréje előtt rendezd vagy távolítsd el őket.");
  if (current.type === "sequence") {
    if (current.poseIds.includes(poseId)) return fail("Egy mozgássorban nem szerepelhet kétszer ugyanaz az ászana.");
    if (current.substitutions?.some(group => group.atIndex === slot))
      return fail("Ehhez a képpozícióhoz helyi alternatívák tartoznak; ezeket előbb külön kell rendezni.");
  }
  const next = cloneV2EditorScript(source);
  const target = next.nodes.find(node => node.id === nodeId)!;
  if (target.type === "hold") target.poseId = poseId;
  else if (target.type === "sequence") target.poseIds[slot] = poseId;
  return { ok: true, script: next };
}
