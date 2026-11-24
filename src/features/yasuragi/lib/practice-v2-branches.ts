import type { V2ChoiceNode, V2ChoiceOption, V2HoldNode, V2Node, V2Practice, V2SequenceNode } from "./practice-v2-types";
import { cloneV2EditorScript } from "./practice-v2-editor.ts";
import { inspectPracticeV2 } from "./practice-v2-validator.ts";

type BranchUnit = "hold" | "transition";
export type V2BranchAction =
  | { kind: "insert_choice"; selectedId: string; unit: BranchUnit; rejoinId: string }
  | { kind: "enable_prestart"; selectedId: "entry"; unit: BranchUnit; rejoinId: string }
  | { kind: "add_option"; selectedId: string; targetId: string }
  | { kind: "remove_option"; selectedId: string; optionId: string }
  | { kind: "set_target"; selectedId: string; optionId: string; targetId: string }
  | { kind: "set_default"; selectedId: string; optionId: string }
  | { kind: "set_image"; selectedId: string; optionId: string; poseId: string }
  | { kind: "set_availability"; selectedId: string; optionId: string; availability: "active" | "blocked_missing_pose" };
export type V2BranchResult =
  | { ok: true; script: V2Practice; selectedId: string; description: string }
  | { ok: false; error: string };
const fail = (error: string): V2BranchResult => ({ ok: false, error });

function freeId(script: V2Practice, prefix: string, options: string[] = []): string {
  const existing = new Set([...script.nodes.map(n => n.id), script.endNodeId, ...options]);
  for (let index = 1; index < 10000; index++) {
    const candidate = `ux_${prefix}_${index}`;
    if (!existing.has(candidate)) return candidate;
  }
  throw new Error("Nincs szabad szerkesztői azonosító.");
}

export function getV2BranchPoseIds(script: V2Practice): string[] {
  return [...new Set(script.nodes.flatMap(node => node.type === "hold" ? [node.poseId] : node.type === "sequence" ? node.poseIds : []))];
}

/** Candidates are on the existing default suffix; the user still chooses the join explicitly. */
export function getV2RejoinCandidates(script: V2Practice, firstId: string): string[] {
  const byId = new Map(script.nodes.map(node => [node.id, node]));
  const found: string[] = [];
  const seen = new Set<string>();
  let cursor = firstId;
  for (let i = 0; i <= script.nodes.length && !seen.has(cursor); i++) {
    seen.add(cursor);
    found.push(cursor);
    if (cursor === script.endNodeId) break;
    const node = byId.get(cursor);
    if (!node) break;
    cursor = node.type === "choice"
      ? node.options.find(option => option.id === node.defaultOptionId)?.nextNodeId ?? script.endNodeId
      : node.nextNodeId;
  }
  return found;
}

function makeUnit(script: V2Practice, unit: BranchUnit, join: string): V2HoldNode | V2SequenceNode | null {
  const poses = getV2BranchPoseIds(script);
  if (poses.length < (unit === "transition" ? 2 : 1)) return null;
  const shared = {
    id: freeId(script, unit === "hold" ? "branch_hold" : "branch_transition"),
    name: unit === "hold" ? "Új alternatív tartás – szerkesztendő" : "Új alternatív átvezetés – szerkesztendő",
    timing: { mode: "fixed" as const, durationSec: 60 },
    guidance: { t: { full: "Szerkesztendő! Határozd meg a belépést, a mozgást és a biztonságos továbblépést.", mini: "Szerkesztendő átvezetés." }, cues: [] },
    nextNodeId: join,
  };
  return unit === "hold"
    ? { ...shared, type: "hold", poseId: poses[0] }
    : { ...shared, type: "sequence", presentation: "transition", poseIds: poses.slice(0, 2) };
}

function optionContext(script: V2Practice, selectedId: string): { options: V2ChoiceOption[]; defaultOptionId: string; setDefault: (id: string) => void } | null {
  if (selectedId === "entry" && script.entry.type === "prestart_choice") {
    const entry = script.entry;
    return { options: entry.options, defaultOptionId: entry.defaultOptionId, setDefault: id => { entry.defaultOptionId = id; } };
  }
  const node = script.nodes.find(n => n.id === selectedId);
  if (!node || node.type !== "choice") return null;
  return { options: node.options, defaultOptionId: node.defaultOptionId, setDefault: id => { node.defaultOptionId = id; } };
}

