import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { deriveKclV1EvidenceBody, initializeKclV1Migration, projectKclYasuragiV1 } from '../../src/lib/kclYasuragiV1.ts';
import { initializeKclPoseCatalogue } from '../../src/lib/kclYasuragiCatalogue.ts';
import { projectKclYasuragi } from '../../src/lib/kclYasuragiProjection.ts';
import { listRepoKclV1Practices, readRepoKclV1Practice } from '../../src/lib/kclYasuragiV1Repo.ts';
import { RELEASE_FORMAT, digestRelease } from '../../src/features/yasuragi/lib/practice-release-core.ts';
import { canonicalKclEvidence } from '../../src/lib/kclMigrationEvidence.ts';

const digest = value => createHash('sha256').update(value).digest('hex');
const releaseId = '1795359000000-123e4567-e89b-12d3-a456-426614174000.json';
const poseId = 'pose_fixture';
const imageRef = 'https://example.public.blob.vercel-storage.com/legacy-pose.png';
const pose = { id: poseId, name: 'Alaphelyzet', sanskrit: null, imageUrl: imageRef, setup: 'Kezdés.', modifications: [], cautionAreas: [], validated: true };
const script = { format: 'yasuragi.practice.v1', status: 'draft', title: 'Történeti gyakorlás', practiceId: 'legacy_fixture', version: '1.0', durationSec: 60,
  startNodeId: 'start', endNodeId: 'END', nodes: [{ id: 'start', type: 'segment', name: 'Kezdés', startGlobalSec: 0, durationSec: 60,
    defaultPoseId: poseId, posePool: [poseId], poseVariants: { [poseId]: { t: { full: 'Lassan.', mini: 'Lassan.' } } }, cues: [], nextNodeId: 'END' }] };
const release = { format: RELEASE_FORMAT, releaseId, practiceId: script.practiceId, title: script.title, version: script.version,
  durationSec: script.durationSec, publishedAt: '2026-11-22T15:00:00.000Z', librarySha256: 'f'.repeat(64), script, poses: { [poseId]: pose } };

test('complete audited v1 snapshot projects frozen native playback and image bytes without Blob reads', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-v1-workspace-'));
  const repo = await mkdtemp(join(tmpdir(), 'kcl01-v1-repo-'));
  const old = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR };
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    const bytes = await sharp({ create: { width: 128, height: 128, channels: 4, background: '#ffffff' } }).png().toBuffer();
    await assert.rejects(() => initializeKclV1Migration([release], [release.practiceId], { [imageRef]: bytes }, 'verified-live'), /evidence/i);
    await assert.rejects(() => initializeKclV1Migration([release], [], { [imageRef]: bytes }, 'fixture'), /active.*inventory|inventory.*active/i);
    await initializeKclV1Migration([release], [release.practiceId], { [imageRef]: bytes }, 'fixture');
    await initializeKclPoseCatalogue([], 'fixture');
    const projection = await projectKclYasuragiV1(repo);
    assert.equal(projection.readyForRelease, false);
    assert.deepEqual(projection.counts, { practices: 1, images: 1 });
    assert.ok(projection.files.some(item => item.path === 'data/content/yasuragi/v1/catalog.json'));
    const publicImage = projection.files.find(item => item.path === `public/content/yasuragi/poses/${digest(bytes)}.png`);
    assert.deepEqual(publicImage.bytes, bytes);
    assert.ok(!JSON.stringify(projection.files.map(item => item.path)).includes('workspace'));
    const moduleProjection = await projectKclYasuragi(repo);
    assert.equal(moduleProjection.missingLegacyInventory, false);
    assert.ok(moduleProjection.releaseBlockers.some(reason => /v1.*(leltár|bizonyít)/i.test(reason)));
    assert.deepEqual(moduleProjection.acceptedDraftIds, []);
    assert.ok(moduleProjection.files.some(item => item.path === 'data/content/yasuragi/v1/catalog.json'));
    const collision = join(root, 'yasuragi', 'accepted-practices', `${release.practiceId}.json`);
    await mkdir(dirname(collision), { recursive: true }); await writeFile(collision, '{}');
    await assert.rejects(() => projectKclYasuragi(repo), /v1\/v2.*collision/i);
    await rm(collision);
    const migrationPath = join(root, 'yasuragi', 'v1-migration.json');
    const historical = await readFile(migrationPath, 'utf8');
    await writeFile(migrationPath, historical.replace('"source": "fixture"', '"source": "verified-live"'));
    const mislabeled = await projectKclYasuragi(repo);
    assert.equal(mislabeled.readyForRelease, false);
    assert.ok(mislabeled.releaseBlockers.some(reason => /forrásleltár|v1-only/i.test(reason)));
    for (const file of projection.files) {
      const target = join(repo, ...file.path.split('/'));
      await mkdir(dirname(target), { recursive: true }); await writeFile(target, file.bytes);
    }
    delete process.env.KCL_LOCAL_MODE;
    const summaries = await listRepoKclV1Practices(repo);
    assert.equal(summaries[0].practiceId, release.practiceId);
    const published = await readRepoKclV1Practice(repo, release.practiceId);
    assert.equal(published.script.format, 'yasuragi.practice.v1');
    assert.equal(published.poses[poseId].imageUrl, `/content/yasuragi/poses/${digest(bytes)}.png`);
    await writeFile(join(repo, ...publicImage.path.split('/')), 'corrupt');
    await assert.rejects(() => readRepoKclV1Practice(repo, release.practiceId), /image.*hash|corrupt/i);
  } finally {
    if (old.mode === undefined) delete process.env.KCL_LOCAL_MODE; else process.env.KCL_LOCAL_MODE = old.mode;
    if (old.root === undefined) delete process.env.KCL_WORKSPACE_DIR; else process.env.KCL_WORKSPACE_DIR = old.root;
    await rm(root, { recursive: true, force: true }); await rm(repo, { recursive: true, force: true });
  }
});

