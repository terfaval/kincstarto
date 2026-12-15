import type { PlayerCommand } from "./browser-player-driver.ts";
import type { PlayerView } from "./player-machine.ts";

type Driver = { view: () => PlayerView; subscribe: (listener: (view: PlayerView) => void) => () => void; command: (command: PlayerCommand) => void; dispose: () => void };
type FactoryResult = { ok: true; driver: Driver } | { ok: false; issues: readonly { message: string }[] };
type Snapshot = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; view: PlayerView };
const loading: Snapshot = { status: "loading" };

/** Display sampling only. Do not feed rounded times back into the machine. */
export function displayView(view: PlayerView): PlayerView {
  if (!view.clock) return view;
  const c = view.clock;
  const remainingMs = c.mode === "exact" ? Math.ceil(c.remainingMs / 1000) * 1000 : Math.round(c.remainingMs / c.durationMs * 100) / 100 * c.durationMs;
  return { ...view, clock: { ...c, remainingMs: Math.min(c.durationMs, remainingMs) } };
}
export function formatRemaining(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60, s = seconds % 60;
  return h ? `${h}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}` : `${m}:${String(s).padStart(2,"0")}`;
}
/** A store is inert until a committed React subscription mounts it. Last unsubscribe
 * disposes the driver; Strict Mode re-subscription starts from a fresh idle state.
 * Commands forward the exact rendered token/run synchronously, never re-read it. */
export function createPlayerViewStore(factory: () => FactoryResult) {
  let snapshot: Snapshot = loading, signature = "", driver: Driver | null = null, detach: (() => void) | null = null, generation = 0;
  const listeners = new Set<() => void>();
  function update(view: PlayerView) {
    const projected = displayView(view), next = JSON.stringify(projected);
    if (signature === next) return;
    signature = next; snapshot = { status: "ready", view: projected };
    for (const listener of [...listeners]) listener();
  }
  function mount() {
    const epoch = ++generation;
    try {
      const result = factory();
      if (!result.ok) { snapshot = { status: "error", message: "A lejátszási terv nem tölthető be." }; return; }
      driver = result.driver;
      detach = driver.subscribe((view) => { if (epoch === generation) update(view); });
      update(driver.view());
    } catch { detach?.(); detach = null; driver?.dispose(); driver = null; snapshot = { status: "error", message: "A lejátszó nem indítható el ebben a böngészőben." }; }
  }
  return {
    getSnapshot: () => snapshot,
    getServerSnapshot: () => loading,
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (listeners.size === 1) { mount(); listener(); }
      return () => { listeners.delete(listener); if (!listeners.size) { generation++; detach?.(); detach = null; driver?.dispose(); driver = null; snapshot = loading; signature = ""; } };
    },
    command(action: PlayerCommand) { driver?.command(action); },
  };
}
