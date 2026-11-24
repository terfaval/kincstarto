import type { V2Practice, V2Text } from "./practice-v2-types";
import { cloneV2EditorScript } from "./practice-v2-editor.ts";
import { inspectPracticeV2 } from "./practice-v2-validator.ts";

export type V2SelfPacedSetup = {
  maxActiveSec: number;
  typicalActiveSec: number;
  exitDurationSec: number;
  exitText: V2Text;
};
export type V2SelfPacedResult =
  | { ok: true; script: V2Practice; description: string }
  | { ok: false; error: string };

/**
 * Converts ONLY a fixed hold/sequence into an explicitly authored, self-paced unit.
 * A mandatory exit phase is never synthesized from the previous T text.
 * It is a pure, private editor operation; the runtime and save contract stay unchanged.
 */
export function convertV2UnitToSelfPaced(source: V2Practice, nodeId: string, setup: V2SelfPacedSetup): V2SelfPacedResult {
  const fail = (error: string): V2SelfPacedResult => ({ ok: false, error });
  if (!inspectPracticeV2(source).report.ok) return fail("A tervezet szerkezete már hibás; előbb javítsd a meglévő módosításokat.");
  const node = source.nodes.find(item => item.id === nodeId);
  if (!node || node.type === "choice" || node.timing.mode !== "fixed")
    return fail("Csak rögzített idejű tartás vagy mozgássor alakítható át.");
  const validInt = (value: number, min: number, max: number) => Number.isSafeInteger(value) && value >= min && value <= max;
  if (!validInt(setup.maxActiveSec, 1, 7200) || !validInt(setup.typicalActiveSec, 1, 7200)
    || setup.typicalActiveSec > setup.maxActiveSec)
    return fail("Az aktív maximum és a tipikus idő egész másodperc legyen (1–7200 mp), a tipikus idő ne legyen hosszabb a maximumnál.");
  if (!validInt(setup.exitDurationSec, 5, 300)) return fail("A Kész utáni átvezetésnek 5–300 másodpercig kell tartania.");
  if (!setup.exitText || typeof setup.exitText.full !== "string" || typeof setup.exitText.mini !== "string"
    || !setup.exitText.full.trim() || !setup.exitText.mini.trim()
    || setup.exitText.full.length > 1800 || setup.exitText.mini.length > 600)
    return fail("A kilépési átvezetés teljes és rövid vezetőszövegét külön, érdemben meg kell írni.");
  const next = cloneV2EditorScript(source);
  const target = next.nodes.find(item => item.id === nodeId);
  if (!target || target.type === "choice" || target.timing.mode !== "fixed") return fail("Az egység időzítése közben megváltozott.");
  target.timing = {
    mode: "self_paced",
    maxActiveSec: setup.maxActiveSec,
    typicalActiveSec: setup.typicalActiveSec,
    exit: {
      durationSec: setup.exitDurationSec,
      text: { full: setup.exitText.full.trim(), mini: setup.exitText.mini.trim() },
    },
  };
  const result = inspectPracticeV2(next).report;
  if (!result.ok) return fail(`Az átalakítás nem érvényes. Semmi nem módosult. ${result.errors.slice(0, 3).map(issue => issue.message).join(" ")}`);
  return { ok: true, script: next, description: "A szakasz saját ritmusúvá alakult. A Kész és az időkorlát egyaránt a kötelező kilépési átvezetésre vezet." };
}
