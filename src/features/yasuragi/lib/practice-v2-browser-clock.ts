import type { V2Practice } from "./practice-v2-types";
import { isV2ExitWaiting, reduceV2Session, type V2Session } from "./practice-v2-runtime.ts";

/** A live callback can be throttled to ~1s in a hidden tab. A suspension is not
 * live time: stop at a 2s gap, never replay a backlog or cross a second phase. */
export function advanceBrowserClock(script: V2Practice, state: V2Session, delta: number): V2Session {
  if (state.pauseReasons.length || !["active", "exit", "decision"].includes(state.phase) || isV2ExitWaiting(script, state)) return state;
  if (!Number.isSafeInteger(delta) || delta <= 0) return state;
  if (delta > 2000) return reduceV2Session(script, state, { type: "pause", reason: "background" });
  let next = state;
  let remaining = delta;
  while (remaining > 0) {
    const chunk = Math.min(remaining, 1000);
    next = reduceV2Session(script, next, { type: "tick", deltaMs: chunk });
    if (next.phase !== state.phase || next.nodeId !== state.nodeId || next.pauseReasons.length || isV2ExitWaiting(script, next)) break;
    remaining -= chunk;
  }
  return next;
}
