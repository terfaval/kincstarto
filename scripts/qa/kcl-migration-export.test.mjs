import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { generateKeyPairSync } from 'node:crypto';
import { exportKclMigrationBundle } from '../kcl-migration-export.mjs';
import { signKclMigrationBody } from '../kcl-migration-sign-core.mjs';
import { makeKaoriQAFixture } from '../../src/features/kaori/lib/qaFixture.ts';
import { seedEquipmentCatalogue } from '../../src/lib/kclEquipmentCore.ts';
import { publicShioriJson } from '../../src/lib/shioriPrivateState.ts';
import { planKclMigration } from '../../src/lib/kclMigrationPlan.ts';
import { verifyKclMigrationEvidence } from '../../src/lib/kclMigrationEvidence.ts';

const run = promisify(execFile);
const runtime = ['--experimental-strip-types', '--import', './scripts/qa/kaori-ts-import-hook.mjs',
  '--experimental-loader', './scripts/qa/shiori-cover-test-loader.mjs'];
function nativeKaori() {
  const fixture = makeKaoriQAFixture(1);
  const meta = { revision: 1, editorialStatus: 'approved', sourceRefs: [], requiresExpertReview: false };
  const groups = {
    ingredients: fixture.ingredients.map(({ gramsPerLevelTeaspoon, ...row }) => ({ ...row, ...meta, identityVerified: true })),
    methods: fixture.methods.map(row => ({ ...row, ...meta, riskClass: 'standard' })),
    teas: fixture.teas.map(({ visual, ...row }) => ({ ...row, ...meta })),
    preparationProfiles: fixture.preparationProfiles.map(row => ({ ...row, ...meta })),
  };
  return { format: 'kaori.catalog.v1', editorial: structuredClone(groups), published: groups, releases: [] };
}

test('isolated provider exports all three native bundles; independent audit, plan and fixture gates hold', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kcl-source-export-'));
  try {
    const shiori = JSON.parse(publicShioriJson(JSON.parse(await readFile('data/spirit/library.json', 'utf8'))));
    const snapshots = {
      shiori: { source: { format: 'kcl.shiori.cover-export.v1', library: shiori,
        registry: { version: 1, revisions: {}, activeRevisionByBook: {}, receipts: {} } }, objects: {} },
      kaori: { source: nativeKaori(), objects: {} },
      yasuragi: { source: { format: 'kcl.yasuragi.full-source.v1',
        v1: { releases: [], expectedActiveIds: [] }, v2: { drafts: [], accepted: [], expectedActiveIds: [],
          poses: [], equipment: seedEquipmentCatalogue() } }, objects: {} },
    };
    for (const module of Object.keys(snapshots)) {
      let verified = 0;
      const provider = { read: async name => {
        assert.equal(name, module);
        return { ...snapshots[module], verify: async () => { verified++; } };
      } };
      const path = join(dir, module);
      const result = await exportKclMigrationBundle(provider, module, path, 'fixture', `offline-${module}`, 'rev-1');
      assert.equal(verified, 1);
      assert.equal(result.inventory.releaseEligible, false);
      const { privateKey, publicKey } = generateKeyPairSync('ed25519');
      const fixtureProof = signKclMigrationBody(result.inventory.body,
        privateKey.export({ type: 'pkcs8', format: 'pem' }));
      assert.equal(verifyKclMigrationEvidence(fixtureProof, result.inventory.body,
        publicKey.export({ type: 'spki', format: 'pem' })).releaseEligible, false);
      assert.equal(planKclMigration(result.inventory).releaseEligible, false);
      assert.deepEqual(planKclMigration(result.inventory, result.inventory).records, { added: [], changed: [], removed: [] });
      const evidencePath = join(dir, `${module}-evidence.json`);
      await assert.rejects(() => run(process.execPath, [...runtime, 'scripts/kcl-migration-sign.mjs', module,
        result.sourcePath, `reviewed-${module}`, 'rev-1', join(dir, 'unused-key.pem'), evidencePath],
      { cwd: process.cwd(), timeout: 30000, env: { ...process.env,
        KCL_MIGRATION_AUDIT_ACK: 'INDEPENDENT_SOURCE_REVIEW' } }));
      await assert.rejects(() => readFile(evidencePath));
      await assert.rejects(() => exportKclMigrationBundle(provider, module, path, 'fixture', `offline-${module}`, 'rev-1'));
    }
    const bad = { read: async () => ({ ...snapshots.kaori, verify: async () => { throw new Error('source changed'); } }) };
    await assert.rejects(() => exportKclMigrationBundle(bad, 'kaori', join(dir, 'changed'), 'fixture', 'offline-kaori', 'rev-1'));
    await assert.rejects(() => readFile(join(dir, 'changed', 'source.json')));
  } finally { await rm(dir, { recursive: true, force: true }); }
});
