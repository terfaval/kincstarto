"use client";

import { validatePlaybackPlan } from "./playback-plan.ts";
import { createValidatedPlaybackMachine } from "./player-machine.ts";
import { createBrowserPlayerDriver } from "./browser-player-driver.ts";
import { createBrowserPlayerAudio } from "./browser-player-audio.ts";

/** Create once in a mounted client lifecycle, dispose on unmount. Do not construct
 * in render. Invoke command(start/restart/resume) directly in the user click. */
export function createBrowserPlayback(input: unknown, trustedAudioCatalogue: unknown) {
  const checked = validatePlaybackPlan(input, trustedAudioCatalogue);
  if (!checked.ok) return checked;
  if (typeof window === "undefined" || typeof document === "undefined") return { ok: false as const, issues: [{ code: "browser-required", path: "player", message: "Browser playback requires a mounted client." }] };
  const plan = checked.plan;
  const now = () => performance.now();
  const cueIds = [...new Set([
    ...("openingCue" in plan.audio && plan.audio.openingCue ? [plan.audio.openingCue] : []),
    ...plan.nodes.flatMap((n) => [n.intro?.cue, n.endCue, ...n.events.map((e) => e.cue)].flatMap((cue) => cue ? [cue.cueId] : [])),
  ])];
  const audio = createBrowserPlayerAudio({
    makeContext: () => new AudioContext(), now, cueIds,
    backgroundIds: plan.audio.background ? [plan.audio.background.assetId] : [],
    async loadBuffer(context, path, signal) {
      const response = await fetch(path, { signal, credentials: "same-origin" });
      if (!response.ok) throw new Error("Audio asset unavailable");
      const bytes = await response.arrayBuffer();
      if (signal.aborted) throw new Error("Audio session ended");
      return context.decodeAudioData(bytes);
    },
  });
  const driver = createBrowserPlayerDriver(createValidatedPlaybackMachine(plan), audio, {
    now, visible: () => document.visibilityState === "visible",
    schedule(callback, ms) { const id = window.setTimeout(callback, ms); return () => window.clearTimeout(id); },
    onHidden(callback) {
      const change = () => { if (document.visibilityState !== "visible") callback(); };
      document.addEventListener("visibilitychange", change);
      window.addEventListener("pagehide", callback);
      // Chromium Page Lifecycle freeze; harmless on browsers without this event.
      document.addEventListener("freeze", callback);
      return () => { document.removeEventListener("visibilitychange", change); window.removeEventListener("pagehide", callback); document.removeEventListener("freeze", callback); };
    },
    acquireWakeLock: typeof navigator.wakeLock?.request === "function" ? () => navigator.wakeLock.request("screen") : undefined,
  });
  return { ok: true as const, driver };
}
