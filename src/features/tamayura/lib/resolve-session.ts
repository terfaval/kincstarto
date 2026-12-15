import { z } from "zod";
import { validatePlaybackPlan } from "./playback-plan.ts";
import { TAMAYURA_LIMITS as L } from "./attention-vocabulary.ts";
import { CUSTOM_CUES } from "../../meditations/lib/custom-meditation-types.ts";
import { PHRASE_FORMS } from "./meditation-definition.ts";
import { definitionJsonGuard } from "./definition-json-boundary.ts";
import { validateMeditationDefinition } from "./validate-definition.ts";
import { SESSION_SCHEMA, definitionContentSha256, resolveValidatedSession, type SessionResolution } from "./session-resolution-core.ts";

const slug = z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const prefKey = z.string().max(80).regex(/^[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*$/);
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const revision = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const phraseLine = z.string().min(1).max(L.maxPhrase).regex(/^(?![\s\S]*<[!?\/A-Za-z][^>]*>)[\s\S]*\S[\s\S]*$/);
export const SessionConfigurationSchema = z.strictObject({
  schema: z.literal(SESSION_SCHEMA), meditationId: slug, meditationRevision: revision, definitionSha256: sha,
  preferences: z.record(prefKey, slug),
  customPhraseForms: z.partialRecord(z.enum(PHRASE_FORMS), z.array(phraseLine).min(1).max(L.maxPhraseLines)).optional(),
});
const RevisionSchema = z.strictObject({ revision, definitionSha256: sha });
const AudioCatalogueSchema = z.array(slug).max(CUSTOM_CUES.length);
const declaredCues = new Set<string>(CUSTOM_CUES.map((cue) => cue.id));
export function exportSessionConfigurationSchema() { return z.toJSONSchema(SessionConfigurationSchema, { target: "draft-7", io: "input" }); }

/** The trusted revision and available cue catalogue come from the caller's checked snapshot,
 * never from user configuration. A digest is recomputed against the validated definition.
 * This is not a storage/acceptance API. Pending editorial review does not block private QA. */
export async function resolveSession(definitionInput: unknown, configurationInput: unknown, trustedRevision: unknown, availableCueIds: unknown): Promise<SessionResolution> {
  const reject = (code: string, path: string, message: string): SessionResolution => ({ ok: false, issues: [{ code, path, message }] });
  const d = validateMeditationDefinition(definitionInput);
  if (!d.ok) return d;
  for (const [path, input] of [["session", configurationInput], ["revision", trustedRevision], ["audioCatalogue", availableCueIds]] as const) {
    const guard = definitionJsonGuard(input);
    if (guard) return reject("json-boundary", path, guard);
  }
  const config = SessionConfigurationSchema.safeParse(configurationInput);
  if (!config.success) return { ok: false, issues: config.error.issues.slice(0, 200).map((i) => ({ code: "session-schema", path: i.path.map(String).join("."), message: `Invalid session (${i.code}).` })) };
  const binding = RevisionSchema.safeParse(trustedRevision);
  if (!binding.success) return reject("revision", "revision", "Invalid trusted definition revision.");
  const cues = AudioCatalogueSchema.safeParse(availableCueIds);
  if (!cues.success || new Set(cues.data).size !== cues.data.length || cues.data.some((id) => !declaredCues.has(id))) return reject("audio-catalogue", "audioCatalogue", "Invalid or duplicate available cue IDs.");
  if (!globalThis.crypto?.subtle) return reject("hash-unavailable", "revision", "Content hash requires Web Crypto in a secure context.");
  try {
    if (await definitionContentSha256(d.definition) !== binding.data.definitionSha256) return reject("stale-definition", "revision", "Definition content does not match the trusted revision digest.");
  } catch { return reject("hash-unavailable", "revision", "Content hash could not be verified."); }
  const resolved = resolveValidatedSession(d.definition, config.data, binding.data, cues.data);
  if (!resolved.ok) return resolved;
  const checked = validatePlaybackPlan(resolved.plan, { cueIds: cues.data, openingAvailable: false, backgroundAssetIds: [] });
  if (!checked.ok) return checked;
  return resolved;
}
