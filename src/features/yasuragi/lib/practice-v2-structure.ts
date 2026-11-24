import type { V2Node, V2Practice, V2ChoiceOption, V2HoldNode, V2SequenceNode } from "./practice-v2-types";
import { cloneV2EditorScript } from "./practice-v2-editor.ts";
import { inspectPracticeV2 } from "./practice-v2-validator.ts";

export type V2StructureAction = "add_hold" | "add_sequence" | "add_transition" | "duplicate" | "move_up" | "move_down" | "remove";
export type V2StructurePoseSelection = {
  /** Explicit ordered ids from the illustrated private editor catalogue. */
  poseIds: readonly string[];
  /** Current editor image inventory; ids not present cannot be inserted. */
  allowedPoseIds: readonly string[];
};
export type V2StructureResult =
  | { ok: true; script: V2Practice; selectedId: string; description: string }
  | { ok: false; error: string };

type Link = { from: string; update: (target: string) => void };
const isLinear = (node: V2Node | undefined): node is V2HoldNode | V2SequenceNode => Boolean(node && node.type !== "choice");

function linksTo(script: V2Practice, target: string): Link[] {
  const links: Link[] = [];
  const append = (from: string, current: string, update: (to: string) => void) => {
    if (current === target) links.push({ from, update });
  };
  if (script.entry.type === "direct") {
    append("entry", script.entry.nextNodeId, to => {
      if (script.entry.type === "direct") script.entry.nextNodeId = to;
    });
  } else {
    for (const option of script.entry.options) append(`entry:${option.id}`, option.nextNodeId, to => { option.nextNodeId = to; });
  }
  for (const node of script.nodes) {
    if (node.type === "choice") {
      for (const option of node.options) append(`${node.id}:${option.id}`, option.nextNodeId, to => { option.nextNodeId = to; });
    } else append(node.id, node.nextNodeId, to => { node.nextNodeId = to; });
  }
  return links;
}

function availableId(script: V2Practice, prefix: string): string {
  const existing = new Set(script.nodes.map(node => node.id));
  for (let number = 1; number <= 10000; number++) {
    const id = `ux_${prefix}_${number}`;
    if (!existing.has(id) && id !== script.endNodeId) return id;
  }
  throw new Error("Nem sikerült új csomópont-azonosítót létrehozni.");
}

function availablePoses(script: V2Practice): string[] {
  const ids: string[] = [];
  for (const node of script.nodes) {
    if (node.type === "hold") ids.push(node.poseId);
    if (node.type === "sequence") ids.push(...node.poseIds);
  }
  return [...new Set(ids)];
}

function newNode(script: V2Practice, type: "hold" | "sequence", presentation?: "transition", explicitPoseIds?: readonly string[]): V2HoldNode | V2SequenceNode | null {
  const poseIds = explicitPoseIds ? [...explicitPoseIds] : availablePoses(script);
  if (poseIds.length === 0 || (type === "sequence" && poseIds.length < 2)) return null;
  const base = {
    id: availableId(script, type === "hold" ? "hold" : presentation === "transition" ? "transition" : "sequence"),
    name: type === "hold" ? "Új tartás" : presentation === "transition" ? "Új átvezetés" : "Új mozgássor",
    timing: { mode: "fixed" as const, durationSec: 60 },
    guidance: {
      t: { full: "Szerkesztendő alapvezetés: írd meg a pontos instrukciót.", mini: "Szerkesztendő alapvezetés." },
      cues: [],
    },
    nextNodeId: script.endNodeId,
  };
  if (type === "hold") return { ...base, type: "hold", poseId: poseIds[0] };
  return { ...base, type: "sequence", presentation: presentation ?? "standard", poseIds: poseIds.slice(0, 2) };
}

