import "server-only";
import { createHash } from "node:crypto";
import { fileWorkspace, kclLocalRoot } from "@/lib/kclWorkspace";
import { readKclPoseCatalogue } from "@/lib/kclYasuragiCatalogue";
import { verifyKclLocalPoseImages } from "@/lib/kclYasuragiImages";
import { resolveKclEquipmentDependencies } from "@/lib/kclYasuragiEquipment";
import { listRepoKclV2Practices } from "@/lib/kclYasuragiRepo";
import { inspectKclV2Inventory } from "./kcl-v2-inventory";
import { MAX_SAVED_BYTES, parseSavedPracticeV2Draft } from "./practice-v2-draft-store";
import { parseTransferPackage, type ParsedTransferItem } from "./kcl02-transfer-core";

const ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
const SHA = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const hash = (value: Uint8Array | string) => createHash("sha256").update(value).digest("hex");
export const transferReceiptKey = (id: string) => `kcl02/yasuragi/transfers/v1/${id}`;
const receiptKey = transferReceiptKey;
const draftKey = (id: string) => `yasuragi/practice-v2-drafts/${id}`;
type Workspace = ReturnType<typeof fileWorkspace>;
type LocalDraft = { draftId: string; practiceId: string; scriptSha256: string; rawSha256: string };
export type Receipt = { format: "kcl.cloud-transfer-receipt.v1"; status: "adopted"; receivedAt: string;
  packageSha256: string; exportId: string; sourcePath: string; sourceDraftId: string; sourceRawSha256: string;
  scriptSha256: string; localDraftId: string; localReadbackSha256: string };
export type TransferRow = { draftId: string; practiceId: string; title: string; version: string;
  state: "new" | "already_adopted" | "identical_local" | "conflict" | "dependency_blocked";
  detail: string; localDraftId: string | null; dependencySha: string | null };

async function localDrafts(workspace: Workspace): Promise<LocalDraft[]> {
  const ids = await workspace.list("yasuragi/practice-v2-drafts");
  if (ids.length > 2000) throw new Error("Túl sok helyi tervezet; az azonosság nem ellenőrizhető.");
  const result: LocalDraft[] = [];
  for (const id of ids) {
    if (!ID.test(id)) continue;
    const stored = await workspace.read(draftKey(id), MAX_SAVED_BYTES);
    if (!stored) throw new Error("A helyi tervezetlista közben megváltozott.");
    const draft = parseSavedPracticeV2Draft(new TextDecoder("utf-8", { fatal: true }).decode(stored.bytes), id);
    result.push({ draftId: id, practiceId: draft.script.practiceId, scriptSha256: draft.sha256, rawSha256: stored.sha });
  }
  return result.sort((a, b) => a.draftId.localeCompare(b.draftId));
}

export function parseTransferReceipt(raw: Buffer, id: string): Receipt {
  if (raw.length > 4096) throw new Error("Túlméretezett átadási igazolás.");
  const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Hibás átadási igazolás.");
  const row = value as Record<string, unknown>;
  if (Object.keys(row).sort().join("|") !== "exportId|format|localDraftId|localReadbackSha256|packageSha256|receivedAt|scriptSha256|sourceDraftId|sourcePath|sourceRawSha256|status" ||
      row.format !== "kcl.cloud-transfer-receipt.v1" || row.status !== "adopted" || row.sourceDraftId !== id ||
      row.sourcePath !== `kcl02/yasuragi/practice-v2-drafts/v1/${id}` ||
      typeof row.exportId !== "string" || !UUID.test(row.exportId) ||
      typeof row.localDraftId !== "string" || !ID.test(row.localDraftId) ||
      typeof row.receivedAt !== "string" || !Number.isFinite(Date.parse(row.receivedAt)) ||
      [row.packageSha256, row.sourceRawSha256, row.scriptSha256, row.localReadbackSha256].some(v => typeof v !== "string" || !SHA.test(v)))
    throw new Error("Hibás átadási igazolás.");
  return row as Receipt;
}

async function readReceipt(workspace: Workspace, id: string) {
  const stored = await workspace.read(receiptKey(id), 4096);
  return stored ? parseTransferReceipt(stored.bytes, id) : null;
}

