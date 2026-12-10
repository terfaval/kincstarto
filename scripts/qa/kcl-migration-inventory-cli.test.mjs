import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { publicShioriJson } from '../../src/lib/shioriPrivateState.ts';
import { freshCatalog } from '../../src/features/kaori/lib/unified.ts';
import { RELEASE_FORMAT } from '../../src/features/yasuragi/lib/practice-release-core.ts';

const run = promisify(execFile);
const args = ['--experimental-strip-types', '--import', './scripts/qa/kaori-ts-import-hook.mjs',
  '--experimental-loader', './scripts/qa/shiori-cover-test-loader.mjs', 'scripts/kcl-migration-inventory.mjs'];
test('offline CLI exports validated read-only inventory bodies for Shiori, Kaori and Yasuragi', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kcl-inventory-cli-'));
  try {
    const shiori = JSON.parse(await readFile('data/spirit/library.json', 'utf8'));
    await writeFile(join(dir, 'shiori.json'), publicShioriJson(shiori));
    await writeFile(join(dir, 'kaori.json'), JSON.stringify(freshCatalog()));
    const ref = 'https://example.public.blob.vercel-storage.com/legacy-pose.png';
    const poseId = 'pose_fixture';
    const pose = { id: poseId, name: 'Alaphelyzet', sanskrit: null, imageUrl: ref, setup: 'Kezdés.', modifications: [], cautionAreas: [], validated: true };
    const script = { format: 'yasuragi.practice.v1', status: 'draft', title: 'Fixture', practiceId: 'legacy_fixture', version: '1.0', durationSec: 60,
      startNodeId: 'start', endNodeId: 'END', nodes: [{ id: 'start', type: 'segment', name: 'Kezdés', startGlobalSec: 0, durationSec: 60,
        defaultPoseId: poseId, posePool: [poseId], poseVariants: { [poseId]: { t: { full: 'Lassan.', mini: 'Lassan.' } } }, cues: [], nextNodeId: 'END' }] };
    const release = { format: RELEASE_FORMAT, releaseId: '1795359000000-123e4567-e89b-12d3-a456-426614174000.json',
      practiceId: script.practiceId, title: script.title, version: script.version, durationSec: script.durationSec,
      publishedAt: '2026-11-22T15:00:00.000Z', librarySha256: 'f'.repeat(64), script, poses: { [poseId]: pose } };
    await writeFile(join(dir, 'pose.png'), await sharp({ create: { width: 128, height: 128, channels: 4, background: '#ffffff' } }).png().toBuffer());
    await writeFile(join(dir, 'yasuragi.json'), JSON.stringify({ releases: [release], expectedActiveIds: ['legacy_fixture'], imageFiles: { [ref]: 'pose.png' } }));
    for (const [module, expectedCount] of [['shiori', shiori.books.length], ['kaori', 0], ['yasuragi', 1]]) {
      const { stdout } = await run(process.execPath, [...args, module, join(dir, `${module}.json`), 'fixture', `offline-${module}`, 'rev-1'], { cwd: process.cwd(), timeout: 30000 });
      const result = JSON.parse(stdout);
      assert.equal(result.format, 'kcl.migration-inventory.v1');
      assert.equal(result.body.module, module);
      assert.equal(result.body.sourceKind, 'fixture');
      assert.equal(result.body.activeIds.length, expectedCount);
    }
    await assert.rejects(() => run(process.execPath, [...args, 'shiori', join(dir, 'shiori.json'), 'fixture', 'bad\nidentity', 'rev-1'],
      { cwd: process.cwd(), timeout: 30000 }), /invalid|incomplete/i);
    const unsafe = JSON.parse(await readFile(join(dir, 'yasuragi.json'), 'utf8'));
    unsafe.imageFiles[ref] = '../outside.png';
    await writeFile(join(dir, 'yasuragi.json'), JSON.stringify(unsafe));
    await assert.rejects(() => run(process.execPath, [...args, 'yasuragi', join(dir, 'yasuragi.json'), 'fixture', 'offline-yasuragi', 'rev-1'],
      { cwd: process.cwd(), timeout: 30000 }), /invalid|incomplete/i);
    await assert.rejects(() => run(process.execPath, [...args, 'yasuragi', join(dir, 'yasuragi.json'), 'operator-live', 'fake-live', 'rev-1'],
      { cwd: process.cwd(), timeout: 30000, env: { ...process.env, KCL_MIGRATION_AUDIT_PUBLIC_KEY: '' } }).then(({ stdout }) => JSON.parse(stdout).releaseEligible),
      /not-releasable/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
