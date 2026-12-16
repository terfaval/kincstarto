import "server-only";
import { randomUUID } from "node:crypto";
import { fileWorkspace, kclLocalRoot } from "../../../lib/kclWorkspace.ts";
import { freeSessionAudioCatalogue } from "./free-session-editor.ts";
import type { FreeSession } from "./free-session-core.ts";
import { FreeSessionSchema, resolveFreeSession } from "./resolve-free-session.ts";
import { initialFreePresetLibrary, mutateFreePresetLibrary, parseFreePresetMutation, readFreePresetLibrary, selectedFreePreset, type FreePresetLibrary } from "./free-preset-library.ts";

const KEY = "tamayura/free-default.json";
export const FREE_DEFAULT_MAX_BYTES = 512_000; // one mutation request
export const FREE_LIBRARY_MAX_BYTES = 8_000_000; // bounded persisted collection
const digest = /^[a-f0-9]{64}$/;

export type SharedFreeDefault = {
  config: FreeSession | null;
  library: FreePresetLibrary | null;
  source: "local" | "published" | "unavailable";
  editable: boolean;
  revision: string | null;
};

function checkedConfig(input: unknown): FreeSession | null {
  if (!resolveFreeSession(input, freeSessionAudioCatalogue()).ok) return null;
  const parsed = FreeSessionSchema.safeParse(input);
  return parsed.success ? parsed.data : null;
}

function readLibrary(bytes: Uint8Array | undefined): FreePresetLibrary | null {
  return bytes ? readFreePresetLibrary(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)), checkedConfig)
    : readFreePresetLibrary(initialFreePresetLibrary(), checkedConfig);
}

/** One source for both rooms. Never substitute a seed for corrupt storage.
 * Only the selected config is handed to the public client. */
export async function loadSharedFreeDefault(): Promise<SharedFreeDefault> {
  try {
    const root = kclLocalRoot();
    const stored = root ? await fileWorkspace(root).read(KEY, FREE_LIBRARY_MAX_BYTES) : null;
    const library = readLibrary(stored?.bytes);
    if (!library) throw new Error("Invalid shared free library");
    return { config: selectedFreePreset(library), library, source: stored ? "local" : "published", editable: root !== null, revision: stored?.sha ?? null };
  } catch {
    return { config: null, library: null, source: "unavailable", editable: false, revision: null };
  }
}

export type SaveFreeDefaultResult =
  | { ok: true; config: FreeSession; library: FreePresetLibrary; revision: string }
  | { ok: false; status: 400 | 409 | 503; error: string };

/** Caller must authenticate and verify origin first. The exact local revision is the
 * write precondition; no writes to the checkout, released data or browser storage. */
export async function saveSharedFreeDefault(input: unknown): Promise<SaveFreeDefaultResult> {
  const invalid = { ok: false, status: 400, error: "Érvénytelen beállítás, vagy a gyűjtemény elérte a korlátját. Az aktív alapértelmezett nem törölhető." } as const;
  const unavailable = { ok: false, status: 503, error: "A helyi Műhely nem érhető el. Nem történt igazolt mentés." } as const;
  const conflict = { ok: false, status: 409, error: "A gyűjtemény időközben változott, vagy a mentés ütközött. Ellenőrizd az aktuális beállításokat az oldal újratöltése után." } as const;
  try {
    const root = kclLocalRoot();
    if (!root) return unavailable;
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        Object.keys(input).sort().join(",") !== "change,expectedRevision") return invalid;
    const { change: raw, expectedRevision } = input as { change: unknown; expectedRevision: unknown };
    if (expectedRevision !== null && (typeof expectedRevision !== "string" || !digest.test(expectedRevision))) return invalid;
    const change = parseFreePresetMutation(raw, checkedConfig);
    if (!change) return invalid;
    const workspace = fileWorkspace(root);
    const current = await workspace.read(KEY, FREE_LIBRARY_MAX_BYTES);
    const existing = readLibrary(current?.bytes);
    if (!existing) return unavailable;
    if ((current?.sha ?? null) !== expectedRevision) return conflict;
    const library = mutateFreePresetLibrary(existing, change, randomUUID);
    if (!library) return invalid;
    const bytes = Buffer.from(JSON.stringify(library, null, 2) + "\n", "utf8");
    if (bytes.length > FREE_LIBRARY_MAX_BYTES) return invalid;
    try {
      const saved = expectedRevision === null
        ? await workspace.create(KEY, bytes)
        : await workspace.cas(KEY, expectedRevision, bytes);
      return { ok: true, config: selectedFreePreset(library), library, revision: saved.sha };
    } catch (error) {
      if (error instanceof Error && (
        ["Workspace write conflict or recovery required", "Workspace object already exists", "Workspace revision conflict"].includes(error.message) ||
        (error as NodeJS.ErrnoException).code === "EEXIST"
      )) return conflict;
      return unavailable;
    }
  } catch {
    return unavailable;
  }
}
