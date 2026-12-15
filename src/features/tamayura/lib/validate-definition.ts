import { MeditationDefinitionSchema, type MeditationDefinition } from "./meditation-definition.ts";
import { inspectDefinitionSemantics, type DefinitionIssue, type DefinitionRouteSummary } from "./definition-semantics.ts";
import { definitionJsonGuard } from "./definition-json-boundary.ts";

export type DefinitionValidation =
  | { ok: true; definition: MeditationDefinition; routes: DefinitionRouteSummary[] }
  | { ok: false; issues: DefinitionIssue[] };

/** Native definition validation only; not publication acceptance or session resolution. */
export function validateMeditationDefinition(input: unknown): DefinitionValidation {
  const guard = definitionJsonGuard(input);
  if (guard) return { ok: false, issues: [{ code: "json-boundary", path: "$", message: guard }] };
  const parsed = MeditationDefinitionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, issues: parsed.error.issues.slice(0, 200).map((i) => ({ code: "schema", path: i.path.map(String).join("."), message: `Invalid native definition (${i.code}).` })) };
  const { issues, routes } = inspectDefinitionSemantics(parsed.data);
  return issues.length ? { ok: false, issues } : { ok: true, definition: parsed.data, routes };
}