async function dependencyEvidence(entry: ParsedTransferItem, repo: string) {
  const catalogue = await readKclPoseCatalogue();
  if (!catalogue) return { ok: false, sha: null, detail: "A helyi ászanatár nem olvasható." };
  const ids = new Set([...entry.item.dependencies.requiredPoseIds, ...entry.item.dependencies.optionalPoseIds]);
  const evidence = await verifyKclLocalPoseImages(repo, catalogue.poses.filter(pose => ids.has(pose.id)));
  const inventory = inspectKclV2Inventory(entry.draft.script, catalogue.poses, evidence.verified);
  let equipment: Awaited<ReturnType<typeof resolveKclEquipmentDependencies>> | null = null;
  try { equipment = await resolveKclEquipmentDependencies(inventory.equipmentKeys, repo); }
  catch { /* Missing equipment is a blocked dependency, never an empty catalogue. */ }
  const sha = hash(JSON.stringify({ catalogueSha: catalogue.sha, inventory, imageHashes: evidence.hashes,
    equipmentSemanticHashes: equipment?.semanticHashes ?? null, equipmentImageHashes: equipment?.imageHashes ?? null }));
  return { ok: inventory.readyForOwnerReview && equipment !== null, sha,
    detail: inventory.blockers.map(blocker => blocker.detail).join(" ") || (equipment ? "" : "A helyi eszközfüggőség nem igazolt.") };
}

async function assess(workspace: Workspace, entries: ParsedTransferItem[], packageSha256: string, repo: string) {
  const local = await localDrafts(workspace);
  const publicIds = new Set((await listRepoKclV2Practices(repo)).map(row => row.practiceId));
  const inPackage = new Map<string, Set<string>>();
  for (const entry of entries) {
    const values = inPackage.get(entry.draft.script.practiceId) ?? new Set<string>();
    values.add(entry.draft.sha256); inPackage.set(entry.draft.script.practiceId, values);
  }
  const rows: TransferRow[] = [];
  for (const entry of entries) {
    const { item, draft } = entry;
    const base = { draftId: item.draftId, practiceId: item.practiceId, title: draft.script.title, version: item.version };
    const receipt = await readReceipt(workspace, item.draftId);
    if (receipt) {
      const target = local.find(row => row.draftId === receipt.localDraftId);
      if (receipt.sourcePath !== item.blobPathname || receipt.sourceRawSha256 !== item.sourceSha256 ||
          receipt.scriptSha256 !== item.scriptSha256 || !target || target.rawSha256 !== receipt.localReadbackSha256 ||
          target.scriptSha256 !== item.scriptSha256)
        rows.push({ ...base, state: "conflict", detail: "A korábbi átvételi igazolás vagy a helyi tervezet eltér.", localDraftId: null, dependencySha: null });
      else rows.push({ ...base, state: "already_adopted", detail: "A felhőforrás már igazoltan át van véve.", localDraftId: target.draftId, dependencySha: null });
      continue;
    }
    if ((inPackage.get(item.practiceId)?.size ?? 0) > 1 || publicIds.has(item.practiceId) ||
        local.some(row => row.practiceId === item.practiceId && row.scriptSha256 !== item.scriptSha256) ||
        local.some(row => row.draftId === item.draftId && row.scriptSha256 !== item.scriptSha256)) {
      rows.push({ ...base, state: "conflict", detail: "Azonos gyakorlásazonosítóhoz eltérő helyi, kiadott vagy csomagbeli tartalom tartozik.", localDraftId: null, dependencySha: null });
      continue;
    }
    const identical = local.find(row => row.practiceId === item.practiceId && row.scriptSha256 === item.scriptSha256);
    const evidence = await dependencyEvidence(entry, repo);
    if (!evidence.ok) rows.push({ ...base, state: "dependency_blocked", detail: evidence.detail, localDraftId: identical?.draftId ?? null, dependencySha: evidence.sha });
    else rows.push({ ...base, state: identical ? "identical_local" : "new",
      detail: identical ? "Azonos natív tartalom már létezik helyben; csak az átadási igazolás készül." : "Új tervezetként átvehető.",
      localDraftId: identical?.draftId ?? item.draftId, dependencySha: evidence.sha });
  }
  const previewSha = hash(JSON.stringify({ packageSha256, local, publicIds: [...publicIds].sort(), rows }));
  return { rows, previewSha };
}

