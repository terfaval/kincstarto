import "server-only";
import { randomUUID } from "node:crypto";
import { BlobNotFoundError, BlobPreconditionFailedError, del, get, head } from "@vercel/blob";
import { cloudPilotToken, readCloudPilotInventory } from "./kcl02-cloud-inventory";
import { MAX_SAVED_BYTES, parseSavedPracticeV2Draft } from "./practice-v2-draft-store";
import { cleanupHash, type CleanupProof } from "./kcl02-cleanup-core";

type Inventory = Awaited<ReturnType<typeof readCloudPilotInventory>>;
export type CleanupRow = { draftId: string; sourcePath: string; state: "ready" | "missing" | "changed" | "blocked";
  bytes: number; etag: string | null; detail: string };

async function freshObject(proof: CleanupProof, inventory: Inventory, token: string) {
  const listed = inventory.entries.find(row => row.pathname === proof.sourcePath);
  if (!listed) return null;
  let before;
  try { before = await head(proof.sourcePath, { token }); }
  catch (cause) { if (cause instanceof BlobNotFoundError) return null; throw cause; }
  if (before.pathname !== proof.sourcePath || before.etag !== listed.etag || !before.etag || before.size !== listed.size)
    throw new Error("A felhőobjektum a leltár óta megváltozott.");
  const response = await get(proof.sourcePath, { access: "private", token, useCache: false });
  if (!response) return null;
  if (response.statusCode !== 200 || !response.stream || response.blob.pathname !== proof.sourcePath ||
      !response.blob.etag || response.blob.etag !== before.etag) throw new Error("A felhőobjektum revíziója nem igazolható.");
  const reader = response.stream.getReader(), chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_SAVED_BYTES) throw new Error("Túlméretezett felhőobjektum.");
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
  const bytes = Buffer.concat(chunks);
  const after = await head(proof.sourcePath, { token });
  if (after.pathname !== proof.sourcePath || after.etag !== before.etag || after.size !== bytes.length ||
      bytes.length !== listed.size || response.blob.size !== bytes.length)
    throw new Error("A felhőobjektum olvasás közben megváltozott.");
  return { bytes, etag: before.etag };
}

async function assess(proofs: CleanupProof[], inventory: Inventory, token: string) {
  const rows: CleanupRow[] = [];
  for (const proof of proofs) {
    const base = { draftId: proof.draftId, sourcePath: proof.sourcePath };
    try {
      const current = await freshObject(proof, inventory, token);
      if (!current) { rows.push({ ...base, state: "missing", bytes: 0, etag: null, detail: "A felhőobjektum már nincs jelen." }); continue; }
      const sourceSha = cleanupHash(current.bytes);
      const draft = parseSavedPracticeV2Draft(new TextDecoder("utf-8", { fatal: true }).decode(current.bytes), proof.draftId);
      if (sourceSha !== proof.sourceRawSha256 || draft.sha256 !== proof.scriptSha256) {
        rows.push({ ...base, state: "changed", bytes: current.bytes.length, etag: current.etag,
          detail: "A felhőobjektum eltér a helyi bizonylat forrásától." }); continue;
      }
      // The pilot stores immutable standalone v2 drafts; no draft-to-draft references are modeled.
      rows.push({ ...base, state: "ready", bytes: current.bytes.length, etag: current.etag,
        detail: "Az eredeti bájtok és a törlési feltétel ellenőrizve." });
    } catch {
      rows.push({ ...base, state: "blocked", bytes: 0, etag: null, detail: "A forrás vagy a revízió nem ellenőrizhető; megtartva." });
    }
  }
  const previewSha = cleanupHash(JSON.stringify({ proofs, inventoryRevision: inventory.revision, rows }));
  return { rows, previewSha, readyCount: rows.filter(row => row.state === "ready").length,
    reclaimableBytes: rows.reduce((sum, row) => sum + (row.state === "ready" ? row.bytes : 0), 0) };
}

export async function previewCloudCleanup(proofs: CleanupProof[]) {
  const token = cloudPilotToken();
  const inventory = await readCloudPilotInventory();
  return assess(proofs, inventory, token);
}

/** No server-side delete journal: the owner downloads this bounded result immediately. */
export async function commitCloudCleanup(proofs: CleanupProof[], expectedPreviewSha: string) {
  if (!/^[a-f0-9]{64}$/.test(expectedPreviewSha)) throw new Error("Érvénytelen előnézetlenyomat.");
  const token = cloudPilotToken();
  const inventory = await readCloudPilotInventory();
  const current = await assess(proofs, inventory, token);
  if (current.previewSha !== expectedPreviewSha) throw new Error("A törlési előnézet vagy a felhőleltár megváltozott.");
  const results: { draftId: string; sourcePath: string; status: string; detail: string; bytes: number }[] = [];
  for (const row of current.rows) {
    if (row.state === "missing") { results.push({ ...row, status: "already_missing" }); continue; }
    if (row.state !== "ready" || !row.etag) { results.push({ ...row, status: row.state === "changed" ? "changed_retained" : "blocked" }); continue; }
    try {
      await del(row.sourcePath, { token, ifMatch: row.etag });
      const after = await get(row.sourcePath, { access: "private", token, useCache: false });
      results.push({ ...row, status: after === null ? "deleted_verified" : "uncertain",
        detail: after === null ? "A pontos felhőobjektum törlése visszaigazolva." : "Törlés után még olvasható; új ellenőrzés szükséges." });
    } catch (cause) {
      if (cause instanceof BlobPreconditionFailedError) {
        try {
          const after = await get(row.sourcePath, { access: "private", token, useCache: false });
          results.push({ ...row, status: after === null ? "already_missing" : "changed_retained",
            detail: after === null ? "A feltételes törlés ütközött, az objektum már nincs jelen." : "Az ETag megváltozott; a feltételes törlés nem történt meg." });
        } catch { results.push({ ...row, status: "uncertain", detail: "Az ETag-ütközés utáni visszaolvasás sikertelen." }); }
      } else {
        try {
          const after = await get(row.sourcePath, { access: "private", token, useCache: false });
          results.push({ ...row, status: after === null ? "already_missing" : "uncertain",
            detail: after === null ? "Az objektum már nincs jelen; a törlés kimenetele nem tulajdonítható biztosan ennek a kérésnek." : "A törlés kimenetele bizonytalan; új leltár és előnézet szükséges." });
        } catch { results.push({ ...row, status: "uncertain", detail: "A törlés utáni visszaolvasás sikertelen." }); }
      }
    }
  }
  const receiptBody = { format: "kcl.cloud-cleanup-result.v1" as const, operationId: randomUUID(),
    completedAt: new Date().toISOString(), previewSha: expectedPreviewSha,
    proofSha256: proofs.map(proof => proof.manifestSha256), results };
  return { ...receiptBody, manifestSha256: cleanupHash(JSON.stringify(receiptBody)) };
}
