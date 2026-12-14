import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';
import { kclOwnerAdoptionReceiptKey } from '../../src/lib/kclOwnerAdoption.ts';
import { initializeKclPoseCatalogue, readKclPoseCatalogue, saveKclPoseCatalogue } from '../../src/lib/kclYasuragiCatalogue.ts';
import { initializeKclV1Migration } from '../../src/lib/kclYasuragiV1.ts';
import { saveKclPoseImageAsset } from '../../src/lib/kclYasuragiImages.ts';
import { savePracticeV2Draft } from '../../src/features/yasuragi/lib/practice-v2-draft-store.ts';
import { selectAcceptedV2 } from '../../src/lib/kclYasuragiAccepted.ts';
import { readKclV2Inventory } from '../../src/lib/kclYasuragiInventory.ts';
import { acceptKclV2Practice, readKclV2Acceptance } from '../../src/lib/kclYasuragiAcceptance.ts';
import { projectKclYasuragi } from '../../src/lib/kclYasuragiProjection.ts';
import { readEquipmentCatalogue, saveEquipmentCatalogue } from '../../src/lib/kclEquipmentStore.ts';
import { listRepoKclV2Practices, readRepoKclV2Practice } from '../../src/lib/kclYasuragiRepo.ts';

const sha = value => createHash('sha256').update(value).digest('hex');

