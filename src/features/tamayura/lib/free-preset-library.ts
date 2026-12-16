import { MAX_PRESETS } from "../../meditations/lib/custom-meditation-types.ts";
import type { FreeSession } from "./free-session-core.ts";
import { defaultFreeSession } from "./free-session-editor.ts";

export const FREE_PRESET_LIBRARY_SCHEMA = "tamayura.free-preset-library.v1" as const;
export type FreePreset = { id: string; config: FreeSession };
export type FreePresetLibrary = {
  schema: typeof FREE_PRESET_LIBRARY_SCHEMA;
  defaultId: string;
  presets: FreePreset[];
};
export type FreePresetMutation =
  | { action: "save"; id: string | null; config: FreeSession }
  | { action: "default" | "remove"; id: string };

export const validFreePresetId = (id: unknown): id is string =>
  typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/.test(id);

function exactRecord(input: unknown, fields: string): input is Record<string, unknown> {
  return !!input && typeof input === "object" && !Array.isArray(input) &&
    Object.keys(input).sort().join(",") === fields;
}

/** Missing storage starts from a versioned seed. A previously saved single
 * FreeSession becomes the existing default, without losing any of its settings.
 * Parsing never writes or repairs storage. */
export function readFreePresetLibrary(input: unknown, parseConfig: (raw: unknown) => FreeSession | null): FreePresetLibrary | null {
  if (exactRecord(input, "defaultId,presets,schema") && input.schema === FREE_PRESET_LIBRARY_SCHEMA) {
    if (!validFreePresetId(input.defaultId) || !Array.isArray(input.presets) ||
        input.presets.length < 1 || input.presets.length > MAX_PRESETS) return null;
    const presets: FreePreset[] = [];
    const seen = new Set<string>();
    for (const raw of input.presets) {
      if (!exactRecord(raw, "config,id") || !validFreePresetId(raw.id) || seen.has(raw.id)) return null;
      const config = parseConfig(raw.config);
      if (!config) return null;
      seen.add(raw.id);
      presets.push({ id: raw.id, config });
    }
    if (!seen.has(input.defaultId)) return null;
    return { schema: FREE_PRESET_LIBRARY_SCHEMA, defaultId: input.defaultId, presets };
  }
  const config = parseConfig(input);
  return config ? { schema: FREE_PRESET_LIBRARY_SCHEMA, defaultId: "initial-default", presets: [{ id: "initial-default", config }] } : null;
}

export function initialFreePresetLibrary(): FreePresetLibrary {
  return { schema: FREE_PRESET_LIBRARY_SCHEMA, defaultId: "initial-default",
    presets: [{ id: "initial-default", config: defaultFreeSession() }] };
}

export function selectedFreePreset(library: FreePresetLibrary): FreeSession {
  return library.presets.find(p => p.id === library.defaultId)!.config;
}

/** One operation at a time; the caller checks the exact workspace revision.
 * A new or edited nondefault never implicitly replaces the public default. */
export function mutateFreePresetLibrary(library: FreePresetLibrary, change: FreePresetMutation, newId: () => string): FreePresetLibrary | null {
  const next = structuredClone(library);
  if (change.action === "save") {
    if (change.id === null) {
      if (next.presets.length >= MAX_PRESETS) return null;
      const id = newId();
      if (!validFreePresetId(id) || next.presets.some(p => p.id === id)) return null;
      next.presets.push({ id, config: structuredClone(change.config) });
    } else {
      const row = next.presets.find(p => p.id === change.id);
      if (!row) return null;
      row.config = structuredClone(change.config);
    }
  } else {
    if (!next.presets.some(p => p.id === change.id)) return null;
    if (change.action === "default") next.defaultId = change.id;
    else if (change.action === "remove") {
      if (change.id === next.defaultId) return null;
      next.presets = next.presets.filter(p => p.id !== change.id);
    } else return null;
  }
  return next;
}

export function parseFreePresetMutation(input: unknown, parseConfig: (raw: unknown) => FreeSession | null): FreePresetMutation | null {
  if (exactRecord(input, "action,config,id") && input.action === "save") {
    if (input.id !== null && !validFreePresetId(input.id)) return null;
    const config = parseConfig(input.config);
    return config ? { action: "save", id: input.id, config } : null;
  }
  if (exactRecord(input, "action,id") && (input.action === "default" || input.action === "remove") && validFreePresetId(input.id))
    return { action: input.action, id: input.id };
  return null;
}
