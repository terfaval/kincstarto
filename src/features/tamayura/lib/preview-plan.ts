import { getPreviewCase, previewAudioCatalogue } from "./preview-cases.ts";
import { validateMeditationDefinition } from "./validate-definition.ts";
import { definitionContentSha256, SESSION_SCHEMA } from "./session-resolution-core.ts";
import { resolveSession } from "./resolve-session.ts";
import { resolveFreeSession } from "./resolve-free-session.ts";

/** Server caller supplies only the named, checked-in QA fixture. No catalogue or workspace access. */
export async function buildPreviewPlan(id: unknown, loadFixture: (name: string) => Promise<unknown>) {
  const selected = getPreviewCase(id);
  if (!selected) return { ok: false as const, issues: [{ code: "unknown-preview", path: "case", message: "Unknown preview case." }] };
  const catalogue = previewAudioCatalogue();
  if (selected.kind === "free") {
    const result = resolveFreeSession(selected.config, catalogue);
    return result.ok ? { ok: true as const, plan: result.plan, catalogue } : result;
  }
  const checked = validateMeditationDefinition(await loadFixture(selected.fixture));
  if (!checked.ok) return checked;
  const d = checked.definition;
  if (d.editorial.sourceVerification !== "pending" || d.editorial.audioVerification !== "pending" || d.audio.verification !== "pending" || d.editorial.sourceRefs.length !== 0) {
    return { ok: false as const, issues: [{ code: "not-test-fixture", path: "editorial", message: "Only pending-review test fixtures are permitted here." }] };
  }
  const revision = { revision: 1, definitionSha256: await definitionContentSha256(d) };
  const result = await resolveSession(d, { schema: SESSION_SCHEMA, meditationId: d.identity.id, meditationRevision: 1, definitionSha256: revision.definitionSha256, preferences: selected.preferences }, revision, catalogue.cueIds);
  return result.ok ? { ok: true as const, plan: result.plan, catalogue } : result;
}
