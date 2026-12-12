import "server-only";
import { createHash } from "node:crypto";
import { fileWorkspace, kclLocalRoot } from "./kclWorkspace";
import { readKclV2Inventory, readKclV2InventoryForSource } from "./kclYasuragiInventory";
import { readKclFullYasuragiMigration } from "./kclYasuragiFullMigration";
import { readKclPoseCatalogue } from "./kclYasuragiCatalogue";
import { kclFixtureSourceIdentity } from "./kclMigrationEvidence";
import { readKclOwnerAdoption } from "./kclOwnerAdoption";

const HASH = /^[a-f0-9]{64}$/;
type Decision = { fullPreviewChecked: boolean; miniPreviewChecked: boolean; ownerAccepted: boolean };
type RecordV1 = { format: "kcl.yasuragi.accepted-practice.v1"; practiceId: string; draftId: string; sourceSha: string;
  snapshotSha: string; acceptedAt: string; decision: { fullPreviewChecked: true; miniPreviewChecked: true; ownerAccepted: true }; provenance: "fixture" };
type RecordV2 = Omit<RecordV1, "format"> & { format: "kcl.yasuragi.accepted-practice.v2"; semanticSha: string };
type RecordV3 = Omit<RecordV2, "format" | "provenance"> & { format: "kcl.yasuragi.accepted-practice.v3";
  provenance: "verified-local"; origin: "imported-source" | "local-authoring"; sourceExportSha: string; sourceReceiptSha: string };
type RecordV4 = Omit<RecordV2, "format" | "provenance"> & { format: "kcl.yasuragi.accepted-practice.v4";
  provenance: "owner-adopted-local"; sourceReceiptSha: string };
const sha = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const key = (practiceId: string) => {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(practiceId)) throw new Error("Invalid practice ID");
  return `yasuragi/accepted-practices/${practiceId}.json`;
};
function workspace() {
  const root = kclLocalRoot();
  if (!root) throw new Error("KCL local mode required");
  return fileWorkspace(root);
}
function fingerprint(snapshot: Awaited<ReturnType<typeof readKclV2InventoryForSource>>) {
  return sha({ draftSha: snapshot.draftSha, dependentPoseHashes: snapshot.dependentPoseHashes,
    imageHashes: snapshot.imageHashes, coverHash: snapshot.coverHash, inventory: snapshot.inventory });
}
function semanticFingerprint(snapshot: Awaited<ReturnType<typeof readKclV2InventoryForSource>>) {
  return sha({ draftSha: snapshot.draftSha, dependentPoseSemanticHashes: snapshot.dependentPoseSemanticHashes,
    equipmentSemanticHashes: snapshot.equipmentSemanticHashes, coverHash: snapshot.coverHash, inventory: { ...snapshot.inventory,
      poses: snapshot.inventory.poses.map(({ imageUrl, ...pose }) => pose) } });
}

/** Content acceptance is separate from the trial pointer; stale dependencies revoke current status. */
export async function readKclV2Acceptance(practiceId: string, repo = process.cwd()) {
  return workspace().withYasuragiLock(async () => {
  const stored = await workspace().read(key(practiceId), 8_000);
  if (!stored) return null;
  const value: unknown = JSON.parse(stored.bytes.toString("utf8"));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid v2 acceptance");
  const row = value as Record<string, unknown>;
  const isV2 = row.format === "kcl.yasuragi.accepted-practice.v2";
  const isV3 = row.format === "kcl.yasuragi.accepted-practice.v3";
  const isV4 = row.format === "kcl.yasuragi.accepted-practice.v4";
  if (Object.keys(row).sort().join("|") !== (isV4 ? "acceptedAt|decision|draftId|format|practiceId|provenance|semanticSha|snapshotSha|sourceReceiptSha|sourceSha" :
    isV3 ? "acceptedAt|decision|draftId|format|origin|practiceId|provenance|semanticSha|snapshotSha|sourceExportSha|sourceReceiptSha|sourceSha" :
    isV2 ? "acceptedAt|decision|draftId|format|practiceId|provenance|semanticSha|snapshotSha|sourceSha" :
    "acceptedAt|decision|draftId|format|practiceId|provenance|snapshotSha|sourceSha") ||
    (!isV4 && !isV3 && !isV2 && row.format !== "kcl.yasuragi.accepted-practice.v1") || row.practiceId !== practiceId ||
    row.provenance !== (isV4 ? "owner-adopted-local" : isV3 ? "verified-local" : "fixture") ||
    typeof row.draftId !== "string" || typeof row.sourceSha !== "string" || !HASH.test(row.sourceSha) ||
    typeof row.snapshotSha !== "string" || !HASH.test(row.snapshotSha) ||
    ((isV2 || isV3 || isV4) && (typeof row.semanticSha !== "string" || !HASH.test(row.semanticSha))) ||
    (isV4 && (typeof row.sourceReceiptSha !== "string" || !HASH.test(row.sourceReceiptSha))) ||
    (isV3 && (typeof row.sourceExportSha !== "string" || !HASH.test(row.sourceExportSha) ||
      typeof row.sourceReceiptSha !== "string" || !HASH.test(row.sourceReceiptSha) ||
      !["imported-source", "local-authoring"].includes(String(row.origin)))) ||
    typeof row.acceptedAt !== "string" || !Number.isFinite(Date.parse(row.acceptedAt)) ||
    !row.decision || typeof row.decision !== "object" || Array.isArray(row.decision) ||
    Object.keys(row.decision).sort().join("|") !== "fullPreviewChecked|miniPreviewChecked|ownerAccepted" ||
    !Object.values(row.decision).every(value => value === true)) throw new Error("Invalid v2 acceptance");
  const record = value as RecordV1 | RecordV2 | RecordV3 | RecordV4;
  let current = false;
  try {
    const snapshot = await readKclV2InventoryForSource(practiceId, record.draftId, record.sourceSha, repo);
    current = snapshot.draftId === record.draftId && snapshot.draftSha === record.sourceSha &&
      snapshot.inventory.readyForOwnerReview && (record.format !== "kcl.yasuragi.accepted-practice.v1" ?
        semanticFingerprint(snapshot) === record.semanticSha : fingerprint(snapshot) === record.snapshotSha);
  } catch { current = false; }
  let readyForRelease = false;
  if (record.format === "kcl.yasuragi.accepted-practice.v3" && current) {
    const base = await readKclFullYasuragiMigration();
    const origin = base?.source.v2.accepted.some(item => item.practiceId === practiceId &&
      item.draftId === record.draftId && item.sourceSha === record.sourceSha) ? "imported-source" : "local-authoring";
    readyForRelease = !!base?.approved && base.receiptSha === record.sourceReceiptSha &&
      base.sourceExportSha === record.sourceExportSha && record.origin === origin &&
      !!process.env.KCL_YASURAGI_TRUSTED_SOURCE_ID &&
      base.body.sourceIdentity === process.env.KCL_YASURAGI_TRUSTED_SOURCE_ID &&
      !kclFixtureSourceIdentity(base.body.sourceIdentity) &&
      (await readKclPoseCatalogue())?.source === "verified-live";
  }
  if (record.format === "kcl.yasuragi.accepted-practice.v4" && current) {
    const root = kclLocalRoot();
    const adoption = root ? await readKclOwnerAdoption(root) : null;
    readyForRelease = !!adoption && sha(adoption) === record.sourceReceiptSha &&
      (await readKclPoseCatalogue())?.source === "fixture";
  }
  return { ...record, sha: stored.sha, current, readyForRelease };
  });
}

