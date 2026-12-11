import "server-only";
import { createHash } from "node:crypto";
import { assertKclEvidenceBody, type KclEvidenceBody } from "./kclMigrationEvidence";

const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const HASH = /^[a-f0-9]{64}$/;
type Row = { id: string; sha: string };
type Records = Record<string, Row[]>;
type Inventory = { format: "kcl.migration-inventory.v1"; body: KclEvidenceBody; records: Records; releaseEligible: false };
const groups = { shiori: ["books", "paths", "themes", "tags", "coverRevisions", "coverLedgers"], kaori: ["ingredients", "methods", "teas", "preparationProfiles",
  "editorialIngredients", "editorialMethods", "editorialTeas", "editorialPreparationProfiles"],
  yasuragi: ["practices"] } as const;
const fullYasuragiGroups = ["practices", "v2Drafts", "v2Accepted", "poses", "equipment"];
function inspect(value: unknown): Inventory {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid migration inventory");
  const record = value as Inventory;
  if (Object.keys(record).sort().join("|") !== "body|format|records|releaseEligible" ||
      record.format !== "kcl.migration-inventory.v1" || record.releaseEligible !== false)
    throw new Error("Invalid migration inventory envelope");
  assertKclEvidenceBody(record.body);
  const names = groups[record.body.module];
  const actualNames = record.records && typeof record.records === "object" && !Array.isArray(record.records) ? Object.keys(record.records) : [];
  const expected = [...names].sort().join("|");
  const legacyShiori = record.body.module === "shiori" && actualNames.sort().join("|") === [...groups.shiori.slice(0, 4)].sort().join("|");
  const fullYasuragi = record.body.module === "yasuragi" && actualNames.sort().join("|") === fullYasuragiGroups.slice().sort().join("|");
  if (!record.records || typeof record.records !== "object" || Array.isArray(record.records) ||
      actualNames.sort().join("|") !== expected && !legacyShiori && !fullYasuragi) throw new Error("Invalid migration record groups");
  if (legacyShiori && Object.keys(record.body.assetHashes).length) throw new Error("Legacy Shiori inventory cannot claim cover assets");
  for (const name of actualNames) {
    const rows = record.records[name];
    if (!Array.isArray(rows) || rows.some(row => !row || Object.keys(row).sort().join("|") !== "id|sha" ||
        typeof row.id !== "string" || !row.id || typeof row.sha !== "string" || !HASH.test(row.sha)) ||
        new Set(rows.map(row => row.id)).size !== rows.length ||
        rows.map(row => row.id).join("|") !== rows.map(row => row.id).sort(record.body.module === "yasuragi" ? (a, b) => a.localeCompare(b) : undefined).join("|"))
      throw new Error("Invalid migration record inventory");
  }
  const inventoryBytes = record.body.module === "yasuragi" && !fullYasuragi ? JSON.stringify(record.records.practices) : JSON.stringify(record.records);
  if (sha(inventoryBytes) !== record.body.inventorySha) throw new Error("Migration inventory hash mismatch");
  const ids = record.body.module === "shiori" ? record.records.books.map(row => row.id) :
    record.body.module === "yasuragi" ? record.records.practices.map(row => row.id).sort() :
      actualNames.filter(name => !name.startsWith("editorial")).flatMap(name => record.records[name].map(row => `${name}:${row.id}`)).sort();
  if (ids.join("|") !== record.body.activeIds.join("|")) throw new Error("Migration active ID inventory mismatch");
  return record;
}
function diff(current: Record<string, string>, prior: Record<string, string>) {
  const added: string[] = [], changed: string[] = [], removed: string[] = [];
  for (const [key, hash] of Object.entries(current)) {
    if (!(key in prior)) added.push(key);
    else if (prior[key] !== hash) changed.push(key);
  }
  for (const key of Object.keys(prior)) if (!(key in current)) removed.push(key);
  return { added: added.sort(), changed: changed.sort(), removed: removed.sort() };
}
/** Read-only dry comparison of complete validated module inventories. No import or release decision. */
export function planKclMigration(source: unknown, target: unknown = null) {
  const next = inspect(source), previous = target === null ? null : inspect(target);
  if (previous && previous.body.module !== next.body.module) throw new Error("Migration module mismatch");
  if (previous && previous.body.sourceIdentity === next.body.sourceIdentity &&
      previous.body.sourceRevision === next.body.sourceRevision && previous.body.exportSha !== next.body.exportSha)
    throw new Error("Migration source revision changed without a new revision identity");
  const flatten = (records: Records) => Object.fromEntries(Object.entries(records).flatMap(([kind, rows]) =>
    rows.map(row => [`${kind}:${row.id}`, row.sha])));
  const recordDiff = diff(flatten(next.records), previous ? flatten(previous.records) : {});
  const assetDiff = diff(next.body.assetHashes, previous?.body.assetHashes ?? {});
  return { module: next.body.module, sourceExportSha: next.body.exportSha,
    targetExportSha: previous?.body.exportSha ?? null,
    records: recordDiff, assets: assetDiff,
    missing: { records: recordDiff.removed, assets: assetDiff.removed },
    conflicts: { records: recordDiff.changed, assets: assetDiff.changed,
      sourceIdentityChanged: !!previous && previous.body.sourceIdentity !== next.body.sourceIdentity },
    releaseEligible: false as const, requiresOperatorApproval: true as const,
    blockers: ["A száraz leltár-összehasonlítás önmagában nem migrációs bizonyíték vagy importengedély."] };
}
