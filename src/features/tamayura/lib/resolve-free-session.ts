import { z } from "zod";
import { definitionJsonGuard } from "./definition-json-boundary.ts";
import { FREE_SESSION_SCHEMA, compileFreeSession } from "./free-session-core.ts";
import { validatePlaybackPlan, parsePlaybackAudioCatalogue, type PlaybackValidation } from "./playback-plan.ts";
import { MIN_STAGE_SECONDS, MAX_STAGE_SECONDS, MAX_STAGES, MAX_REPEATS } from "../../meditations/lib/custom-meditation-types.ts";
import { TAMAYURA_LIMITS as L } from "./attention-vocabulary.ts";
const plain = /^(?![\s\S]*<[!?\/A-Za-z][^>]*>)[\s\S]*\S[\s\S]*$/;
const cue = z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const FreeSessionSchema = z.strictObject({
  schema: z.literal(FREE_SESSION_SCHEMA), title: z.string().max(70).regex(plain),
  stages: z.array(z.strictObject({ title: z.string().max(60).regex(plain), durationSec: z.number().int().min(MIN_STAGE_SECONDS).max(MAX_STAGE_SECONDS),
    cueId: cue.nullable(), repeats: z.number().int().min(1).max(MAX_REPEATS), persistentText: z.string().max(L.maxText).regex(plain).optional() })).min(1).max(MAX_STAGES),
  openingCue: z.boolean(), backgroundAssetId: z.string().max(120).regex(/^[a-z0-9][a-z0-9_-]*$/).nullable(), clock: z.enum(["hidden", "subtle", "exact"]),
});
export function exportFreeSessionSchema() { return z.toJSONSchema(FreeSessionSchema, { target: "draft-7", io: "input" }); }
/** No storage, no network. Trusted available IDs come from caller's verified audio snapshot. */
export function resolveFreeSession(input: unknown, trustedAudioCatalogue: unknown): PlaybackValidation {
  const guard = definitionJsonGuard(input);
  if (guard) return { ok: false, issues: [{ code: "json-boundary", path: "session", message: guard }] };
  const config = FreeSessionSchema.safeParse(input);
  if (!config.success) return { ok: false, issues: config.error.issues.slice(0, 200).map((i) => ({ code: "free-session-schema", path: i.path.map(String).join("."), message: `Invalid free session (${i.code}).` })) };
  if (!parsePlaybackAudioCatalogue(trustedAudioCatalogue)) return { ok: false, issues: [{ code: "audio-catalogue", path: "audioCatalogue", message: "Invalid trusted audio catalogue." }] };
  if (config.data.stages.some((s) => s.cueId === null && s.repeats !== 1)) return { ok: false, issues: [{ code: "free-silent-repeat", path: "stages", message: "Silent stages must use repeat 1." }] };
  return validatePlaybackPlan(compileFreeSession(config.data), trustedAudioCatalogue);
}
