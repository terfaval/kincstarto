import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { readKclMigrationSource } from '../kcl-migration-source.mjs';
import { planKclMigration } from '../../src/lib/kclMigrationPlan.ts';
import { canonicalKclEvidence } from '../../src/lib/kclMigrationEvidence.ts';
import { inspectPracticeV2 } from '../../src/features/yasuragi/lib/practice-v2-validator.ts';
import { inspectCoverBytes } from '../../src/features/yasuragi/lib/practice-cover-core.ts';
import { seedEquipmentCatalogue } from '../../src/lib/kclEquipmentCore.ts';
import { RELEASE_FORMAT } from '../../src/features/yasuragi/lib/practice-release-core.ts';

const run = promisify(execFile);
const sha = value => createHash('sha256').update(value).digest('hex');
const args = ['--experimental-strip-types', '--import', './scripts/qa/kaori-ts-import-hook.mjs',
  '--experimental-loader', './scripts/qa/shiori-cover-test-loader.mjs', 'scripts/kcl-migration-inventory.mjs'];

test('complete v1/v2 Yasuragi bundle signs exact active records, native dependencies and image bytes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kcl-yasuragi-full-source-'));
  try {
    const image = await sharp({ create: { width: 128, height: 128, channels: 4, background: '#ffffff' } }).png().toBuffer();
    const cover = await sharp({ create: { width: 400, height: 240, channels: 4, background: '#ffffff' } }).png().toBuffer();
    const coverId = inspectCoverBytes(cover).assetId;
    await writeFile(join(dir, 'pose.png'), image);
    await writeFile(join(dir, 'cover.png'), cover);
    const poseSource = JSON.parse(await readFile('data/yogi/poses.json', 'utf8'));
    const privateRef = `/api/admin/kcl/yasuragi/image/${sha(image)}.png`;
    const poses = poseSource.slice(0, 2).map(pose => ({ ...pose, status: 'active', content_status: 'verified',
      mannequin_angled: { ...pose.mannequin_angled, status: 'verified', asset_ref: privateRef } }));
    const equipment = seedEquipmentCatalogue();
    equipment.records = equipment.records.map(row => row.key === 'takaró' ? { ...row, imageRef: privateRef } : row);
    const script = { format: 'yasuragi.practice.v2', status: 'draft', version: '2.0-fixture', practiceId: 'v2_fixture',
      title: 'V2 próba', locale: 'hu-HU', catalogue: { summaryShort: 'Technikai próba.', intensity: 'gentle',
        primaryTimeOfDay: 'evening', coverAssetId: coverId, equipmentKeys: ['takaró'] },
      entry: { type: 'direct', nextNodeId: 'begin' }, endNodeId: 'END',
      nodes: [{ id: 'begin', type: 'hold', name: 'Kezdés', poseId: poses[0].id, alternatives: [poses[1].id],
        timing: { mode: 'fixed', durationSec: 60 }, guidance: { t: { full: 'Lassan.', mini: 'Lassan.' }, cues: [] }, nextNodeId: 'END' }] };
    const normalized = inspectPracticeV2(script);
    assert.equal(normalized.report.ok, true);
    const draftId = `${Date.now()}-${randomUUID()}.json`;
    const draft = { draftId, createdAt: new Date().toISOString(), sha256: sha(JSON.stringify(normalized.script)), script: normalized.script };
    const accepted = { practiceId: script.practiceId, draftId, sourceSha: draft.sha256,
      acceptedAt: new Date().toISOString(), decision: { fullPreviewChecked: true, miniPreviewChecked: true, ownerAccepted: true } };
    const legacyRef = 'https://example.public.blob.vercel-storage.com/legacy-pose.png';
    const legacyPose = { id: 'legacy_pose', name: 'Alaphelyzet', sanskrit: null, imageUrl: legacyRef, setup: 'Kezdés.',
      modifications: [], cautionAreas: [], validated: true };
    const legacyScript = { format: 'yasuragi.practice.v1', status: 'draft', title: 'Fixture', practiceId: 'legacy_fixture',
      version: '1.0', durationSec: 60, startNodeId: 'start', endNodeId: 'END', nodes: [{ id: 'start', type: 'segment',
        name: 'Kezdés', startGlobalSec: 0, durationSec: 60, defaultPoseId: legacyPose.id, posePool: [legacyPose.id],
        poseVariants: { [legacyPose.id]: { t: { full: 'Lassan.', mini: 'Lassan.' } } }, cues: [], nextNodeId: 'END' }] };
    const release = { format: RELEASE_FORMAT, releaseId: '1795359000000-123e4567-e89b-12d3-a456-426614174000.json',
      practiceId: legacyScript.practiceId, title: legacyScript.title, version: legacyScript.version, durationSec: 60,
      publishedAt: '2026-11-22T15:00:00.000Z', librarySha256: 'f'.repeat(64), script: legacyScript,
      poses: { [legacyPose.id]: legacyPose } };
    const source = { format: 'kcl.yasuragi.full-source.v1',
      v1: { releases: [release], expectedActiveIds: [release.practiceId] },
      v2: { drafts: [draft], accepted: [accepted], expectedActiveIds: [script.practiceId], poses, equipment },
      objectFiles: { [legacyRef]: 'pose.png', [`v2:pose:${poses[0].id}`]: 'pose.png',
        [`v2:pose:${poses[1].id}`]: 'pose.png', [`v2:equipment:${sha('takaró')}`]: 'pose.png',
        [`v2:cover:${coverId}`]: 'cover.png' } };
    const sourcePath = join(dir, 'source.json');
    await writeFile(sourcePath, JSON.stringify(source));
    const { body, inventory } = await readKclMigrationSource('yasuragi', sourcePath, 'operator-live', 'offline-fixture', 'rev-1');
    assert.deepEqual(body.activeIds, ['legacy_fixture', 'v2_fixture']);
    assert.deepEqual(inventory.records.practices.map(row => row.id), body.activeIds);
    assert.equal(inventory.records.v2Accepted.length, 1);
    assert.equal(inventory.records.poses.length, 2);
    assert.equal(planKclMigration(inventory).records.added.length > 2, true);
    assert.equal(planKclMigration(inventory, inventory).records.changed.length, 0);
    assert.equal(inventory.releaseEligible, false);
    const invalidIdSet = join(dir, 'invalid-id-set.json');
    await writeFile(invalidIdSet, JSON.stringify({ ...source, v2: { ...source.v2, expectedActiveIds: [] } }));
    await assert.rejects(() => readKclMigrationSource('yasuragi', invalidIdSet, 'fixture', 'offline-fixture', 'rev-1'), /active ID/i);
    const duplicateId = join(dir, 'duplicate-id.json');
    await writeFile(duplicateId, JSON.stringify({ ...source, v1: { ...source.v1, expectedActiveIds: [script.practiceId],
      releases: [{ ...release, practiceId: script.practiceId, script: { ...legacyScript, practiceId: script.practiceId } }] } }));
    await assert.rejects(() => readKclMigrationSource('yasuragi', duplicateId, 'fixture', 'offline-fixture', 'rev-1'), /active ID/i);
    const missingCover = join(dir, 'missing-cover.json');
    const { [`v2:cover:${coverId}`]: omitted, ...withoutCover } = source.objectFiles;
    assert.ok(omitted);
    await writeFile(missingCover, JSON.stringify({ ...source, objectFiles: withoutCover }));
    await assert.rejects(() => readKclMigrationSource('yasuragi', missingCover, 'fixture', 'offline-fixture', 'rev-1'), /asset/i);
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const evidence = { format: 'kcl.migration-evidence.v1', body,
      signature: sign(null, Buffer.from(canonicalKclEvidence(body)), privateKey).toString('base64') };
    const evidencePath = join(dir, 'evidence.json');
    await writeFile(evidencePath, JSON.stringify(evidence));
    const env = { ...process.env, KCL_MIGRATION_AUDIT_PUBLIC_KEY: publicKey.export({ type: 'spki', format: 'pem' }) };
    const verified = JSON.parse((await run(process.execPath,
      [...args, 'yasuragi', sourcePath, 'operator-live', 'offline-fixture', 'rev-1', evidencePath],
      { cwd: process.cwd(), env, timeout: 30000 })).stdout);
    assert.deepEqual(verified.records, inventory.records);
    await assert.rejects(() => run(process.execPath,
      [...args, 'yasuragi', sourcePath, 'operator-live', 'offline-fixture', 'rev-2', evidencePath],
      { cwd: process.cwd(), env, timeout: 30000 }), error => { assert.equal(error.stdout, ''); return true; });
    await writeFile(join(dir, 'pose.png'), Buffer.from('tampered'));
    await assert.rejects(() => run(process.execPath,
      [...args, 'yasuragi', sourcePath, 'operator-live', 'offline-fixture', 'rev-1', evidencePath],
      { cwd: process.cwd(), env, timeout: 30000 }), error => { assert.equal(error.stdout, ''); return true; });
    assert.equal(planKclMigration(inventory).releaseEligible, false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
