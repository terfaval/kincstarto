import "server-only";
import { realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { fileWorkspace, kclLocalRoot } from "@/lib/kclWorkspace";
import { MAX_SAVED_BYTES, parseSavedPracticeV2Draft } from "./practice-v2-draft-store";
import { MAX_TRANSFER_BYTES, parseTransferPackage } from "./kcl02-transfer-core";
import { parseTransferReceipt, transferReceiptKey, type Receipt } from "./kcl02-transfer-local";
import { cleanupHash, makeCleanupProof, type CleanupProof } from "./kcl02-cleanup-core";

const ID = /^[0-9]{13}-[0-9a-f-]{36}\.json$/;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const MAX_ARCHIVE_BYTES = 7 * 1024 * 1024;
const archiveKey = (id: string) => `kcl02/yasuragi/archives/v1/${id}`;
type Archive = { format: "kcl.cloud-archive.v1"; archivedAt: string; receiptBase64: string; localBase64: string;
  sourceBase64: string; transferPackageBase64: string | null; manifestSha256: string };

function separate(a: string, b: string) {
  const left = a.toLowerCase(), right = b.toLowerCase();
  if (left === right || left.startsWith(`${right}${sep}`) || right.startsWith(`${left}${sep}`))
    throw new Error("Az archívum külön külső könyvtárat igényel.");
}
async function roots(repo = process.cwd()) {
  const local = kclLocalRoot();
  const archive = process.env.KCL02_YASURAGI_ARCHIVE_DIR;
  if (!local || !archive || !isAbsolute(archive)) throw new Error("A helyi munkatár és a külön archív könyvtár konfigurációja szükséges.");
  const target = resolve(archive), repository = resolve(repo);
  separate(target, local); separate(target, repository);
  if (resolve(await realpath(target)).toLowerCase() !== target.toLowerCase() ||
      resolve(await realpath(local)).toLowerCase() !== resolve(local).toLowerCase())
    throw new Error("Az archívum vagy a munkatár átirányított útvonalon van.");
  // Recheck the relationship after resolving existing roots and junctions.
  separate(resolve(await realpath(target)), resolve(await realpath(local)));
  if (!relative(repository, target).startsWith("..") && !isAbsolute(relative(repository, target)))
    throw new Error("Az archívum nem lehet a repóban.");
  return { local: fileWorkspace(local, repo), archive: fileWorkspace(target, repo) };
}

function decodeBase64(value: string, limit: number) {
  if (!BASE64.test(value) || value.length > Math.ceil(limit / 3) * 4 + 4) throw new Error("Sérült archívum.");
  const bytes = Buffer.from(value, "base64");
  if (bytes.length > limit || bytes.toString("base64") !== value) throw new Error("Sérült archívum.");
  return bytes;
}

function parseArchive(bytes: Buffer): Archive {
  if (bytes.length > MAX_ARCHIVE_BYTES) throw new Error("Túlméretezett archívum.");
  const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Sérült archívum.");
  const row = value as Record<string, unknown>;
  if (Object.keys(row).sort().join("|") !== "archivedAt|format|localBase64|manifestSha256|receiptBase64|sourceBase64|transferPackageBase64" ||
      row.format !== "kcl.cloud-archive.v1" || typeof row.archivedAt !== "string" || !Number.isFinite(Date.parse(row.archivedAt)) ||
      typeof row.receiptBase64 !== "string" || typeof row.localBase64 !== "string" || typeof row.sourceBase64 !== "string" ||
      !(row.transferPackageBase64 === null || typeof row.transferPackageBase64 === "string") ||
      typeof row.manifestSha256 !== "string" || !/^[a-f0-9]{64}$/.test(row.manifestSha256)) throw new Error("Sérült archívum.");
  const { manifestSha256, ...body } = row;
  if (cleanupHash(JSON.stringify(body)) !== manifestSha256) throw new Error("Az archívum manifestje sérült.");
  return row as Archive;
}

function verifyArchive(bytes: Buffer, id: string, receiptBytes: Buffer, localBytes: Buffer, receipt: Receipt): CleanupProof {
  const record = parseArchive(bytes);
  const archivedReceipt = decodeBase64(record.receiptBase64, 4096);
  const archivedLocal = decodeBase64(record.localBase64, MAX_SAVED_BYTES);
  const archivedSource = decodeBase64(record.sourceBase64, MAX_SAVED_BYTES);
  if (!archivedReceipt.equals(receiptBytes) || !archivedLocal.equals(localBytes) ||
      cleanupHash(archivedSource) !== receipt.sourceRawSha256) throw new Error("Az archívum és a jelenlegi helyi tartalom eltér.");
  if (record.transferPackageBase64 !== null) {
    const raw = decodeBase64(record.transferPackageBase64, MAX_TRANSFER_BYTES).toString("utf8");
    const parsed = parseTransferPackage(raw);
    const entry = parsed.items.find(item => item.item.draftId === id);
    if (!entry || !entry.bytes.equals(archivedSource) || parsed.pack.manifestSha256 !== receipt.packageSha256 ||
        parsed.pack.exportId !== receipt.exportId) throw new Error("Az archivált átadási csomag eltér.");
  } else if (!archivedSource.equals(archivedLocal)) throw new Error("Eltérő nyers bájtokhoz hiányzik az eredeti átadási csomag.");
  return makeCleanupProof({ draftId: id, sourcePath: receipt.sourcePath, sourceRawSha256: receipt.sourceRawSha256,
    scriptSha256: receipt.scriptSha256, localDraftId: receipt.localDraftId,
    localReadbackSha256: receipt.localReadbackSha256, receiptSha256: cleanupHash(receiptBytes),
    archiveSha256: cleanupHash(bytes), archivedAt: record.archivedAt });
}

async function verifiedInputs(local: ReturnType<typeof fileWorkspace>, id: string) {
  if (!ID.test(id)) throw new Error("Érvénytelen tervezetazonosító.");
  const receiptStored = await local.read(transferReceiptKey(id), 4096);
  if (!receiptStored) throw new Error("Hiányzó T02 átvételi igazolás.");
  const receipt = parseTransferReceipt(receiptStored.bytes, id);
  const localStored = await local.read(`yasuragi/practice-v2-drafts/${receipt.localDraftId}`, MAX_SAVED_BYTES);
  if (!localStored) throw new Error("A helyi natív tervezet hiányzik.");
  const draft = parseSavedPracticeV2Draft(new TextDecoder("utf-8", { fatal: true }).decode(localStored.bytes), receipt.localDraftId);
  if (localStored.sha !== receipt.localReadbackSha256 || draft.sha256 !== receipt.scriptSha256)
    throw new Error("A helyi natív tervezet megváltozott.");
  return { receipt, receiptBytes: receiptStored.bytes, localBytes: localStored.bytes };
}

export async function archiveCloudTransfer(id: string, rawPackage: string | null, repo = process.cwd()) {
  const { local, archive } = await roots(repo);
  return local.withYasuragiLock(async () => {
    const input = await verifiedInputs(local, id);
    const existing = await archive.read(archiveKey(id), MAX_ARCHIVE_BYTES);
    if (existing) return verifyArchive(existing.bytes, id, input.receiptBytes, input.localBytes, input.receipt);
    let source: Buffer = input.localBytes;
    let packageBase64: string | null = null;
    if (input.receipt.sourceRawSha256 !== cleanupHash(input.localBytes)) {
      if (!rawPackage || Buffer.byteLength(rawPackage, "utf8") > MAX_TRANSFER_BYTES)
        throw new Error("Az eredeti T02 csomagot újra be kell olvasni az archiváláshoz.");
      const parsed = parseTransferPackage(rawPackage);
      const entry = parsed.items.find(item => item.item.draftId === id);
      if (!entry || parsed.pack.exportId !== input.receipt.exportId || parsed.pack.manifestSha256 !== input.receipt.packageSha256 ||
          entry.item.sourceSha256 !== input.receipt.sourceRawSha256 || entry.item.scriptSha256 !== input.receipt.scriptSha256)
        throw new Error("A beolvasott T02 csomag nem az átvett forrás.");
      source = entry.bytes;
      packageBase64 = Buffer.from(rawPackage, "utf8").toString("base64");
    }
    const body = { format: "kcl.cloud-archive.v1" as const, archivedAt: new Date().toISOString(),
      receiptBase64: input.receiptBytes.toString("base64"), localBase64: input.localBytes.toString("base64"),
      sourceBase64: source.toString("base64"), transferPackageBase64: packageBase64 };
    const serialized = Buffer.from(`${JSON.stringify({ ...body, manifestSha256: cleanupHash(JSON.stringify(body)) })}\n`, "utf8");
    if (serialized.length > MAX_ARCHIVE_BYTES) throw new Error("Az archívum meghaladja a méretkorlátot.");
    try { await archive.create(archiveKey(id), serialized); }
    catch { /* Reconcile a create whose outcome was interrupted. */ }
    const readback = await archive.read(archiveKey(id), MAX_ARCHIVE_BYTES);
    if (!readback) throw new Error("Az archiválás eredménye bizonytalan; ellenőrizd az archívumot.");
    return verifyArchive(readback.bytes, id, input.receiptBytes, input.localBytes, input.receipt);
  });
}

export async function readArchivedCleanupProof(id: string, repo = process.cwd()) {
  const { local, archive } = await roots(repo);
  return local.withYasuragiLock(async () => {
    const input = await verifiedInputs(local, id);
    const stored = await archive.read(archiveKey(id), MAX_ARCHIVE_BYTES);
    if (!stored) throw new Error("Az archív példány hiányzik.");
    return verifyArchive(stored.bytes, id, input.receiptBytes, input.localBytes, input.receipt);
  });
}

export async function listLocalCloudTransfers(cursor: string | null, repo = process.cwd()) {
  const { local, archive } = await roots(repo);
  return local.withYasuragiLock(async () => {
    const ids = (await local.list("kcl02/yasuragi/transfers/v1")).filter(id => ID.test(id)).sort();
    if (ids.length > 2000 || cursor !== null && !ID.test(cursor)) throw new Error("Érvénytelen átvételi lista.");
    const selected = ids.filter(id => !cursor || id > cursor).slice(0, 20);
    const rows = [];
    for (const id of selected) {
      try {
        const input = await verifiedInputs(local, id);
        const archived = await archive.read(archiveKey(id), MAX_ARCHIVE_BYTES);
        if (archived) verifyArchive(archived.bytes, id, input.receiptBytes, input.localBytes, input.receipt);
        rows.push({ draftId: id, localDraftId: input.receipt.localDraftId, state: archived ? "archived" : "pending" });
      } catch { rows.push({ draftId: id, localDraftId: null, state: "blocked" }); }
    }
    const nextCursor = ids.some(id => selected.length && id > selected[selected.length - 1]) ? selected[selected.length - 1] : null;
    return { rows, nextCursor };
  });
}
