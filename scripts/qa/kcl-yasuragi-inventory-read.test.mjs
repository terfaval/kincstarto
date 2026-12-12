import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, unlink, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { savePracticeV2Draft } from '../../src/features/yasuragi/lib/practice-v2-draft-store.ts';
import { selectAcceptedV2, readAcceptedV2 } from '../../src/lib/kclYasuragiAccepted.ts';
import { initializeKclPoseCatalogue, readKclPoseCatalogue, saveKclPoseCatalogue } from '../../src/lib/kclYasuragiCatalogue.ts';
import { readKclV2Inventory } from '../../src/lib/kclYasuragiInventory.ts';
import { acceptKclV2Practice, readKclV2Acceptance } from '../../src/lib/kclYasuragiAcceptance.ts';
import { projectKclYasuragi } from '../../src/lib/kclYasuragiProjection.ts';
import { readRepoKclV2Practice, listRepoKclV2Practices } from '../../src/lib/kclYasuragiRepo.ts';
import sharp from 'sharp';
import { saveKclPoseImageAsset } from '../../src/lib/kclYasuragiImages.ts';
import { savePrivateYasuragiCover } from '../../src/features/yasuragi/lib/practice-cover-store.ts';
import { listLocalKclAcceptedV2, readLocalKclAcceptedV2 } from '../../src/lib/kclYasuragiLocalRead.ts';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';
import { readEquipmentCatalogue, saveEquipmentCatalogue } from '../../src/lib/kclEquipmentStore.ts';

