import "server-only";
import { createHash } from "node:crypto";
import { fileWorkspace } from "./kclWorkspace.ts";

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const SHA = /^[a-f0-9]{64}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const KEY = "yasuragi/asana-image-exports";
export class KclAsanaImageExportError extends Error {}
type Slot = "mannequin_angled" | "mannequin_front";
type Pose = { id: string; mannequin_angled?: { asset_ref?: string | null }; mannequin_front?: { asset_ref?: string | null } };
type Snapshot = { poses: Pose[]; revision: string };
type Row = { poseId: string; slot: Slot; checksum: string; ref: string };
type Export = { format: "kcl.asana-image-export.v1"; exportId: string; targetPoseId: string | null;
  revision: string; snapshotSha: string; rows: Row[] };
const hash = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const exact = (value: Record<string, unknown>, fields: string) => Object.keys(value).sort().join("|") === fields;
const snapshotHash = (snapshot: Snapshot) => hash(JSON.stringify(snapshot));
const pathFor = (id: string) => { if (!UUID.test(id)) throw new KclAsanaImageExportError("Invalid image export ID"); return `${KEY}/${id}.json`; };

/** Record the exact server-visible source that produced a browser Startup ZIP. */
export async function registerKclAsanaImageExport(root: string, value: unknown, readSnapshot: () => Promise<Snapshot>, readImage: (ref: string) => Promise<Buffer | null>) {
  if (!isObject(value) || !exact(value, "exportId|revision|rows|targetPoseId") || typeof value.exportId !== "string" ||
      !UUID.test(value.exportId) || typeof value.revision !== "string" || value.revision.length > 512 ||
      !(value.targetPoseId === null || typeof value.targetPoseId === "string" && ID.test(value.targetPoseId)) ||
      !Array.isArray(value.rows) || !value.rows.length || value.rows.length > 1000) throw new KclAsanaImageExportError("Invalid image export registration");
  const input = value as { exportId: string; revision: string; targetPoseId: string | null; rows: unknown[] };
  const store = fileWorkspace(root);
  return store.withYasuragiLock(async () => {
    const snapshot = await readSnapshot();
    if (snapshot.revision !== input.revision) throw new KclAsanaImageExportError("Image export revision changed");
    const baseSha = snapshotHash(snapshot);
    const poses = new Map(snapshot.poses.map(pose => [pose.id, pose]));
    if (poses.size !== snapshot.poses.length || input.targetPoseId && !poses.has(input.targetPoseId)) throw new KclAsanaImageExportError("Image export target changed");
    const rows: Row[] = [];
    const seen = new Set<string>();
    for (const raw of input.rows) {
      if (!isObject(raw) || !exact(raw, "checksum|poseId|slot") || typeof raw.poseId !== "string" ||
          typeof raw.checksum !== "string" || !SHA.test(raw.checksum) ||
          !(raw.slot === "mannequin_angled" || raw.slot === "mannequin_front")) throw new KclAsanaImageExportError("Invalid image export row");
      const pose = poses.get(raw.poseId);
      if (!pose || input.targetPoseId && raw.poseId !== input.targetPoseId) throw new KclAsanaImageExportError("Image export target mismatch");
      const slot = raw.slot as Slot;
      const ref = pose[slot]?.asset_ref;
      const rowKey = `${raw.poseId}:${slot}`;
      if (!ref || seen.has(rowKey)) throw new KclAsanaImageExportError("Image export slot mismatch");
      seen.add(rowKey);
      const bytes = await readImage(ref);
      if (!bytes || hash(bytes) !== raw.checksum) throw new KclAsanaImageExportError("Image export checksum mismatch");
      rows.push({ poseId: raw.poseId, slot, checksum: raw.checksum, ref });
    }
    if (snapshotHash(await readSnapshot()) !== baseSha) throw new KclAsanaImageExportError("Image export snapshot changed");
    const record: Export = { format: "kcl.asana-image-export.v1", exportId: input.exportId, targetPoseId: input.targetPoseId,
      revision: snapshot.revision, snapshotSha: baseSha, rows: rows.sort((a, b) => `${a.poseId}:${a.slot}`.localeCompare(`${b.poseId}:${b.slot}`)) };
    await store.create(pathFor(record.exportId), Buffer.from(JSON.stringify(record)));
    return { exportId: record.exportId, snapshotSha: baseSha };
  });
}

/** Called before both preview and apply. A Result cannot choose an unexported pose, slot or image. */
export async function verifyKclAsanaImageResult(root: string, value: unknown, readSnapshot: () => Promise<Snapshot>) {
  if (!isObject(value) || typeof value.sourceExportId !== "string" || !Array.isArray(value.operations) || !value.operations.length)
    throw new KclAsanaImageExportError("Invalid image Result export identity");
  const input = value as { sourceExportId: string; sourceCatalogueRevision: unknown; operations: unknown[] };
  const store = fileWorkspace(root);
  return store.withYasuragiLock(async () => {
    const stored = await store.read(pathFor(input.sourceExportId), 200_000);
    if (!stored) throw new KclAsanaImageExportError("Image export not registered");
    const record = JSON.parse(stored.bytes.toString("utf8")) as Export;
    if (record.format !== "kcl.asana-image-export.v1" || record.exportId !== input.sourceExportId || !Array.isArray(record.rows))
      throw new KclAsanaImageExportError("Invalid image export record");
    const snapshot = await readSnapshot();
    if (record.revision !== input.sourceCatalogueRevision || snapshot.revision !== record.revision) throw new KclAsanaImageExportError("Image export revision changed");
    if (snapshotHash(snapshot) !== record.snapshotSha) throw new KclAsanaImageExportError("Image export snapshot changed");
    const rows = new Map(record.rows.map(row => [`${row.poseId}:${row.slot}`, row]));
    for (const raw of input.operations) {
      if (!isObject(raw) || typeof raw.poseId !== "string" || !ID.test(raw.poseId) ||
          !(raw.slot === "mannequin_angled" || raw.slot === "mannequin_front") || typeof raw.checksum !== "string")
        throw new KclAsanaImageExportError("Invalid image Result slot");
      if (record.targetPoseId && raw.poseId !== record.targetPoseId) throw new KclAsanaImageExportError("Image Result target mismatch");
      const row = rows.get(`${raw.poseId}:${raw.slot}`);
      if (!row) throw new KclAsanaImageExportError("Image Result slot was not exported");
      if (row.checksum !== raw.checksum) throw new KclAsanaImageExportError("Image Result checksum mismatch");
    }
  });
}