/** All mutations operate on a new copy. No storage, no publication, no implicit branch rewiring. */
export function applyV2StructureAction(source: V2Practice, selectedId: string, action: V2StructureAction, selection?: V2StructurePoseSelection): V2StructureResult {
  if (!inspectPracticeV2(source).report.ok) return { ok: false, error: "A tervezet szerkezete már hibás. Előbb javítsd és ellenőrizd a meglévő módosításokat." };
  const script = cloneV2EditorScript(source);
  const node = script.nodes.find(item => item.id === selectedId);
  if (!isLinear(node)) return { ok: false, error: "Csak tartás vagy mozgássor módosítható itt. A választások kapcsolatait külön szerkesztjük." };
  let focus = selectedId;
  let description = "";
  const fail = (error: string): V2StructureResult => ({ ok: false, error });

  if (action === "add_hold" || action === "add_sequence" || action === "add_transition" || action === "duplicate") {
    if (selection) {
      if (action === "duplicate") return fail("A másolathoz nem használható új ászanaválasztás.");
      const count = action === "add_hold" ? 1 : 2;
      if (selection.poseIds.length !== count || new Set(selection.poseIds).size !== count)
        return fail(count === 1 ? "A tartáshoz pontosan egy ászanát válassz." : "A mozgássorhoz pontosan két különböző ászanát válassz, sorrendben.");
      const allowed = new Set(selection.allowedPoseIds);
      if (selection.poseIds.some(id => typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(id) || !allowed.has(id)))
        return fail("Csak az aktuálisan betöltött, képpel rendelkező ászanákból választhatsz.");
    }
    const created = action === "duplicate"
      ? JSON.parse(JSON.stringify(node)) as V2HoldNode | V2SequenceNode
      : newNode(script, action === "add_hold" ? "hold" : "sequence", action === "add_transition" ? "transition" : undefined, selection?.poseIds);
    if (!created) return fail("Ehhez a mozgássorhoz legalább két különböző, már használt ászana szükséges. Előbb készítsd el a pózválasztást.");
    if (action === "duplicate") {
      created.id = availableId(script, "copy");
      created.name = `${node.name.slice(0, 224)} (másolat)`;
    }
    created.nextNodeId = node.nextNodeId;
    node.nextNodeId = created.id;
    script.nodes.splice(script.nodes.indexOf(node) + 1, 0, created);
    focus = created.id;
    description = action === "duplicate" ? "A másolat a kiválasztott egység után került." : "Az új egység a kiválasztott egység után került.";
  } else if (action === "remove") {
    const incoming = linksTo(script, selectedId);
    if (incoming.length !== 1) return fail("A szakasz több útvonalról érhető el, vagy nincs egyértelmű előzménye. Törléséhez előbb az ágak kapcsolatait kell szerkeszteni.");
    incoming[0].update(node.nextNodeId);
    script.nodes.splice(script.nodes.indexOf(node), 1);
    focus = script.nodes.find(item => item.id === node.nextNodeId)?.id ?? "entry";
    description = "A szakasz törölve; az előző kapcsolat közvetlenül a következőre mutat.";
  } else if (action === "move_up" || action === "move_down") {
    const upper = action === "move_up" ? script.nodes.find(item => isLinear(item) && item.nextNodeId === selectedId) : node;
    const lower = action === "move_up" ? node : script.nodes.find(item => item.id === node.nextNodeId);
    if (!isLinear(upper) || !isLinear(lower) || upper.nextNodeId !== lower.id) return fail("A szomszédos egység elágazás vagy nem lineárisan kapcsolódik. Itt nem rendezhető át.");
    const beforeUpper = linksTo(script, upper.id);
    const beforeLower = linksTo(script, lower.id);
    if (beforeUpper.length !== 1 || beforeLower.length !== 1 || beforeLower[0].from !== upper.id) return fail("Az egység útvonalak találkozási pontja. Átrendezése ebben a szerkesztőben nem engedélyezett.");
    beforeUpper[0].update(lower.id);
    upper.nextNodeId = lower.nextNodeId;
    lower.nextNodeId = upper.id;
    description = action === "move_up" ? "A kiválasztott egység egy hellyel előrébb került." : "A kiválasztott egység egy hellyel hátrébb került.";
  } else return fail("Ismeretlen szerkezeti művelet.");

  const report = inspectPracticeV2(script).report;
  if (!report.ok) return fail(`A művelet érvénytelen tervezethez vezetne; nem történt módosítás. ${report.errors.slice(0, 2).map(item => item.message).join(" ")}`);
  return { ok: true, script, selectedId: focus, description };
}

export type V2BranchSummary = { label: string; target: string; default: boolean; blocked: boolean };
/** Editorial information only; this function never changes connections. */
export function getV2BranchSummary(script: V2Practice, selectedId: string): V2BranchSummary[] {
  const node = script.nodes.find(item => item.id === selectedId);
  const options: V2ChoiceOption[] = selectedId === "entry" && script.entry.type === "prestart_choice"
    ? script.entry.options : node?.type === "choice" ? node.options : [];
  const defaultId = selectedId === "entry" && script.entry.type === "prestart_choice"
    ? script.entry.defaultOptionId : node?.type === "choice" ? node.defaultOptionId : "";
  return options.map(option => ({ label: option.label, target: option.nextNodeId, default: option.id === defaultId, blocked: option.availability === "blocked_missing_pose" }));
}
