import "server-only";
import { inspectPracticeV2 } from "@/features/yasuragi/lib/practice-v2-validator";
import { parseV2AuthoringSource } from "@/features/yasuragi/lib/practice-v2-authoring-bridge";
import { transferDependencies } from "@/features/yasuragi/lib/kcl02-transfer-core";
import { assertHybridRevisionReady, type PublishedHybridVerifier } from "./kclHybridReady";
import { createHybridRevision, hybridIdentityKey, hybridSha, type HybridDependency, type HybridIdentity } from "./kclHybridRevision";
import type { HybridWorkspace } from "./kclHybridWorkspace";
import type { KclPublishedYasuragiSnapshot } from "./kclHybridPublishedYasuragi";

const MAX_RESULT_BYTES = 600_000;
const utf8 = new TextDecoder("utf-8", { fatal: true });
const identity = (contentType: HybridIdentity["contentType"], contentId: string): HybridIdentity =>
  ({ module: "yasuragi", contentType, contentId });

/** First isolated slice: direct native practice Result with published dependencies. */
export async function importHybridYasuragiPracticeResult(raw: Uint8Array, published: KclPublishedYasuragiSnapshot,
  workspace: HybridWorkspace, createdAt: string) {
  if (raw.length < 1 || raw.length > MAX_RESULT_BYTES) throw new Error("Hybrid Result byte limit");
  const parsed = parseV2AuthoringSource(JSON.parse(utf8.decode(raw)));
  if (parsed.kind !== "direct" || parsed.errors.length) throw new Error("Hybrid practice requires direct native v2 Result");
  const poses: Record<string, { imageUrl?: string }> = Object.create(null);
  const equipmentKeys: string[] = [];
  const byIdentity = new Map(published.records.map(row => [hybridIdentityKey(row.identity), row]));
  for (const row of published.records) {
    if (row.identity.contentType === "asana") {
      const pose = JSON.parse(utf8.decode(row.payload)) as { mannequin_angled?: { asset_ref?: string | null } };
      poses[row.identity.contentId] = { imageUrl: pose.mannequin_angled?.asset_ref ?? undefined };
    }
    if (row.identity.contentType === "equipment") equipmentKeys.push(row.identity.contentId);
  }
  const native = inspectPracticeV2(parsed.practice, { poses, equipmentKeys });
  if (!native.report.ok || !native.script) throw new Error("Hybrid native practice invalid");
  const requested = transferDependencies(native.script);
  const dependencies: HybridDependency[] = [];
  for (const poseId of [...new Set([...requested.requiredPoseIds, ...requested.optionalPoseIds])]) {
    const target = identity("asana", poseId), found = byIdentity.get(hybridIdentityKey(target));
    if (!found) throw new Error("Hybrid published pose missing");
    dependencies.push({ target, source: "published", revisionId: null, releaseId: found.releaseId });
  }
  for (const key of requested.equipmentKeys) {
    const target = identity("equipment", key), found = byIdentity.get(hybridIdentityKey(target));
    if (!found) throw new Error("Hybrid published equipment missing");
    dependencies.push({ target, source: "published", revisionId: null, releaseId: found.releaseId });
  }
  if (native.script.catalogue.coverAssetId) {
    const target = identity("cover", native.script.catalogue.coverAssetId), found = byIdentity.get(hybridIdentityKey(target));
    if (!found) throw new Error("Hybrid published cover missing");
    dependencies.push({ target, source: "published", revisionId: null, releaseId: found.releaseId });
  }
  dependencies.sort((a, b) => hybridIdentityKey(a.target).localeCompare(hybridIdentityKey(b.target), "en"));
  const target = identity("practice-v2", native.script.practiceId);
  const head = await workspace.readHead(target);
  const released = byIdentity.get(hybridIdentityKey(target));
  const revision = createHybridRevision({ schema: "kcl.hybrid-revision.v1", ...target,
    parentRevisionIds: head ? [head.revisionId] : [], baseReleaseId: released?.releaseId ?? null,
    operation: "upsert", payloadSchema: "yasuragi.practice.v2", payloadSha256: hybridSha(raw),
    payloadByteLength: raw.length, dependencies, assets: [], createdAt }, raw);
  await workspace.createPayload(revision, raw);
  await workspace.createRevision(revision);
  const updated = await workspace.updateHead(target, head, revision.revisionId);
  if (updated.revisionId !== revision.revisionId ||
    (await workspace.readPayload(revision))?.length !== raw.length) throw new Error("Hybrid practice readback uncertain");
  return { revisionId: revision.revisionId, head: updated, publishedSnapshotSha256: published.snapshotSha256 };
}

/** Returns the exact validated private authoring bytes for a future player route. */
export async function readHybridYasuragiPracticeSnapshot(contentId: string, workspace: HybridWorkspace,
  verifyPublished: PublishedHybridVerifier) {
  const target = identity("practice-v2", contentId), head = await workspace.readHead(target);
  if (!head) return null;
  const revision = await workspace.readRevision(target, head.revisionId);
  if (!revision || revision.operation !== "upsert") throw new Error("Hybrid practice head invalid");
  await assertHybridRevisionReady(workspace, revision, verifyPublished);
  const payload = await workspace.readPayload(revision);
  if (!payload || payload.length !== revision.payloadByteLength || hybridSha(payload) !== revision.payloadSha256)
    throw new Error("Hybrid practice payload changed");
  const native = inspectPracticeV2(JSON.parse(utf8.decode(payload)));
  if (!native.report.ok || !native.script || native.script.practiceId !== contentId)
    throw new Error("Hybrid practice native readback invalid");
  return { revisionId: revision.revisionId, payloadSha256: revision.payloadSha256, payload,
    dependencies: revision.dependencies, script: native.script };
}