test('adopted local pose image replacement and first owner-accepted v2 practice can be projected', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl-adopted-yasuragi-'));
  const repo = await mkdtemp(join(tmpdir(), 'kcl-adopted-yasuragi-repo-'));
  const names = ['KCL_LOCAL_MODE', 'KCL_WORKSPACE_DIR', 'KCL_OWNER_ADOPTION_PUBLIC_KEY', 'KCL_OWNER_ADOPTION_REPORT_SHA', 'KCL_OWNER_ADOPTION_BACKUP_SHA'];
  const old = Object.fromEntries(names.map(name => [name, process.env[name]]));
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    const bytes = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#ffffff' } }).png().toBuffer();
    const firstImage = await saveKclPoseImageAsset(bytes, 'png');
    const sample = JSON.parse(await readFile(join(process.cwd(), 'data/yogi/poses.json'), 'utf8'));
    const pose = { ...sample[0], status: 'active', content_status: 'published',
      mannequin_angled: { ...sample[0].mannequin_angled, status: 'verified', asset_ref: firstImage.url } };
    const draftPose = { ...sample[1], status: 'draft', content_status: 'draft',
      mannequin_angled: { ...sample[1].mannequin_angled, status: 'missing', asset_ref: null } };
    const altPose = { ...sample[2], status: 'active', content_status: 'verified',
      mannequin_angled: { ...sample[2].mannequin_angled, status: 'verified', asset_ref: firstImage.url } };
    const catalogue = await initializeKclPoseCatalogue([pose, draftPose, altPose], 'fixture');
    const v1 = await initializeKclV1Migration([], [], {}, 'fixture');
    const plan = { format: 'kcl.owner-adoption-plan.v1', sourceScope: 'partial-checked-blob-backup',
      originalReportSha: 'a'.repeat(64), workspaceBackupSha: 'b'.repeat(64), shioriSha: 'c'.repeat(64),
      kaoriSha: 'd'.repeat(64), yasuragiSha: catalogue.sha, coverRegistrySha: 'e'.repeat(64), v1Sha: v1.sha,
      books: 108, poses: 88, images: 73, emptyCoverRegistry: true, emptyKaori: true, emptyActivePractices: true };
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const planSha = sha(JSON.stringify(plan));
    await fileWorkspace(root).create(kclOwnerAdoptionReceiptKey, Buffer.from(JSON.stringify({ format: 'kcl.owner-adoption.v1', plan, planSha,
      signature: sign(null, Buffer.from(planSha), privateKey).toString('base64'), approvedAt: new Date().toISOString() })));
    process.env.KCL_OWNER_ADOPTION_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
    process.env.KCL_OWNER_ADOPTION_REPORT_SHA = plan.originalReportSha;
    process.env.KCL_OWNER_ADOPTION_BACKUP_SHA = plan.workspaceBackupSha;
    const replacement = await saveKclPoseImageAsset(await sharp({ create: { width: 64, height: 64, channels: 4, background: '#dddddd' } }).png().toBuffer(), 'png');
    await saveKclPoseCatalogue(catalogue.sha, [{ ...pose, mannequin_angled: { ...pose.mannequin_angled, asset_ref: replacement.url } }, draftPose, altPose]);
    const first = await projectKclYasuragi();
    assert.equal(first.readyForRelease, true);
    assert.equal(first.counts.cataloguePoses, 1);
    assert.equal(first.files.some(file => file.path.includes(firstImage.sha)), false);
    assert.equal(first.files.some(file => file.path.includes(replacement.sha)), true);
    const text = { full: 'Lassan mozogj.', mini: 'Lassan.' };
    const equipmentTip = { catalogKey: 'takaró', tip: 'Tedd a takarót a térded alá.' };
    const script = { format: 'yasuragi.practice.v2', status: 'draft', version: '2.0-test', practiceId: 'adopted_practice', title: 'Helyi gyakorlás', locale: 'hu-HU',
      catalogue: { summaryShort: 'Tulajdonosi próba.', intensity: 'gentle', primaryTimeOfDay: 'evening', equipmentKeys: [] },
      entry: { type: 'direct', nextNodeId: 'begin' }, endNodeId: 'END',
      nodes: [{ id: 'begin', type: 'hold', name: 'Kezdés', poseId: pose.id, alternatives: [altPose.id], timing: { mode: 'fixed', durationSec: 60 },
        guidance: { t: text, cues: [], equipment: [equipmentTip] }, nextNodeId: 'END' }] };
    const equipmentImage = await saveKclPoseImageAsset(await sharp({ create: { width: 4, height: 4, channels: 4, background: '#aabbcc' } }).png().toBuffer(), 'png');
    const equipmentBefore = await readEquipmentCatalogue(root);
    await saveEquipmentCatalogue(root, equipmentBefore, { ...equipmentBefore.catalogue, records: equipmentBefore.catalogue.records.map(row =>
      row.key === 'takaró' ? { ...row, imageRef: equipmentImage.url } : row) });
    script.catalogue.equipmentKeys.push('takaró');
    const draft = await savePracticeV2Draft(script);
    await selectAcceptedV2(null, draft.draftId, draft.sha256);
    const inventory = await readKclV2Inventory(script.practiceId);
    const accepted = await acceptKclV2Practice(script.practiceId, null,
      { fullPreviewChecked: true, miniPreviewChecked: true, ownerAccepted: true }, process.cwd(), inventory.inventorySha);
    assert.equal(accepted.provenance, 'owner-adopted-local');
    assert.equal(accepted.readyForRelease, true);
    const second = await projectKclYasuragi();
    assert.equal(second.readyForRelease, true);
    assert.equal(second.counts.practices, 1);
    assert.equal(second.counts.cataloguePoses, 1);
    assert.equal(JSON.parse(second.files.find(file => file.path.endsWith('poses.json')).bytes).poses.length, 1);
    const projectedPractice = JSON.parse(second.files.find(file => file.path === `data/content/yasuragi/v2/${script.practiceId}.json`).bytes);
    assert.deepEqual(projectedPractice.script.nodes[0].guidance.equipment, [equipmentTip]);
    for (const file of second.files) {
      const target = join(repo, ...file.path.split('/'));
      await mkdir(join(target, '..'), { recursive: true });
      await writeFile(target, file.bytes);
    }
    assert.equal((await listRepoKclV2Practices(repo))[0].practiceId, script.practiceId);
    const publicPractice = await readRepoKclV2Practice(repo, script.practiceId);
    assert.equal(publicPractice.script.practiceId, script.practiceId);
    assert.equal(publicPractice.script.version, script.version);
    assert.deepEqual(publicPractice.script, script);
    assert.deepEqual(publicPractice.script.nodes[0].guidance.equipment, [equipmentTip]);
    assert.match(publicPractice.poses[pose.id].imageUrl, /^\/content\/yasuragi\/poses\//);
    assert.match(publicPractice.switchGuides[altPose.id].imageUrl, /^\/content\/yasuragi\/poses\//);
    assert.equal(publicPractice.equipment.takaró.imageUrl, `/content/yasuragi/equipment/${equipmentImage.sha}.png`);
    assert.equal(JSON.stringify(publicPractice).includes('/api/admin/'), false);
    await assert.rejects(() => readRepoKclV2Practice(repo, 'unlisted_fixture'), /Unlisted v2 practice/);
    const equipmentFile = join(repo, 'public/content/yasuragi/equipment', `${equipmentImage.sha}.png`);
    await writeFile(equipmentFile, 'corrupt');
    await assert.rejects(() => readRepoKclV2Practice(repo, script.practiceId), /Corrupt public v2 equipment image/);
    process.env.KCL_OWNER_ADOPTION_BACKUP_SHA = '0'.repeat(64);
    assert.equal((await readKclV2Acceptance(script.practiceId)).readyForRelease, false);
    assert.equal((await projectKclYasuragi()).readyForRelease, false);
  } finally {
    for (const name of names) if (old[name] === undefined) delete process.env[name]; else process.env[name] = old[name];
    await rm(root, { recursive: true, force: true });
    await rm(repo, { recursive: true, force: true });
  }
});
