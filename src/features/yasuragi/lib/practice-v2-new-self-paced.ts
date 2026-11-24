import type { V2Practice, V2Text } from "./practice-v2-types";
import { applyV2StructureAction, type V2StructurePoseSelection } from "./practice-v2-structure.ts";
import { convertV2UnitToSelfPaced, type V2SelfPacedSetup } from "./practice-v2-self-paced-editor.ts";
import { inspectPracticeV2 } from "./practice-v2-validator.ts";

export type V2NewSelfPacedSetup = {
  /** The main T instruction must be authored independently of the exit text. */
  guidanceText: V2Text;
  timing: V2SelfPacedSetup;
};
export type V2NewSelfPacedResult =
  | { ok: true; script: V2Practice; selectedId: string; description: string }
  | { ok: false; error: string };

/**
 * Single, atomic editor operation: select images, insert a unit, author T,
 * then install a separately authored mandatory exit. No persisted side effects.
 * The intermediate and resulting graphs are checked with the same v2 validator.
 */
export function createV2SelfPacedUnit(
  source: V2Practice,
  afterNodeId: string,
  kind: "hold" | "sequence" | "transition",
  selection: V2StructurePoseSelection,
  setup: V2NewSelfPacedSetup,
): V2NewSelfPacedResult {
  const fail = (error: string): V2NewSelfPacedResult => ({ ok: false, error });
  if (!setup || !setup.guidanceText ||
    typeof setup.guidanceText.full !== "string" || typeof setup.guidanceText.mini !== "string" ||
    !setup.guidanceText.full.trim() || !setup.guidanceText.mini.trim() ||
    setup.guidanceText.full.length > 1800 || setup.guidanceText.mini.length > 600) {
    return fail("Az új saját ritmusú egység T-vezetésének teljes és rövid szövegét külön meg kell írni.");
  }
  const action = kind === "hold" ? "add_hold" : kind === "transition" ? "add_transition" : "add_sequence";
  const inserted = applyV2StructureAction(source, afterNodeId, action, selection);
  if (!inserted.ok) return fail(inserted.error);
  const target = inserted.script.nodes.find(node => node.id === inserted.selectedId);
  if (!target || target.type === "choice") return fail("A beszúrt egység nem található.");
  target.guidance.t = {
    full: setup.guidanceText.full.trim(), mini: setup.guidanceText.mini.trim(),
  };
  const converted = convertV2UnitToSelfPaced(inserted.script, inserted.selectedId, setup.timing);
  if (!converted.ok) return fail(converted.error);
  if (!inspectPracticeV2(converted.script).report.ok) return fail("A teljes gyakorlat nem érvényes; a beszúrás nem történt meg.");
  return {
    ok: true, script: converted.script, selectedId: inserted.selectedId,
    description: "Az új saját ritmusú egység és a külön megírt, kötelező kilépés a kijelölt szakasz után került.",
  };
}