/** Immutable, validator-gated editorial branch changes. No persistence, publication, or inferred yoga transitions. */
export function applyV2BranchAction(
  source: V2Practice, action: V2BranchAction, cataloguePoseIds: readonly string[] = [],
): V2BranchResult {
  if (!inspectPracticeV2(source).report.ok) return fail("A tervezet már hibás. Előbb ellenőrizd a meglévő szerkesztést.");
  const script = cloneV2EditorScript(source);
  let description = "";
  let focus = action.selectedId;
  if (action.kind === "insert_choice" || action.kind === "enable_prestart") {
    const isEntry = action.kind === "enable_prestart";
    const current = isEntry ? null : script.nodes.find(n => n.id === action.selectedId);
    if (isEntry ? script.entry.type !== "direct" : !current || current.type === "choice")
      return fail("Itt csak közvetlen indulás vagy lineáris egység után hozható létre új választás.");
    const successor = isEntry ? (script.entry.type === "direct" ? script.entry.nextNodeId : "") : (current as V2HoldNode | V2SequenceNode).nextNodeId;
    if (!getV2RejoinCandidates(script, successor).includes(action.rejoinId))
      return fail("Az újracsatlakozásnak a jelenlegi alapfolytatás egy későbbi, látható pontjára kell mutatnia.");
    const branch = makeUnit(script, action.unit, action.rejoinId);
    if (!branch) return fail("Ehhez az ághoz nincs elegendő különböző, már használt ászanakép.");
    const poses = getV2BranchPoseIds(script);
    const options: V2ChoiceOption[] = [
      { id: "default", label: "Eredeti folytatás – szerkesztendő", miniLabel: "Eredeti út", imagePoseId: poses[0], nextNodeId: successor },
      { id: "alternative", label: "Másik lehetőség – szerkesztendő", miniLabel: "Másik út", imagePoseId: poses[Math.min(1, poses.length - 1)], nextNodeId: branch.id },
    ];
    if (isEntry) {
      script.entry = {
        type: "prestart_choice", question: { full: "Szerkesztendő indulás előtti választás. A gyakorlás órája még nem indul.", mini: "Melyik útvonalat választod?" },
        defaultOptionId: "default", options,
      };
      focus = "entry";
      description = "Időkorlát nélküli induló választás létrehozva; a megadott újracsatlakozási ponttal.";
    } else {
      const decision: V2ChoiceNode = {
        id: freeId(script, "decision"), type: "choice", name: "Új választás – szerkesztendő",
        durationSec: 20, question: { full: "Szerkesztendő döntési kérdés. Ha nincs érintés, az alapfolytatás indul.", mini: "Hogyan folytatnád?" },
        defaultOptionId: "default", options,
      };
      (current as V2HoldNode | V2SequenceNode).nextNodeId = decision.id;
      script.nodes.push(decision);
      focus = decision.id;
      description = "Időzített választás létrehozva, szerkesztendő alternatív egységgel és választott újracsatlakozással.";
    }
    script.nodes.push(branch);
  } else {
    const context = optionContext(script, action.selectedId);
    if (!context) return fail("A kijelölt egység nem tartalmaz szerkeszthető választást.");
    const option = "optionId" in action ? context.options.find(item => item.id === action.optionId) : null;
    if (action.kind !== "add_option" && !option) return fail("A választási opció nem található.");
    if (action.kind === "add_option") {
      if (context.options.length >= 8) return fail("Legfeljebb nyolc folytatási lehetőség engedélyezett.");
      if (action.targetId !== script.endNodeId && !script.nodes.some(n => n.id === action.targetId)) return fail("Az új útvonal célja nem létezik.");
      const poses = getV2BranchPoseIds(script);
      const existing = context.options.map(o => o.id);
      const id = freeId(script, "option", existing);
      context.options.push({ id, label: "Új útvonal – szerkesztendő", miniLabel: "Új lehetőség", imagePoseId: poses[0] ?? context.options[0].imagePoseId, nextNodeId: action.targetId });
      description = "Új folytatási opció hozzáadva a kijelölt célponthoz.";
    } else if (action.kind === "remove_option") {
      if (context.options.length <= 2) return fail("Legalább két választási lehetőségnek maradnia kell.");
      if (context.defaultOptionId === action.optionId) return fail("Előbb állíts be másik alapfolytatást.");
      context.options.splice(context.options.findIndex(item => item.id === action.optionId), 1);
      description = "A választási opció eltávolítva, a többi útvonal változatlan.";
    } else if (action.kind === "set_target") {
      if (action.targetId !== script.endNodeId && !script.nodes.some(n => n.id === action.targetId)) return fail("A célpont nem létezik.");
      option!.nextNodeId = action.targetId;
      description = "A folytatás újracsatlakozási pontja módosult.";
    } else if (action.kind === "set_default") {
      if (option!.availability === "blocked_missing_pose") return fail("Blokkolt útvonal nem lehet alapfolytatás.");
      context.setDefault(action.optionId);
      description = "Az alapértelmezett folytatás módosult.";
    } else if (action.kind === "set_image") {
      if (!getV2BranchPoseIds(script).includes(action.poseId) && !cataloguePoseIds.includes(action.poseId))
        return fail("Az illusztráció nincs a tervezet vagy az admin által betöltött aktív képkatalógus között.");
      option!.imagePoseId = action.poseId;
      description = "A választáskártya ászanaképe módosult.";
    } else if (action.kind === "set_availability") {
      option!.availability = action.availability;
      description = action.availability === "active" ? "Az útvonal ismét elérhető." : "Az útvonal blokkolva.";
    }
  }
  const report = inspectPracticeV2(script).report;
  if (!report.ok) return fail(`A módosítás nem alkalmazható: ${report.errors.slice(0, 3).map(error => error.message).join(" ")}`);
  if (JSON.stringify(script) === JSON.stringify(source)) return fail("Nincs módosítás.");
  return { ok: true, script, selectedId: focus, description };
}