test('selected fixture draft reads one local canonical pose and verified image without repo writes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-read-workspace-'));
  const repo = await mkdtemp(join(tmpdir(), 'kcl01-read-repo-'));
  const old = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR };
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    const pose = structuredClone(JSON.parse(await readFile(join(process.cwd(), 'data/yogi/poses.json'), 'utf8'))[0]);
    pose.validated = false; pose.status = 'active'; pose.content_status = 'verified';
    pose.mannequin_angled = { ...pose.mannequin_angled, status: 'verified', asset_ref: '/yogi-images/fixture.png' };
    const altPose = structuredClone(JSON.parse(await readFile(join(process.cwd(), 'data/yogi/poses.json'), 'utf8'))[1]);
    altPose.status = 'active'; altPose.content_status = 'verified';
    const imageBytes = await sharp({ create: { width: 1, height: 1, channels: 4, background: '#ffffff' } }).png().toBuffer();
    const coverBytes = await sharp({ create: { width: 400, height: 240, channels: 4, background: '#ffffff' } }).png().toBuffer();
    const cover = await savePrivateYasuragiCover(coverBytes);
    const privateImage = await saveKclPoseImageAsset(imageBytes, 'png');
    const equipmentBefore = await readEquipmentCatalogue(root);
    await saveEquipmentCatalogue(root, equipmentBefore, { ...equipmentBefore.catalogue,
      records: equipmentBefore.catalogue.records.map(row => row.key === 'takaró' ? { ...row, imageRef: privateImage.url } : row) });
    altPose.mannequin_angled = { ...altPose.mannequin_angled, status: 'verified', asset_ref: privateImage.url };
    await initializeKclPoseCatalogue([pose, altPose], 'fixture');
    await mkdir(join(repo, 'public/yogi-images'), { recursive: true });
    await writeFile(join(repo, 'public/yogi-images/fixture.png'), imageBytes);
    const text = { full: 'Lassan mozogj.', mini: 'Lassan.' };
    const script = { format: 'yasuragi.practice.v2', status: 'draft', version: '2.0-fixture', practiceId: 'kcl_read_fixture', title: 'Próba', locale: 'hu-HU',
      catalogue: { summaryShort: 'Technikai próba.', intensity: 'gentle', primaryTimeOfDay: 'evening', coverAssetId: cover.assetId, equipmentKeys: ['takaró'] }, entry: { type: 'direct', nextNodeId: 'begin' }, endNodeId: 'END',
      nodes: [{ id: 'begin', type: 'hold', name: 'Kezdés', poseId: pose.id, alternatives: [altPose.id], timing: { mode: 'fixed', durationSec: 60 }, guidance: { t: text, cues: [] }, nextNodeId: 'END' }] };
    const draft = await savePracticeV2Draft(script);
    await selectAcceptedV2(null, draft.draftId, draft.sha256);
    const result = await readKclV2Inventory(script.practiceId, repo);
    assert.equal(result.inventory.readyForOwnerReview, true);
    assert.equal(result.inventory.poses[0].validatedLegacy, false);
    assert.equal(result.provenance, 'fixture');
    assert.equal(result.draftId, draft.draftId);
    assert.match(result.inventorySha, /^[a-f0-9]{64}$/);
    await assert.rejects(() => acceptKclV2Practice(script.practiceId, null, { fullPreviewChecked: true, miniPreviewChecked: false, ownerAccepted: true }, repo, result.inventorySha), /full and mini/);
    await assert.rejects(() => acceptKclV2Practice(script.practiceId, null, { fullPreviewChecked: true, miniPreviewChecked: true, ownerAccepted: true }, repo, '0'.repeat(64)), /trial snapshot changed/);
    const accepted = await acceptKclV2Practice(script.practiceId, null, { fullPreviewChecked: true, miniPreviewChecked: true, ownerAccepted: true }, repo, result.inventorySha);
    assert.equal(accepted.current, true);
    assert.equal((await listLocalKclAcceptedV2(repo))[0].practiceId, script.practiceId);
    assert.equal((await readLocalKclAcceptedV2(script.practiceId, repo)).coverUrl, `/api/admin/yasuragi/covers?id=${cover.assetId}`);
    assert.equal((await readLocalKclAcceptedV2(script.practiceId, repo)).equipment.takaró.imageUrl, privateImage.url);
    assert.equal(accepted.readyForRelease, false);
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).sha, accepted.sha);
    const snapshotLock = join(root, 'yasuragi', 'snapshot-guard.json.lock');
    await assert.rejects(() => acceptKclV2Practice(script.practiceId, accepted.sha,
      { fullPreviewChecked: true, miniPreviewChecked: true, ownerAccepted: true }, repo, result.inventorySha,
      async () => { await stat(snapshotLock); throw new Error('test-stop'); }), /test-stop/);
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).sha, accepted.sha);
    await writeFile(snapshotLock, 'other-process', { flag: 'wx' });
    try {
      await assert.rejects(() => readKclV2Inventory(script.practiceId, repo), /conflict|recovery/i);
      await assert.rejects(() => readKclV2Acceptance(script.practiceId, repo), /conflict|recovery/i);
      await assert.rejects(() => readLocalKclAcceptedV2(script.practiceId, repo), /conflict|recovery/i);
      await assert.rejects(() => listLocalKclAcceptedV2(repo), /conflict|recovery/i);
      await assert.rejects(() => projectKclYasuragi(repo), /conflict|recovery/i);
      await assert.rejects(() => acceptKclV2Practice(script.practiceId, accepted.sha,
        { fullPreviewChecked: true, miniPreviewChecked: true, ownerAccepted: true }, repo, result.inventorySha), /conflict|recovery/i);
    } finally { await unlink(snapshotLock); }
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).sha, accepted.sha);
    await assert.rejects(() => acceptKclV2Practice(script.practiceId, null, { fullPreviewChecked: true, miniPreviewChecked: true, ownerAccepted: true }, repo, result.inventorySha), /revision conflict/);
    const secondScript = { ...script, practiceId: 'kcl_second_fixture', title: 'Második próba' };
    const secondDraft = await savePracticeV2Draft(secondScript);
    await selectAcceptedV2((await readAcceptedV2()).sha, secondDraft.draftId, secondDraft.sha256);
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).current, true, 'another trial cannot revoke an accepted practice');
    const secondPose = structuredClone(JSON.parse(await readFile(join(process.cwd(), 'data/yogi/poses.json'), 'utf8'))[2]);
    secondPose.status = 'active'; secondPose.content_status = 'verified';
    secondPose.mannequin_angled = { ...secondPose.mannequin_angled, status: 'verified', asset_ref: '/yogi-images/fixture.png' };
    if (secondPose.mannequin_front) secondPose.mannequin_front = { ...secondPose.mannequin_front, status: 'missing', asset_ref: null };
    await saveKclPoseCatalogue((await readKclPoseCatalogue()).sha, [pose, altPose, secondPose]);
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).current, true, 'an unrelated pose cannot revoke an accepted practice');
    const fourthPose = structuredClone(JSON.parse(await readFile(join(process.cwd(), 'data/yogi/poses.json'), 'utf8'))[3]);
    fourthPose.status = 'active'; fourthPose.content_status = 'verified';
    fourthPose.mannequin_angled = { ...fourthPose.mannequin_angled, status: 'verified', asset_ref: '/yogi-images/fixture.png' };
    await assert.rejects(() => readLocalKclAcceptedV2(script.practiceId, repo, async () => {
      await saveKclPoseCatalogue((await readKclPoseCatalogue()).sha, [pose, altPose, secondPose, fourthPose]);
    }), /changed during playback read/);
    assert.equal((await readLocalKclAcceptedV2(script.practiceId, repo)).summary.practiceId, script.practiceId);
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).current, true);
    const beforeRace = await readKclV2Inventory(script.practiceId, repo);
    const thirdDraft = await savePracticeV2Draft({ ...secondScript, practiceId: 'kcl_third_fixture' });
    await assert.rejects(() => acceptKclV2Practice(script.practiceId, accepted.sha,
      { fullPreviewChecked: true, miniPreviewChecked: true, ownerAccepted: true }, repo, beforeRace.inventorySha,
      async () => { await selectAcceptedV2((await readAcceptedV2()).sha, thirdDraft.draftId, thirdDraft.sha256); }),
    /snapshot changed before acceptance write/);
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).sha, accepted.sha, 'failed race must preserve the previous receipt');
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).current, true);
    const newerTrial = await savePracticeV2Draft({ ...script, title: 'Még nem elfogadott változat' });
    await selectAcceptedV2((await readAcceptedV2()).sha, newerTrial.draftId, newerTrial.sha256);
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).current, true, 'a newer trial cannot erase the prior accepted version');
    const projection = await projectKclYasuragi(repo);
    assert.ok(projection.files.some(item => item.path === `public/content/yasuragi/covers/${cover.assetId.slice(3, 67)}.png`));
    assert.equal(projection.readyForRelease, false);
    assert.deepEqual(projection.acceptedDraftIds, [accepted.draftId]);
    assert.equal(projection.acceptedPractices[0].title, script.title);
    assert.ok(!projection.acceptedDraftIds.includes(newerTrial.draftId));
    assert.ok(projection.releaseBlockers.some(reason => reason.includes("v1 migrációs leltár")));
    assert.ok(projection.files.some(item => item.path === 'data/content/yasuragi/catalog.json'));
    assert.ok(projection.files.some(item => item.path === `data/content/yasuragi/v2/${script.practiceId}.json`));
    assert.equal(JSON.parse(projection.files.find(item => item.path === 'data/content/yasuragi/catalog.json').bytes).practices[0].title, script.title);
    assert.ok(projection.files.some(item => /^public\/content\/yasuragi\/poses\/[a-f0-9]{64}\.png$/.test(item.path)));
    assert.ok(projection.files.some(item => item.path === `public/content/yasuragi/equipment/${privateImage.sha}.png`));
    assert.ok(!projection.files.some(item => /private|draft|accepted-practices/.test(item.path)));
    await selectAcceptedV2((await readAcceptedV2()).sha, secondDraft.draftId, secondDraft.sha256);
    const secondInventory = await readKclV2Inventory(secondScript.practiceId, repo);
    const secondAccepted = await acceptKclV2Practice(secondScript.practiceId, null,
      { fullPreviewChecked: true, miniPreviewChecked: true, ownerAccepted: true }, repo, secondInventory.inventorySha);
    const independentScript = { ...script, practiceId: 'kcl_independent_fixture', title: 'Független',
      catalogue: { ...script.catalogue, equipmentKeys: [] },
      nodes: [{ ...script.nodes[0], poseId: secondPose.id, alternatives: [fourthPose.id] }] };
    const independentDraft = await savePracticeV2Draft(independentScript);
    await selectAcceptedV2((await readAcceptedV2()).sha, independentDraft.draftId, independentDraft.sha256);
    const independentInventory = await readKclV2Inventory(independentScript.practiceId, repo);
    const independentAccepted = await acceptKclV2Practice(independentScript.practiceId, null,
      { fullPreviewChecked: true, miniPreviewChecked: true, ownerAccepted: true }, repo, independentInventory.inventorySha);
    const replacementBytes = await sharp({ create: { width: 1, height: 1, channels: 4, background: '#222222' } }).png().toBuffer();
    const replacement = await saveKclPoseImageAsset(replacementBytes, 'png');
    let updatedPose = { ...pose, mannequin_angled: { ...pose.mannequin_angled, asset_ref: replacement.url, status: 'verified' } };
    await saveKclPoseCatalogue((await readKclPoseCatalogue()).sha, [updatedPose, altPose, secondPose, fourthPose]);
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).current, true, 'approved compatible image replacement preserves content acceptance');
    assert.equal((await readKclV2Acceptance(secondScript.practiceId, repo)).current, true);
    assert.equal((await readKclV2Acceptance(independentScript.practiceId, repo)).current, true);
    assert.equal((await readLocalKclAcceptedV2(script.practiceId, repo)).poses[pose.id].imageUrl, replacement.url);
    const replacementProjection = await projectKclYasuragi(repo);
    assert.ok(replacementProjection.files.some(file => file.path === `public/content/yasuragi/poses/${replacement.sha}.png`));
    assert.equal((await readLocalKclAcceptedV2(secondScript.practiceId, repo)).poses[pose.id].imageUrl, replacement.url);
    assert.equal((await readLocalKclAcceptedV2(independentScript.practiceId, repo)).poses[secondPose.id].imageUrl, '/yogi-images/fixture.png');
    const historicalScript = { ...script, practiceId: 'kcl_historical_fixture', title: 'Történeti' };
    const historicalDraft = await savePracticeV2Draft(historicalScript);
    await selectAcceptedV2((await readAcceptedV2()).sha, historicalDraft.draftId, historicalDraft.sha256);
    const historicalInventory = await readKclV2Inventory(historicalScript.practiceId, repo);
    const historicalAccepted = await acceptKclV2Practice(historicalScript.practiceId, null,
      { fullPreviewChecked: true, miniPreviewChecked: true, ownerAccepted: true }, repo, historicalInventory.inventorySha);
    const historicalKey = `yasuragi/accepted-practices/${historicalScript.practiceId}.json`;
    const historicalStore = fileWorkspace(root);
    const oldReceipt = { ...historicalAccepted, format: 'kcl.yasuragi.accepted-practice.v1' };
    delete oldReceipt.semanticSha; delete oldReceipt.sha; delete oldReceipt.current; delete oldReceipt.readyForRelease;
    await historicalStore.cas(historicalKey, historicalAccepted.sha, Buffer.from(`${JSON.stringify(oldReceipt, null, 2)}\n`));
    assert.equal((await readKclV2Acceptance(historicalScript.practiceId, repo)).current, true);
    const nextBytes = await sharp({ create: { width: 1, height: 1, channels: 4, background: '#444444' } }).png().toBuffer();
    const nextImage = await saveKclPoseImageAsset(nextBytes, 'png');
    updatedPose = { ...updatedPose, mannequin_angled: { ...updatedPose.mannequin_angled, asset_ref: nextImage.url } };
    await saveKclPoseCatalogue((await readKclPoseCatalogue()).sha, [updatedPose, altPose, secondPose, fourthPose]);
    assert.equal((await readKclV2Acceptance(historicalScript.practiceId, repo)).current, false, 'historical v1 remains strict');
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).current, true);
    assert.equal((await readKclV2Acceptance(secondScript.practiceId, repo)).current, true);
    await saveKclPoseCatalogue((await readKclPoseCatalogue()).sha,
      [{ ...updatedPose, mannequin_angled: { ...updatedPose.mannequin_angled, status: 'generated' } }, altPose, secondPose, fourthPose]);
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).current, false, 'unapproved image cannot inherit content acceptance');
    await saveKclPoseCatalogue((await readKclPoseCatalogue()).sha, [updatedPose, altPose, secondPose, fourthPose]);
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).current, true);
    const imageKey = `yasuragi/images/${nextImage.sha}.png`;
    await historicalStore.cas(imageKey, nextImage.sha, Buffer.from('corrupt'));
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).current, false, 'corrupt image bytes cannot inherit acceptance');
    await historicalStore.cas(imageKey, (await historicalStore.read(imageKey)).sha, nextBytes);
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).current, true);
    const equipmentNow = await readEquipmentCatalogue(root);
    await saveEquipmentCatalogue(root, equipmentNow, { ...equipmentNow.catalogue, records: equipmentNow.catalogue.records.map(row =>
      row.key === 'takaró' ? { ...row, use: `${row.use} Szerkesztett.` } : row) });
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).current, false, 'used equipment meaning needs review');
    assert.equal((await readKclV2Acceptance(secondScript.practiceId, repo)).current, false);
    assert.equal((await readKclV2Acceptance(independentScript.practiceId, repo)).current, true);
    await saveEquipmentCatalogue(root, await readEquipmentCatalogue(root), equipmentNow.catalogue);
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).current, true);
    const equipmentReplacement = await saveKclPoseImageAsset(await sharp({ create: { width: 2, height: 2, channels: 4, background: '#dddddd' } }).png().toBuffer(), 'png');
    const equipmentImageBefore = await readEquipmentCatalogue(root);
    await saveEquipmentCatalogue(root, equipmentImageBefore, { ...equipmentImageBefore.catalogue, records: equipmentImageBefore.catalogue.records.map(row =>
      row.key === 'takaró' ? { ...row, imageRef: equipmentReplacement.url } : row) });
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).current, true, 'approved equipment image remains visual-only');
    assert.equal((await readLocalKclAcceptedV2(script.practiceId, repo)).equipment.takaró.imageUrl, equipmentReplacement.url);
    for (const file of projection.files) {
      const target = join(repo, ...file.path.split('/'));
      await mkdir(join(target, '..'), { recursive: true });
      await writeFile(target, file.bytes);
    }
    await saveKclPoseCatalogue((await readKclPoseCatalogue()).sha, [{ ...updatedPose, setup: `${pose.setup} Változott.` }, altPose, secondPose, fourthPose]);
    assert.equal((await readKclV2Acceptance(script.practiceId, repo)).current, false, 'a dependent pose change needs review');
    assert.equal((await readKclV2Acceptance(secondScript.practiceId, repo)).current, false, 'shared semantic change affects both practices');
    assert.equal((await readKclV2Acceptance(independentScript.practiceId, repo)).current, true, 'unrelated practice keeps acceptance');
    delete process.env.KCL_LOCAL_MODE;
    assert.equal((await listRepoKclV2Practices(repo))[0].practiceId, script.practiceId);
    const publicPractice = await readRepoKclV2Practice(repo, script.practiceId);
    assert.equal(publicPractice.equipment.takaró.imageUrl, `/content/yasuragi/equipment/${privateImage.sha}.png`);
    const equipmentFile = join(repo, 'public/content/yasuragi/equipment', `${privateImage.sha}.png`);
    await writeFile(equipmentFile, 'corrupted');
    await assert.rejects(() => readRepoKclV2Practice(repo, script.practiceId), /Corrupt public v2 equipment image/);
    await writeFile(equipmentFile, imageBytes);
    assert.equal(publicPractice.coverUrl, `/content/yasuragi/covers/${cover.assetId.slice(3, 67)}.png`);
    const coverFile = join(repo, 'public/content/yasuragi/covers', `${cover.assetId.slice(3, 67)}.png`);
    await writeFile(coverFile, 'corrupted');
    await assert.rejects(() => readRepoKclV2Practice(repo, script.practiceId), /Corrupt public v2 cover image/);
    await writeFile(coverFile, coverBytes);
    assert.equal(publicPractice.script.practiceId, script.practiceId);
    assert.match(publicPractice.poses[pose.id].imageUrl, /^\/content\/yasuragi\/poses\//);
    const releaseFile = join(repo, 'data/content/yasuragi/v2', `${script.practiceId}.json`);
    const release = JSON.parse(await readFile(releaseFile, 'utf8'));
    await writeFile(releaseFile, JSON.stringify({ ...release, switchGuides: {} }));
    await assert.rejects(() => readRepoKclV2Practice(repo, script.practiceId), /switch guide.*mismatch/i);
    await writeFile(releaseFile, JSON.stringify(release));
    const publicImage = projection.files.find(item => /^public\/content\/yasuragi\/poses\//.test(item.path));
    await writeFile(join(repo, ...publicImage.path.split('/')), 'corrupted');
    await assert.rejects(() => readRepoKclV2Practice(repo, script.practiceId), /Corrupt public v2 pose image/);
  } finally {
    if (old.mode === undefined) delete process.env.KCL_LOCAL_MODE; else process.env.KCL_LOCAL_MODE = old.mode;
    if (old.root === undefined) delete process.env.KCL_WORKSPACE_DIR; else process.env.KCL_WORKSPACE_DIR = old.root;
    await rm(root, { recursive: true, force: true }); await rm(repo, { recursive: true, force: true });
  }
});
