/** AK03/2b: private editorial registry, independent of canonical poses and playback. */
import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { buildPoseFamilyReview, parsePoseFamilyPilot, PoseFamilyContractError, type PoseFamilyPilot, type PoseFamilyPose } from "./pose-families.ts";
import { exportFamilyProposal } from "./pose-family-workspace.ts";

export const MAX_REGISTRY_BYTES = 1_000_000;
export const REGISTRY_VIEW_FORMAT = "yasuragi.pose-families.registry-review.v1";
const RECORD_FORMAT = "yasuragi.pose-families.registry.v1";
const digest = (raw: string) => createHash("sha256").update(raw).digest("hex");
const jsonDigest = (value: unknown) => digest(JSON.stringify(value));
const bounded = (raw: string) => {
  if (Buffer.byteLength(raw, "utf8") > MAX_REGISTRY_BYTES) throw new Error("A családregiszter túl nagy.");
  return raw;
};
export class FamilyRegistryConflict extends Error {
  constructor(message = "A családregiszter közben megváltozott. Frissítsd és ellenőrizd újra a javaslatot.") { super(message); this.name = "FamilyRegistryConflict"; }
}
export class FamilyRegistrySaveUncertain extends Error {
  constructor() { super("A mentés eredménye nem igazolható. Frissítsd a nézetet; ne ismételd automatikusan."); this.name = "FamilyRegistrySaveUncertain"; }
}
export type RegistryBackend = {
  kind: "local" | "private_blob";
  read: () => Promise<{ raw: string; version: string } | null>;
  compareAndSwap: (raw: string, expectedVersion: string | null) => Promise<string>;
};
export type FamilyCatalogueSnapshot = { revision: string; rows: PoseFamilyPose[] };
type RegistryRecord = { format: typeof RECORD_FORMAT; saveId: string; savedAt: string; proposal: PoseFamilyPilot };
type RegistrySnapshot = { revision: string; backendVersion: string | null; savedAt: string | null; proposal: PoseFamilyPilot };
function parseRecord(raw: string): RegistryRecord {
  const value: unknown = JSON.parse(bounded(raw));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Sérült családregiszter.");
  const r = value as Record<string, unknown>;
  if (Object.keys(r).sort().join("|") !== "format|proposal|saveId|savedAt" || r.format !== RECORD_FORMAT ||
      typeof r.saveId !== "string" || !/^[a-f0-9-]{36}$/.test(r.saveId) || typeof r.savedAt !== "string" ||
      !Number.isFinite(Date.parse(r.savedAt))) throw new Error("Sérült családregiszter-metaadat.");
  const proposal = parsePoseFamilyPilot(r.proposal);
  if (proposal.sourceGeneratedAt !== r.savedAt) throw new Error("Eltérő mentési időpont.");
  return { format: RECORD_FORMAT, saveId: r.saveId, savedAt: r.savedAt, proposal };
}
export async function readFamilyRegistry(backend: RegistryBackend, seed: unknown): Promise<RegistrySnapshot> {
  const stored = await backend.read();
  if (!stored) {
    const proposal = parsePoseFamilyPilot(seed);
    return { proposal, revision: `${backend.kind}:seed:${jsonDigest(proposal)}`, backendVersion: null, savedAt: null };
  }
  if (!stored.version) throw new Error("Hiányzó tárolói revízió.");
  let record: RegistryRecord;
  try { record = parseRecord(stored.raw); }
  catch { throw new Error("A tárolt családregiszter sérült; kézi ellenőrzés szükséges."); }
  return { proposal: record.proposal, revision: `${backend.kind}:${stored.version}`, backendVersion: stored.version, savedAt: record.savedAt };
}
export function familyCatalogueFingerprint(catalogue: FamilyCatalogueSnapshot) {
  // The canonical revision covers the pose records; the projected metadata also detects overlay/readiness changes.
  return jsonDigest(catalogue.rows.map(({ poseId, nameHu, status, contentStatus, validated, imageReady }) => ({ poseId, nameHu, status, contentStatus, validated, imageReady })));
}
export function familyRegistryView(snapshot: RegistrySnapshot, catalogue: FamilyCatalogueSnapshot, storage: RegistryBackend["kind"]) {
  return { format: REGISTRY_VIEW_FORMAT, registryRevision: snapshot.revision,
    source: snapshot.savedAt === null ? "repo_pilot" as const : "stored" as const,
    savedAt: snapshot.savedAt, storage, catalogueFingerprint: familyCatalogueFingerprint(catalogue),
    review: buildPoseFamilyReview(snapshot.proposal, catalogue.rows, catalogue.revision) };
}
export type FamilyRegistryView = ReturnType<typeof familyRegistryView>;
function parseSave(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new PoseFamilyContractError("Hibás mentési kérés.");
  const r = value as Record<string, unknown>;
  if (Object.keys(r).sort().join("|") !== "confirm|expectedCatalogueFingerprint|expectedCatalogueRevision|expectedRegistryRevision|proposal" || r.confirm !== true ||
      typeof r.expectedRegistryRevision !== "string" || !r.expectedRegistryRevision || r.expectedRegistryRevision.length > 512 ||
      typeof r.expectedCatalogueRevision !== "string" || !r.expectedCatalogueRevision || r.expectedCatalogueRevision.length > 512 ||
      typeof r.expectedCatalogueFingerprint !== "string" || !/^[a-f0-9]{64}$/.test(r.expectedCatalogueFingerprint)) throw new PoseFamilyContractError("Megerősítés és a két aktuális revízió szükséges.");
  return { expectedRegistryRevision: r.expectedRegistryRevision, expectedCatalogueRevision: r.expectedCatalogueRevision,
    expectedCatalogueFingerprint: r.expectedCatalogueFingerprint, proposal: parsePoseFamilyPilot(r.proposal) };
}
function assertCatalogue(catalogue: FamilyCatalogueSnapshot, request: ReturnType<typeof parseSave>) {
  if (catalogue.revision !== request.expectedCatalogueRevision || familyCatalogueFingerprint(catalogue) !== request.expectedCatalogueFingerprint) {
    throw new FamilyRegistryConflict("Az ászanatár közben megváltozott. Frissítsd és ellenőrizd újra a javaslatot.");
  }
}
/** The registry has one CAS boundary. A separate pose store cannot participate in its atomic commit.
 * Check current canonical rows twice before CAS; every subsequent read re-resolves all references.
 */
