import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync, sign } from 'node:crypto';
import sharp from 'sharp';
import { publicShioriJson } from '../../src/lib/shioriPrivateState.ts';
import { readKclShiori } from '../../src/lib/kclShioriStore.ts';
import { projectKclShiori } from '../../src/lib/kclShioriProjection.ts';
import { readKclV1Migration, projectKclYasuragiV1 } from '../../src/lib/kclYasuragiV1.ts';
import { makeKaoriQAFixture } from '../../src/features/kaori/lib/qaFixture.ts';
import { projectKclKaori } from '../../src/lib/kclKaoriProjection.ts';
import { RELEASE_FORMAT } from '../../src/features/yasuragi/lib/practice-release-core.ts';
import { planKclMigration } from '../../src/lib/kclMigrationPlan.ts';
import { canonicalKclEvidence } from '../../src/lib/kclMigrationEvidence.ts';
import { approvedKclMigrationImport } from '../../src/lib/kclMigrationApproval.ts';

const run = promisify(execFile);
const args = ['--experimental-strip-types', '--import', './scripts/qa/kaori-ts-import-hook.mjs',
  '--experimental-loader', './scripts/qa/shiori-cover-test-loader.mjs', 'scripts/kcl-migration-inventory.mjs'];
function nativeKaori() {
  const fixture = makeKaoriQAFixture(2);
  const meta = { revision: 1, editorialStatus: 'approved', sourceRefs: [], requiresExpertReview: false };
  const groups = {
    ingredients: fixture.ingredients.map(({ gramsPerLevelTeaspoon, ...row }) => ({ ...row, ...meta, identityVerified: true })),
    methods: fixture.methods.map(row => ({ ...row, ...meta, riskClass: 'standard' })),
    teas: fixture.teas.map(({ visual, ...row }) => ({ ...row, ...meta })),
    preparationProfiles: fixture.preparationProfiles.map(row => ({ ...row, ...meta })),
  };
  return { format: 'kaori.catalog.v1', editorial: structuredClone(groups), published: groups, releases: [] };
}
test('offline CLI exports validated read-only inventory bodies for Shiori, Kaori and Yasuragi', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kcl-inventory-cli-'));
  try {
    const workspaceRoot = join(dir, 'workspace');
    await mkdir(workspaceRoot);
    const shiori = JSON.parse(await readFile('data/spirit/library.json', 'utf8'));
    await writeFile(join(dir, 'shiori.json'), JSON.stringify({ format: 'kcl.shiori.cover-export.v1',
      library: JSON.parse(publicShioriJson(shiori)), registry: { version: 1, revisions: {}, activeRevisionByBook: {}, receipts: {} }, objectFiles: {} }));
    const privateShiori = structuredClone(shiori);
    privateShiori.books[0].notes = 'PRIVATE_FIXTURE_NOTE_MUST_NOT_LEAK';
    await writeFile(join(dir, 'shiori-private.json'), JSON.stringify(privateShiori));
    await assert.rejects(() => run(process.execPath,
      [...args, 'shiori', join(dir, 'shiori-private.json'), 'fixture', 'offline-shiori', 'rev-1'],
      { cwd: process.cwd(), timeout: 30000 }), error => {
      assert.equal(error.stdout, '');
      assert.doesNotMatch(error.stderr, /PRIVATE_FIXTURE_NOTE_MUST_NOT_LEAK/);
      return true;
    });
    await writeFile(join(dir, 'malformed-private.json'), 'PRIVATE_MALFORMED_SOURCE_MUST_NOT_LEAK');
    await assert.rejects(() => run(process.execPath,
      [...args, 'shiori', join(dir, 'malformed-private.json'), 'fixture', 'offline-shiori', 'rev-1'],
      { cwd: process.cwd(), timeout: 30000 }), error => {
      assert.equal(error.stdout, '');
      assert.doesNotMatch(error.stderr, /PRIVATE_MALFORMED_SOURCE_MUST_NOT_LEAK/);
      return true;
    });
    await writeFile(join(dir, 'kaori.json'), JSON.stringify(nativeKaori()));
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
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const auditKey = publicKey.export({ type: 'spki', format: 'pem' });
    for (const [module, expectedCount] of [['shiori', shiori.books.length], ['kaori', 10], ['yasuragi', 1]]) {
      const { stdout } = await run(process.execPath, [...args, module, join(dir, `${module}.json`), 'fixture', `offline-${module}`, 'rev-1'], { cwd: process.cwd(), timeout: 30000 });
      const result = JSON.parse(stdout);
      const inventoryPath = join(dir, `${module}-inventory.json`);
      await writeFile(inventoryPath, stdout);
      assert.equal(result.format, 'kcl.migration-inventory.v1');
      assert.equal(result.body.module, module);
      assert.equal(result.body.sourceKind, 'fixture');
      assert.equal(result.body.activeIds.length, expectedCount);
      assert.equal(Object.keys(result.records).length, module === 'kaori' ? 8 : module === 'shiori' ? 6 : 1);
      assert.deepEqual(planKclMigration(result, result).records, { added: [], changed: [], removed: [] });
      const firstImport = planKclMigration(result);
      assert.equal(firstImport.records.added.length, module === 'shiori' ? shiori.books.length + (shiori.paths?.length ?? 0) + (shiori.thematic_pills?.length ?? 0) + Object.keys(shiori.tag_labels ?? {}).length : module === 'kaori' ? 20 : expectedCount);
      assert.equal(firstImport.releaseEligible, false);
      const liveBody = { ...result.body, sourceKind: 'operator-live' };
      const signed = { format: 'kcl.migration-evidence.v1', body: liveBody,
        signature: sign(null, Buffer.from(canonicalKclEvidence(liveBody)), privateKey).toString('base64') };
      const evidencePath = join(dir, `${module}-evidence.json`);
      await writeFile(evidencePath, JSON.stringify(signed));
      const liveArgs = [...args, module, join(dir, `${module}.json`), 'operator-live', `offline-${module}`, 'rev-1', evidencePath];
      const verified = JSON.parse((await run(process.execPath, liveArgs, { cwd: process.cwd(), timeout: 30000,
        env: { ...process.env, KCL_MIGRATION_AUDIT_PUBLIC_KEY: auditKey } })).stdout);
      assert.equal(verified.body.sourceKind, 'operator-live');
      assert.equal(verified.releaseEligible, false);
      assert.deepEqual(planKclMigration(verified, result).records, { added: [], changed: [], removed: [] });
      const operatorArgs = [...args.slice(0, -1), 'scripts/kcl-migration-operator.mjs'];
      const operatorEnv = { ...process.env, NODE_ENV: 'development', KCL_LOCAL_MODE: '1',
        KCL_WORKSPACE_DIR: workspaceRoot, KCL_MIGRATION_AUDIT_PUBLIC_KEY: auditKey };
      if (module === 'shiori') await assert.rejects(() => run(process.execPath,
        [...operatorArgs, 'inspect', module, join(dir, 'malformed-private.json'), evidencePath],
        { cwd: process.cwd(), timeout: 30000, env: operatorEnv }), error => {
        assert.equal(error.stdout, '');
        assert.doesNotMatch(error.stderr, /PRIVATE_MALFORMED_SOURCE_MUST_NOT_LEAK/);
        return true;
      });
      const inspect = JSON.parse((await run(process.execPath,
        [...operatorArgs, 'inspect', module, join(dir, `${module}.json`), evidencePath],
        { cwd: process.cwd(), timeout: 30000, env: operatorEnv })).stdout);
      assert.equal(inspect.releaseEligible, false);
      assert.match(inspect.receiptSha, /^[a-f0-9]{64}$/);
      const importArgs = [...operatorArgs, 'import', module, join(dir, `${module}.json`), evidencePath];
      if (module === 'shiori') {
        const occupiedRoot = join(dir, 'occupied-shiori-workspace');
        const preexisting = join(occupiedRoot, 'private', 'spirit', 'cover-studio', 'v1', 'nested', 'editorial.json');
        await mkdir(join(occupiedRoot, 'private', 'spirit', 'cover-studio', 'v1', 'nested'), { recursive: true });
        await writeFile(preexisting, 'keep-editorial-work');
        const occupiedBackup = join(dir, 'occupied-shiori-backup');
        await assert.rejects(() => run(process.execPath, [...importArgs, inspect.receiptSha, occupiedBackup],
          { cwd: process.cwd(), timeout: 30000, env: { ...operatorEnv, KCL_WORKSPACE_DIR: occupiedRoot } }), /existing local content/i);
        assert.equal(await readFile(preexisting, 'utf8'), 'keep-editorial-work');
        await assert.rejects(() => readFile(join(occupiedBackup, 'manifest.json')));
      }
      await assert.rejects(() => run(process.execPath, [...importArgs, '0'.repeat(64), join(dir, `${module}-bad-backup`)],
        { cwd: process.cwd(), timeout: 30000, env: operatorEnv }), /approved receipt SHA mismatch/i);
      assert.equal(await approvedKclMigrationImport(workspaceRoot, module, inspect.receiptSha, liveBody.exportSha), false);
      const imported = JSON.parse((await run(process.execPath,
        [...importArgs, inspect.receiptSha, join(dir, `${module}-backup`)],
        { cwd: process.cwd(), timeout: 30000, env: operatorEnv })).stdout);
      assert.equal(imported.imported, true);
      if (module === 'shiori') {
        const previousKey = process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY;
        const previousSource = process.env.KCL_SHIORI_TRUSTED_SOURCE_ID;
        try {
          process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY = auditKey;
          delete process.env.KCL_SHIORI_TRUSTED_SOURCE_ID;
          assert.equal((await readKclShiori(workspaceRoot)).fullInventoryVerified, true);
          assert.equal((await projectKclShiori(workspaceRoot)).readyForRelease, false);
        } finally {
          if (previousKey === undefined) delete process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY;
          else process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY = previousKey;
          if (previousSource === undefined) delete process.env.KCL_SHIORI_TRUSTED_SOURCE_ID;
          else process.env.KCL_SHIORI_TRUSTED_SOURCE_ID = previousSource;
        }
      }
      if (module === 'yasuragi') {
        const previous = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR,
          key: process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY };
        try {
          process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = workspaceRoot;
          process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY = auditKey;
          const restarted = await readKclV1Migration();
          assert.equal(restarted.liveProvenance, true);
          assert.equal(restarted.evidenceReceiptSha, inspect.receiptSha);
          assert.equal((await projectKclYasuragiV1()).readyForRelease, false);
        } finally {
          for (const [name, value] of Object.entries({ KCL_LOCAL_MODE: previous.mode, KCL_WORKSPACE_DIR: previous.root,
            KCL_MIGRATION_AUDIT_PUBLIC_KEY: previous.key })) {
            if (value === undefined) delete process.env[name]; else process.env[name] = value;
          }
        }
      }
      assert.equal(await approvedKclMigrationImport(workspaceRoot, module, inspect.receiptSha, liveBody.exportSha), true);
      assert.equal(await approvedKclMigrationImport(workspaceRoot, module, inspect.receiptSha, '0'.repeat(64)), false);
      if (module === 'kaori') {
        const previous = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR,
          key: process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY, source: process.env.KCL_KAORI_TRUSTED_SOURCE_ID };
        try {
          process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = workspaceRoot;
          process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY = auditKey;
          delete process.env.KCL_KAORI_TRUSTED_SOURCE_ID;
          const candidate = await projectKclKaori(workspaceRoot);
          assert.equal(candidate.counts.teas, 2);
          assert.equal(candidate.readyForRelease, false);
          assert.match(candidate.releaseBlockers.join(' '), /forrásazonossága/i);
        } finally {
          for (const [name, value] of Object.entries({ KCL_LOCAL_MODE: previous.mode, KCL_WORKSPACE_DIR: previous.root,
            KCL_MIGRATION_AUDIT_PUBLIC_KEY: previous.key, KCL_KAORI_TRUSTED_SOURCE_ID: previous.source })) {
            if (value === undefined) delete process.env[name]; else process.env[name] = value;
          }
        }
      }
      await assert.rejects(() => run(process.execPath,
        [...importArgs, inspect.receiptSha, join(dir, `${module}-second-backup`)],
        { cwd: process.cwd(), timeout: 30000, env: operatorEnv }), /existing local content/i);
      await assert.rejects(() => run(process.execPath, [...liveArgs.slice(0, -2), 'rev-2', evidencePath],
        { cwd: process.cwd(), timeout: 30000, env: { ...process.env, KCL_MIGRATION_AUDIT_PUBLIC_KEY: auditKey } }), /invalid|incomplete/i);
      const planArgs = args.slice(0, -1).concat('scripts/kcl-migration-plan.mjs');
      const dry = JSON.parse((await run(process.execPath, [...planArgs, inventoryPath, inventoryPath],
        { cwd: process.cwd(), timeout: 30000 })).stdout);
      assert.deepEqual(dry.records, { added: [], changed: [], removed: [] });
      assert.equal(dry.releaseEligible, false);
      await writeFile(join(dir, 'tampered-inventory.json'), JSON.stringify({ ...result,
        body: { ...result.body, inventorySha: '0'.repeat(64) } }));
      await assert.rejects(() => run(process.execPath, [...planArgs, join(dir, 'tampered-inventory.json')],
        { cwd: process.cwd(), timeout: 30000 }), /invalid|inconsistent/i);
    }
    await assert.rejects(() => run(process.execPath, [...args, 'shiori', join(dir, 'shiori.json'), 'fixture', 'bad\nidentity', 'rev-1'],
      { cwd: process.cwd(), timeout: 30000 }), /invalid|incomplete/i);
    const unsafe = JSON.parse(await readFile(join(dir, 'yasuragi.json'), 'utf8'));
    unsafe.imageFiles[ref] = '../outside.png';
    await writeFile(join(dir, 'yasuragi.json'), JSON.stringify(unsafe));
    await assert.rejects(() => run(process.execPath, [...args, 'yasuragi', join(dir, 'yasuragi.json'), 'fixture', 'offline-yasuragi', 'rev-1'],
      { cwd: process.cwd(), timeout: 30000 }), /invalid|incomplete/i);
    unsafe.imageFiles[ref] = 'pose.png';
    unsafe.expectedActiveIds = ['legacy_fixture', 'legacy_fixture'];
    await writeFile(join(dir, 'yasuragi.json'), JSON.stringify(unsafe));
    await assert.rejects(() => run(process.execPath, [...args, 'yasuragi', join(dir, 'yasuragi.json'), 'fixture', 'offline-yasuragi', 'rev-1'],
      { cwd: process.cwd(), timeout: 30000 }), /invalid|incomplete/i);
    await assert.rejects(() => run(process.execPath, [...args, 'yasuragi', join(dir, 'yasuragi.json'), 'operator-live', 'fake-live', 'rev-1'],
      { cwd: process.cwd(), timeout: 30000, env: { ...process.env, KCL_MIGRATION_AUDIT_PUBLIC_KEY: '' } }).then(({ stdout }) => JSON.parse(stdout).releaseEligible),
      /signed operator export/i);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