async function adoptOne(workspace: Workspace, entry: ParsedTransferItem, localDraftId: string, packageSha256: string, exportId: string) {
  const key = draftKey(localDraftId);
  let stored = await workspace.read(key, MAX_SAVED_BYTES);
  if (!stored) {
    if (localDraftId !== entry.item.draftId) throw new Error("Az egyező helyi tervezet eltűnt.");
    try { await workspace.create(key, entry.bytes); }
    catch { /* Read back before classifying a create outcome as failed or committed. */ }
    stored = await workspace.read(key, MAX_SAVED_BYTES);
  }
  if (!stored) throw new Error("A natív mentés eredménye bizonytalan; friss előnézet szükséges.");
  const saved = parseSavedPracticeV2Draft(new TextDecoder("utf-8", { fatal: true }).decode(stored.bytes), localDraftId);
  if (saved.sha256 !== entry.item.scriptSha256 || saved.script.practiceId !== entry.item.practiceId ||
      (localDraftId === entry.item.draftId && stored.sha !== entry.item.sourceSha256))
    throw new Error("A helyi tervezet visszaolvasott tartalma eltér.");
  const receipt: Receipt = { format: "kcl.cloud-transfer-receipt.v1", status: "adopted", receivedAt: new Date().toISOString(),
    packageSha256, exportId, sourcePath: entry.item.blobPathname, sourceDraftId: entry.item.draftId,
    sourceRawSha256: entry.item.sourceSha256, scriptSha256: entry.item.scriptSha256,
    localDraftId, localReadbackSha256: stored.sha };
  const receiptBytes = Buffer.from(`${JSON.stringify(receipt, null, 2)}\n`, "utf8");
  try { await workspace.create(receiptKey(entry.item.draftId), receiptBytes); }
  catch { /* A committed receipt can be found by exact readback. */ }
  const after = await readReceipt(workspace, entry.item.draftId);
  if (!after || after.sourceRawSha256 !== receipt.sourceRawSha256 || after.scriptSha256 !== receipt.scriptSha256 ||
      after.localDraftId !== localDraftId || after.localReadbackSha256 !== stored.sha)
    throw new Error("Az átadási igazolás eredménye bizonytalan; friss előnézet szükséges.");
  return { localDraftId, receipt: after };
}

/** Preview is read-only except for the shared lock file; commit uses the exact same assessment under one lock. */
export async function inspectLocalCloudTransfer(raw: string, repo = process.cwd()) {
  const root = kclLocalRoot();
  if (!root) throw new Error("A helyi munkatár szükséges.");
  const parsed = parseTransferPackage(raw);
  const workspace = fileWorkspace(root);
  return workspace.withYasuragiLock(async () => ({ ...await assess(workspace, parsed.items, parsed.pack.manifestSha256, repo),
    exportId: parsed.pack.exportId, packageSha256: parsed.pack.manifestSha256 }));
}

export async function commitLocalCloudTransfer(raw: string, expectedPreviewSha: string, repo = process.cwd()) {
  if (!SHA.test(expectedPreviewSha)) throw new Error("Érvénytelen előnézetlenyomat.");
  const root = kclLocalRoot();
  if (!root) throw new Error("A helyi munkatár szükséges.");
  const parsed = parseTransferPackage(raw);
  const workspace = fileWorkspace(root);
  return workspace.withYasuragiLock(async () => {
    const current = await assess(workspace, parsed.items, parsed.pack.manifestSha256, repo);
    if (current.previewSha !== expectedPreviewSha) throw new Error("Az előnézet vagy a helyi tartalom megváltozott; új ellenőrzés szükséges.");
    const results = [];
    for (const row of current.rows) {
      if (row.state !== "new" && row.state !== "identical_local") { results.push({ ...row, outcome: "skipped" as const }); continue; }
      const entry = parsed.items.find(value => value.item.draftId === row.draftId)!;
      try {
        const adopted = await adoptOne(workspace, entry, row.localDraftId!, parsed.pack.manifestSha256, parsed.pack.exportId);
        results.push({ ...row, outcome: "adopted" as const, localDraftId: adopted.localDraftId });
      } catch (cause) {
        results.push({ ...row, outcome: "uncertain" as const, detail: cause instanceof Error ? cause.message : "Az átvétel kimenetele bizonytalan." });
      }
    }
    return { exportId: parsed.pack.exportId, results };
  });
}