export async function saveFamilyRegistry(backend: RegistryBackend, seed: unknown, value: unknown,
    readCatalogue: () => Promise<FamilyCatalogueSnapshot>, now = () => new Date().toISOString()) {
  const request = parseSave(value);
  const snapshot = await readFamilyRegistry(backend, seed);
  if (snapshot.revision !== request.expectedRegistryRevision) throw new FamilyRegistryConflict();
  const catalogue = await readCatalogue();
  assertCatalogue(catalogue, request);
  const review = buildPoseFamilyReview(request.proposal, catalogue.rows, catalogue.revision);
  if (!review.referencesValid) throw new PoseFamilyContractError("Feloldhatatlan pózhivatkozás van a javaslatban.");
  const savedAt = now();
  const proposal = exportFamilyProposal(request.proposal, catalogue.rows, catalogue.revision, savedAt);
  const raw = bounded(JSON.stringify({ format: RECORD_FORMAT, saveId: randomUUID(), savedAt, proposal } satisfies RegistryRecord) + "\n");
  assertCatalogue(await readCatalogue(), request);
  const version = await backend.compareAndSwap(raw, snapshot.backendVersion);
  // Confirm exact bytes/version. Do not retry a write with an uncertain outcome.
  const confirmed = await backend.read().catch(() => null);
  if (!version || !confirmed || confirmed.version !== version || confirmed.raw !== raw) throw new FamilyRegistrySaveUncertain();
  return { ok: true as const, registryRevision: `${backend.kind}:${version}`, savedAt, approval: "unchanged" as const, runtimeAlternatives: false as const };
}

/** A local write lock plus same-directory atomic rename; never truncate existing registry. */
export function localFamilyRegistryBackend(path: string): RegistryBackend {
  async function read() {
    try { const raw = bounded(await readFile(path, "utf8")); return { raw, version: digest(raw) }; }
    catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT") return null; throw cause; }
  }
  return { kind: "local", read, compareAndSwap: async (raw, expectedVersion) => {
    await mkdir(dirname(path), { recursive: true });
    const lock = `${path}.lock`;
    try { await mkdir(lock); }
    catch (cause) { if ((cause as NodeJS.ErrnoException).code === "EEXIST") throw new FamilyRegistryConflict(); throw cause; }
    const temp = `${path}.${randomUUID()}.tmp`;
    try {
      const previous = await read();
      if ((previous?.version ?? null) !== expectedVersion) throw new FamilyRegistryConflict();
      const file = await open(temp, "wx");
      try { await file.writeFile(bounded(raw), "utf8"); await file.sync(); } finally { await file.close(); }
      await rename(temp, path);
      return digest(raw);
    } finally { await rm(temp, { force: true }).catch(() => undefined); await rm(lock, { recursive: true, force: true }); }
  } };
}
