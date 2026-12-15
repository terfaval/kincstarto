import { validatePlaybackPlan } from "./playback-plan.ts";
import { createValidatedPlaybackMachine } from "./player-machine.ts";

/** Runtime entry point: only the fully resolved, structurally and semantically validated
 * plan reaches the pure machine. Never treats validation as editorial approval. */
export function createPlaybackRuntime(input: unknown, trustedAudioCatalogue: unknown) {
  const checked = validatePlaybackPlan(input, trustedAudioCatalogue);
  if (!checked.ok) return checked;
  return { ok: true as const, machine: createValidatedPlaybackMachine(checked.plan) };
}