export async function acceptKclV2Practice(practiceId: string, expectedSha: string | null, decision: Decision, repo = process.cwd(), expectedInventorySha?: string,
  beforeFinalCheck?: () => Promise<void>) {
  return workspace().withYasuragiLock(async () => {
  if (decision.fullPreviewChecked !== true || decision.miniPreviewChecked !== true || decision.ownerAccepted !== true)
    throw new Error("Explicit owner decision and full and mini private playback are required");
  const before = await readKclV2Acceptance(practiceId, repo);
  if ((before?.sha ?? null) !== expectedSha) throw new Error("V2 acceptance revision conflict");
  const snapshot = await readKclV2Inventory(practiceId, repo);
  if (!expectedInventorySha || snapshot.inventorySha !== expectedInventorySha) throw new Error("V2 trial snapshot changed");
  if (!snapshot.inventory.readyForOwnerReview) throw new Error("V2 structural, dependency or image gate is blocked");
  // The final read runs before the pointer write, so an observed source race leaves the old receipt intact.
  if (beforeFinalCheck) await beforeFinalCheck();
  const finalSnapshot = await readKclV2Inventory(practiceId, repo);
  if (finalSnapshot.inventorySha !== snapshot.inventorySha) throw new Error("V2 trial snapshot changed before acceptance write");
  const finalPrevious = await workspace().read(key(practiceId), 8_000);
  if ((finalPrevious?.sha ?? null) !== expectedSha) throw new Error("V2 acceptance revision conflict");
  const base = await readKclFullYasuragiMigration();
  const catalogue = await readKclPoseCatalogue();
  if (base && (!base.approved || catalogue?.source !== "verified-live"))
    throw new Error("Verified Yasuragi migration import missing");
  const root = kclLocalRoot();
  const adoption = !base && root && catalogue?.source === "fixture" ? await readKclOwnerAdoption(root) : null;
  const shared = { practiceId,
    draftId: snapshot.draftId, sourceSha: snapshot.draftSha, snapshotSha: fingerprint(snapshot), semanticSha: semanticFingerprint(snapshot),
    acceptedAt: new Date().toISOString(), decision: { fullPreviewChecked: true, miniPreviewChecked: true, ownerAccepted: true },
  } as const;
  const record: RecordV2 | RecordV3 | RecordV4 = base ? { ...shared, format: "kcl.yasuragi.accepted-practice.v3",
    provenance: "verified-local", sourceExportSha: base.sourceExportSha, sourceReceiptSha: base.receiptSha,
    origin: base.source.v2.accepted.some(item => item.practiceId === practiceId &&
      item.draftId === snapshot.draftId && item.sourceSha === snapshot.draftSha) ? "imported-source" : "local-authoring" }
    : adoption ? { ...shared, format: "kcl.yasuragi.accepted-practice.v4", provenance: "owner-adopted-local",
      sourceReceiptSha: sha(adoption) }
    : { ...shared, format: "kcl.yasuragi.accepted-practice.v2", provenance: "fixture" };
  const bytes = Buffer.from(`${JSON.stringify(record, null, 2)}\n`, "utf8");
  if (expectedSha === null) await workspace().create(key(practiceId), bytes);
  else await workspace().cas(key(practiceId), expectedSha, bytes);
  const after = await readKclV2Acceptance(practiceId, repo);
  if (!after || !after.current || after.snapshotSha !== record.snapshotSha) throw new Error("V2 acceptance outcome uncertain");
  return after;
  });
}
