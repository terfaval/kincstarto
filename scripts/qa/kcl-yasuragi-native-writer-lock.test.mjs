import test from 'node:test';
import assert from 'node:assert/strict';
import { AsyncResource } from 'node:async_hooks';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';
import { savePracticeV2Draft, listPracticeV2Drafts } from '../../src/features/yasuragi/lib/practice-v2-draft-store.ts';
import { readEquipmentCatalogue, saveEquipmentCatalogue } from '../../src/lib/kclEquipmentStore.ts';
import { saveKclPoseImageAsset } from '../../src/lib/kclYasuragiImages.ts';
import { initializeKclPoseCatalogue } from '../../src/lib/kclYasuragiCatalogue.ts';
import { getYogiKnowledgeStore } from '../../src/lib/yogiKnowledgeStore.ts';
import { savePrivateYasuragiCover } from '../../src/features/yasuragi/lib/practice-cover-store.ts';

const text = { full: 'Lassú, biztonságos mozdulat.', mini: 'Lassú mozdulat.' };
const draft = { format: 'yasuragi.practice.v2', status: 'draft', version: '2.0-proposal',
  practiceId: 'native_writer_fixture', title: 'Teszt gyakorlás', locale: 'hu-HU',
  catalogue: { summaryShort: 'Elkülönített technikai próba.', intensity: 'gentle', primaryTimeOfDay: 'evening' },
  entry: { type: 'direct', nextNodeId: 'begin' }, endNodeId: 'END',
  nodes: [{ id: 'begin', type: 'hold', name: 'Megérkezés', poseId: 'p_begin',
    timing: { mode: 'fixed', durationSec: 60 }, guidance: { t: text, cues: [] }, nextNodeId: 'END' }] };

test('native draft, equipment and image writers obey the shared Yasuragi snapshot lock', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl-native-writers-'));
  const previous = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR,
    privateToken: process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN, fetch: globalThis.fetch };
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    delete process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN;
    globalThis.fetch = async () => { throw new Error('Unexpected network request'); };
    const bytes = await sharp({ create: { width: 128, height: 128, channels: 4, background: '#ffffff' } }).png().toBuffer();
    const coverBytes = await sharp({ create: { width: 400, height: 240, channels: 4, background: '#ffffff' } }).png().toBuffer();
    const sourcePoses = JSON.parse(await readFile(join(process.cwd(), 'data/yogi/poses.json'), 'utf8'));
    const originalPose = { ...sourcePoses[0], validated: false };
    await initializeKclPoseCatalogue([originalPose], 'fixture');
    const poseStore = getYogiKnowledgeStore();
    const poseSnapshot = await poseStore.readPoseSnapshot();
    const changedPose = { ...poseSnapshot.poses[0], summary: `${poseSnapshot.poses[0].summary} Local.` };
    const equipment = await readEquipmentCatalogue(root);
    const independent = new AsyncResource('independent-request');
    await fileWorkspace(root).withYasuragiLock(async () => {
      for (const write of [() => savePracticeV2Draft(draft),
        () => saveEquipmentCatalogue(root, equipment, equipment.catalogue),
        () => saveKclPoseImageAsset(bytes, 'png'),
        () => savePrivateYasuragiCover(coverBytes),
        () => poseStore.savePoses([changedPose], poseSnapshot.revision)]) {
        await assert.rejects(() => independent.runInAsyncScope(write), /conflict|recovery/i);
      }
    });
    assert.equal((await listPracticeV2Drafts()).items.length, 0);
    assert.equal((await readEquipmentCatalogue(root)).persisted, false);
    const saved = await savePracticeV2Draft(draft);
    const image = await saveKclPoseImageAsset(bytes, 'png');
    const cover = await savePrivateYasuragiCover(coverBytes);
    const revision = await poseStore.savePoses([changedPose], poseSnapshot.revision);
    const catalogue = await saveEquipmentCatalogue(root, equipment, equipment.catalogue);
    assert.equal((await listPracticeV2Drafts()).items[0].draftId, saved.draftId);
    assert.equal(catalogue.persisted, true);
    assert.match(cover.assetId, /^yc_[a-f0-9]{64}_png$/);
    assert.equal((await poseStore.readPoseSnapshot()).revision, revision);
    assert.match(image.url, /^\/api\/admin\/kcl\/yasuragi\/image\/[a-f0-9]{64}\.png$/);
  } finally {
    for (const [key, value] of Object.entries({ KCL_LOCAL_MODE: previous.mode, KCL_WORKSPACE_DIR: previous.root,
      YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN: previous.privateToken })) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    globalThis.fetch = previous.fetch;
    await rm(root, { recursive: true, force: true });
  }
});
