import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PoseSchema } from '../../src/lib/yogiKnowledgeSchema.ts';
import { equipmentRecord, seedEquipmentCatalogue } from '../../src/lib/kclEquipmentCore.ts';
import { inspectPracticeV2 } from '../../src/features/yasuragi/lib/practice-v2-validator.ts';
import { createHybridRevision, hybridIdentityKey } from '../../src/lib/kclHybridRevision.ts';
import { memoryHybridWorkspace } from '../../src/lib/kclHybridMemoryWorkspace.ts';
import { buildHybridOverlay, planHybridClosure } from '../../src/lib/kclHybridOverlay.ts';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const record = (identity, payload, dependencies = [], assets = [], sec = 0) => {
  const bytes = Buffer.from(JSON.stringify(payload), 'utf8');
  return { bytes, revision: createHybridRevision({ schema: 'kcl.hybrid-revision.v1', ...identity, parentRevisionIds: [],
    baseReleaseId: null, operation: 'upsert', payloadSchema: identity.contentType === 'practice-v2' ? 'yasuragi.practice.v2' :
      identity.contentType === 'asana' ? 'yogi.pose' : 'yasuragi.equipment.record',
    payloadSha256: sha(bytes), payloadByteLength: bytes.length, dependencies, assets,
    createdAt: `2026-12-17T00:00:0${sec}.000Z` }, bytes) };
};
const reference = item => ({ target: { module: item.revision.module, contentType: item.revision.contentType, contentId: item.revision.contentId },
  source: 'revision', revisionId: item.revision.revisionId, releaseId: null });

test('native Yasuragi practice, published pose identity, accented equipment key, image and cover close transitively', async () => {
  const poses = JSON.parse(await readFile('data/content/yasuragi/poses.json', 'utf8')).poses;
  const pose = PoseSchema.parse(poses.find(row => row.id === 'pose_downward_facing_dog'));
  const equipment = equipmentRecord(seedEquipmentCatalogue(), 'jóga tégla');
  const imagePath = `public${pose.mannequin_angled.asset_ref}`;
  const image = await readFile(imagePath);
  const imageMeta = { assetId: 'mannequin_angled', sha256: sha(image), byteLength: image.length };
  const asana = record({ module: 'yasuragi', contentType: 'asana', contentId: pose.id }, pose, [], [imageMeta], 1);
  const prop = record({ module: 'yasuragi', contentType: 'equipment', contentId: equipment.key }, equipment, [], [], 2);
  const script = { format: 'yasuragi.practice.v2', status: 'draft', version: '1.0', practiceId: 'hyb_native_fixture',
    title: 'Ászana és eszköz – őű', locale: 'hu-HU', catalogue: { summaryShort: 'Natív ellenőrzés.', intensity: 'gentle',
      primaryTimeOfDay: 'evening', equipmentKeys: [equipment.key], coverAssetId: 'cover_fixture' },
    entry: { type: 'direct', nextNodeId: 'begin' }, endNodeId: 'END',
    nodes: [{ id: 'begin', type: 'hold', name: 'Megérkezés', poseId: pose.id,
      timing: { mode: 'fixed', durationSec: 60 }, guidance: { t: { full: 'Lassan.', mini: 'Lassan.' }, cues: [] }, nextNodeId: 'END' }] };
  const validation = inspectPracticeV2(script, { poses: { [pose.id]: { imageUrl: pose.mannequin_angled.asset_ref } },
    equipmentKeys: [equipment.key], authoringEquipmentKeys: [equipment.key] });
  assert.equal(validation.report.ok, true, JSON.stringify(validation.report.errors));
  const deps = [reference(asana), reference(prop)].sort((a, b) => hybridIdentityKey(a.target) < hybridIdentityKey(b.target) ? -1 : 1);
  const practice = record({ module: 'yasuragi', contentType: 'practice-v2', contentId: script.practiceId }, script, deps,
    [{ assetId: script.catalogue.coverAssetId, sha256: sha(image), byteLength: image.length }], 3);
  const source = memoryHybridWorkspace(), target = memoryHybridWorkspace();
  for (const item of [asana, prop, practice]) {
    await source.createPayload(item.revision, item.bytes);
    await source.createRevision(item.revision);
  }
  await source.createAsset(sha(image), image);
  const validateNative = (revision, bytes) => {
    const data = JSON.parse(Buffer.from(bytes).toString('utf8'));
    if (revision.contentType === 'asana') assert.equal(PoseSchema.parse(data).id, revision.contentId);
    if (revision.contentType === 'equipment') assert.equal(equipmentRecord(seedEquipmentCatalogue(), data.key).key, revision.contentId);
    if (revision.contentType === 'practice-v2') assert.equal(inspectPracticeV2(data, {
      poses: { [pose.id]: { imageUrl: pose.mannequin_angled.asset_ref } }, equipmentKeys: [equipment.key] }).report.ok, true);
  };
  const closure = await planHybridClosure([practice.revision], source, target, [], validateNative);
  assert.deepEqual(closure.map(row => row.revision.contentType), ['asana', 'equipment', 'practice-v2']);
  assert.equal(closure.flatMap(row => row.assets).length, 2);
  await target.createAsset(sha(image), image);
  const deduped = await planHybridClosure([practice.revision], source, target, [], validateNative);
  assert.equal(deduped.flatMap(row => row.assets).length, 0);
  const published = [{ identity: { module: 'yasuragi', contentType: 'asana', contentId: pose.id }, releaseId: 'release_1',
    payloadSha256: asana.revision.payloadSha256, payloadByteLength: asana.bytes.length, assets: [imageMeta] }];
  const overlay = buildHybridOverlay(published, [practice.revision]);
  assert.equal(overlay.find(row => row.identity.contentId === pose.id).source, 'published');
  assert.equal(overlay.find(row => row.identity.contentId === script.practiceId).source, 'authoring');
});