test('missing v1 migration catalogue fails visibly instead of silently omitting active releases', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'kcl01-v1-empty-'));
  try { await assert.rejects(() => listRepoKclV1Practices(repo), /migration.*missing|incomplete/i); }
  finally { await rm(repo, { recursive: true, force: true }); }
});

test('signed synthetic v1 inventory verifies exact source and assets but fixture never becomes releasable', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-v1-evidence-'));
  const old = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR, key: process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY };
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    const bytes = await sharp({ create: { width: 128, height: 128, channels: 4, background: '#ffffff' } }).png().toBuffer();
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
    const body = { module: 'yasuragi', sourceKind: 'fixture', sourceIdentity: 'isolated-v1-fixture', sourceRevision: 'fixture-r1',
      exportSha: digest(JSON.stringify([release])), inventorySha: digest(JSON.stringify([{ id: release.practiceId, sha: digestRelease(release) }])),
      activeIds: [release.practiceId], assetHashes: { [imageRef]: digest(bytes) } };
    assert.deepEqual(await deriveKclV1EvidenceBody([release], [release.practiceId], { [imageRef]: bytes }, 'fixture', 'isolated-v1-fixture', 'fixture-r1'), body);
    const evidence = { format: 'kcl.migration-evidence.v1', body,
      signature: sign(null, Buffer.from(canonicalKclEvidence(body)), privateKey).toString('base64') };
    await assert.rejects(() => initializeKclV1Migration([release], [release.practiceId], { [imageRef]: bytes }, 'verified-live', evidence), /identity|source/i);
    const imported = await initializeKclV1Migration([release], [release.practiceId], { [imageRef]: bytes }, 'fixture', evidence);
    assert.equal(imported.evidenceVerified, true); assert.equal(imported.liveProvenance, false);
    const projected = await projectKclYasuragiV1();
    assert.equal(projected.readyForRelease, false); assert.equal(projected.liveProvenance, false);
    const doc = JSON.parse(await readFile(join(root, 'yasuragi', 'v1-migration.json'), 'utf8'));
    doc.evidence.body.assetHashes[imageRef] = '0'.repeat(64);
    await writeFile(join(root, 'yasuragi', 'v1-migration.json'), JSON.stringify(doc));
    await assert.rejects(() => projectKclYasuragiV1(), /identity|signature/i);
  } finally {
    if (old.mode === undefined) delete process.env.KCL_LOCAL_MODE; else process.env.KCL_LOCAL_MODE = old.mode;
    if (old.root === undefined) delete process.env.KCL_WORKSPACE_DIR; else process.env.KCL_WORKSPACE_DIR = old.root;
    if (old.key === undefined) delete process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY; else process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY = old.key;
    await rm(root, { recursive: true, force: true });
  }
});
