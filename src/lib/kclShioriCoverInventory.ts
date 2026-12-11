import "server-only";
import sharp from "sharp";
import { assertRegistry, PREFIX, sha256, type CoverRegistry } from "@/features/shiori/covers/core";
import { activeView, legacyVisibilityByRevision, readLedger } from "@/features/shiori/covers/workflow";
import type { CoverStore } from "@/features/shiori/covers/store";
import { deriveShioriEvidenceBody, parseKclPublicShiori, shioriRecordInventory } from "./kclShioriStore";
import type { KclEvidenceBody } from "./kclMigrationEvidence";

const roleExtension = { master: "png", composed: "png", preview: "webp", thumbnail: "webp", importedPreview: "webp" } as const;
const exportId = /^[A-Za-z0-9_-]{1,100}$/;
type Role = keyof typeof roleExtension;

/** Read-only native cover inventory for a separately exported private object set. */
export async function shioriCoverRecordInventory(libraryValue: unknown, registryValue: unknown,
  objects: Record<string, Buffer>) {
  const library = parseKclPublicShiori(libraryValue);
  const registry: CoverRegistry = assertRegistry(registryValue);
  if (!objects || typeof objects !== "object" || Array.isArray(objects) || Object.keys(objects).length > 20_000)
    throw new Error("Invalid Shiori cover object inventory");
  const hashes: Record<string, string> = {};
  for (const [path, bytes] of Object.entries(objects)) {
    if (!path.startsWith(PREFIX) || path.includes("..") || !Buffer.isBuffer(bytes) || bytes.length > 20_000_000)
      throw new Error("Invalid Shiori cover object");
    hashes[path] = sha256(bytes);
  }
  const store: CoverStore = {
    async read(path) { const bytes = objects[path]; return bytes ? { bytes, etag: `"${sha256(bytes)}"` } : null; },
    async create() { throw new Error("Read-only cover inventory"); },
    async cas() { throw new Error("Read-only cover inventory"); },
  };
  const required = new Set<string>();
  const ledgers = new Set<string>();
  for (const revision of Object.values(registry.revisions)) {
    if (!exportId.test(revision.sourceExportId)) throw new Error("Invalid historical Shiori export ID");
    const ledgerPath = `${PREFIX}exports/${revision.sourceExportId}.json`;
    required.add(ledgerPath); ledgers.add(revision.sourceExportId);
    for (const [role, hash] of Object.entries(revision.assets) as Array<[Role, string]>) {
      const ext = roleExtension[role];
      if (!ext) throw new Error("Unknown Shiori cover asset role");
      const path = `${PREFIX}assets/${role === "importedPreview" ? "imported-preview" : role}/${hash}.${ext}`;
      const bytes = objects[path];
      if (!bytes || sha256(bytes) !== hash) throw new Error(`Missing or corrupt Shiori cover asset: ${path}`);
      const metadata = await sharp(bytes, { failOn: "error", limitInputPixels: 24_000_000 }).metadata();
      if (metadata.format !== ext) throw new Error(`Invalid Shiori cover asset format: ${path}`);
      required.add(path);
    }
  }
  for (const id of ledgers) await readLedger(store, id);
  for (const path of required) if (!objects[path]) throw new Error(`Missing Shiori cover ledger or asset: ${path}`);
  const known = new Set(required);
  if (Object.keys(objects).some(path => !known.has(path))) throw new Error("Unexpected Shiori cover object outside native dependency set");
  const legacyVisibility = await legacyVisibilityByRevision(store, registry);
  const active = activeView(registry, { library, sha256: "", schemaCompatible: true }, legacyVisibility);
  if (Object.keys(active).sort().join("|") !== Object.keys(registry.activeRevisionByBook).sort().join("|"))
    throw new Error("Shiori active cover compatibility or book mismatch");
  return { registrySha: sha256(JSON.stringify(registry)),
    revisions: Object.values(registry.revisions).map(row => ({ id: row.revisionId, sha: sha256(JSON.stringify(row)) }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    ledgers: [...ledgers].sort().map(id => ({ id, sha: hashes[`${PREFIX}exports/${id}.json`] })),
    activeByBook: Object.fromEntries(Object.entries(registry.activeRevisionByBook).sort(([a], [b]) => a.localeCompare(b))),
    assetHashes: Object.fromEntries(Object.entries(hashes).filter(([path]) => path.includes("/assets/"))
      .sort(([a], [b]) => a.localeCompare(b))) };
}

/** One signed source identity must cover both the public catalogue and private native cover dependencies. */
export function shioriFullMigrationInventory(libraryValue: unknown,
  cover: Awaited<ReturnType<typeof shioriCoverRecordInventory>>,
  sourceKind: KclEvidenceBody["sourceKind"], sourceIdentity: string, sourceRevision: string) {
  const catalogue = deriveShioriEvidenceBody(libraryValue, sourceKind, sourceIdentity, sourceRevision);
  const records = { ...shioriRecordInventory(libraryValue), coverRevisions: cover.revisions, coverLedgers: cover.ledgers };
  const body: KclEvidenceBody = { ...catalogue,
    exportSha: sha256(JSON.stringify({ catalogueSha: catalogue.exportSha, registrySha: cover.registrySha,
      ledgers: cover.ledgers, assets: cover.assetHashes })),
    inventorySha: sha256(JSON.stringify(records)), assetHashes: cover.assetHashes };
  return { format: "kcl.migration-inventory.v1" as const, body, records, releaseEligible: false as const };
}
