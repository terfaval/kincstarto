import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync, sign } from 'node:crypto';
import sharp from 'sharp';
import { publicShioriJson } from '../../src/lib/shioriPrivateState.ts';
import { shioriCoverRecordInventory, shioriFullMigrationInventory } from '../../src/lib/kclShioriCoverInventory.ts';
import { canonicalKclEvidence } from '../../src/lib/kclMigrationEvidence.ts';
import { planKclMigration } from '../../src/lib/kclMigrationPlan.ts';
import { initializeVerifiedKclShioriFull, readKclShiori } from '../../src/lib/kclShioriStore.ts';
import { projectKclShiori } from '../../src/lib/kclShioriProjection.ts';
import { PREFIX, REGISTRY_PATH, STYLE_VERSION, sha256, revisionId, coverVisibilitySha } from '../../src/features/shiori/covers/core.ts';
import { createStartup } from '../../src/features/shiori/covers/workflow.ts';

test('native Shiori cover inventory binds active revision, historical ledger and every image byte', async () => {
  const library = JSON.parse(publicShioriJson(JSON.parse(await readFile('data/spirit/library.json', 'utf8'))));
  const objects = {};
  const store = {
    async read(path) { const bytes = objects[path]; return bytes ? { bytes, etag: `"${sha256(bytes)}"` } : null; },
    async create(path, bytes) { if (objects[path]) throw new Error('exists'); objects[path] = Buffer.from(bytes); return this.read(path); },
    async cas() { throw new Error('read-only test'); },
  };
  objects[REGISTRY_PATH] = Buffer.from(JSON.stringify({ version: 1, revisions: {}, activeRevisionByBook: {}, receipts: {} }));
  const selected = library.books[0].id;
  const startup = await createStartup(store, { library, sha256: sha256(publicShioriJson(library)), schemaCompatible: true },
    [{ bookId: selected, preferredLayout: 'B', preferredPalette: 'deep_petrol_gold', visualBrief: 'Test' }], STYLE_VERSION, true);
  const slot = startup.startup.books[0];
  const png = await sharp({ create: { width: 128, height: 128, channels: 4, background: '#ffffff' } }).png().toBuffer();
  const webp = await sharp(png).webp().toBuffer();
  const pngSha = sha256(png), webpSha = sha256(webp);
  const immutable = { bookId: selected, artworkSha: pngSha, coverInputSha: slot.coverInputSha,
    displaySha: sha256(Buffer.from(JSON.stringify(slot.display))), visibilitySha: coverVisibilitySha(slot.book, slot.display),
    layout: 'B', palette: 'deep_petrol_gold', styleVersion: STYLE_VERSION, rendererVersion: 'test-v1' };
  // The native display hash uses canonical JSON, so use the same exported helper.
  const { displaySha } = await import('../../src/features/shiori/covers/core.ts');
  immutable.displaySha = displaySha(slot.display);
  const id = revisionId(immutable);
  const registry = { version: 1, revisions: { [id]: { ...immutable, revisionId: id, status: 'active',
    parentRevision: null, sourceExportId: startup.startup.exportId, createdAt: new Date().toISOString(),
    assets: { master: pngSha, composed: pngSha, preview: webpSha, thumbnail: webpSha } } },
    activeRevisionByBook: { [selected]: id }, receipts: {} };
  objects[`${PREFIX}assets/master/${pngSha}.png`] = png;
  objects[`${PREFIX}assets/composed/${pngSha}.png`] = png;
  objects[`${PREFIX}assets/preview/${webpSha}.webp`] = webp;
  objects[`${PREFIX}assets/thumbnail/${webpSha}.webp`] = webp;
  delete objects[REGISTRY_PATH];
  const inventory = await shioriCoverRecordInventory(library, registry, objects);
  assert.deepEqual(inventory.activeByBook, { [selected]: id });
  assert.equal(inventory.revisions.length, 1);
  assert.equal(inventory.ledgers.length, 1);
  assert.equal(Object.keys(inventory.assetHashes).length, 4);
  const missingAsset = { ...objects }; delete missingAsset[`${PREFIX}assets/thumbnail/${webpSha}.webp`];
  await assert.rejects(() => shioriCoverRecordInventory(library, registry, missingAsset), /missing|corrupt/i);
  const missingLedger = { ...objects }; delete missingLedger[`${PREFIX}exports/${startup.startup.exportId}.json`];
  await assert.rejects(() => shioriCoverRecordInventory(library, registry, missingLedger), /ledger|export/i);
  const changedEdition = structuredClone(library); changedEdition.books[0].isbn = 'changed';
  await assert.rejects(() => shioriCoverRecordInventory(changedEdition, registry, objects), /compatibility/i);
  const dir = await mkdtemp(join(tmpdir(), 'kcl-shiori-cover-audit-'));
  try {
    const objectFiles = {};
    let index = 0;
    for (const [logical, bytes] of Object.entries(objects)) {
      const name = `object-${index++}.bin`;
      objectFiles[logical] = name;
      await writeFile(join(dir, name), bytes);
    }
    const bundlePath = join(dir, 'bundle.json');
    await writeFile(bundlePath, JSON.stringify({ format: 'kcl.shiori.cover-export.v1', library, registry, objectFiles }));
    const run = promisify(execFile);
    const cli = ['--experimental-strip-types', '--import', './scripts/qa/kaori-ts-import-hook.mjs',
      '--experimental-loader', './scripts/qa/shiori-cover-test-loader.mjs', 'scripts/kcl-shiori-cover-inventory.mjs'];
    const report = JSON.parse((await run(process.execPath, [...cli, bundlePath], { cwd: process.cwd(), timeout: 30000 })).stdout);
    assert.equal(report.releaseEligible, false);
    assert.deepEqual(report.activeByBook, inventory.activeByBook);
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const full = shioriFullMigrationInventory(library, inventory, 'operator-live', 'trusted-shiori', 'revision-1');
    const evidence = { format: 'kcl.migration-evidence.v1', body: full.body,
      signature: sign(null, Buffer.from(canonicalKclEvidence(full.body)), privateKey).toString('base64') };
    const evidencePath = join(dir, 'evidence.json');
    await writeFile(evidencePath, JSON.stringify(evidence));
    const env = { ...process.env, KCL_MIGRATION_AUDIT_PUBLIC_KEY: publicKey.export({ type: 'spki', format: 'pem' }) };
    const signedReport = JSON.parse((await run(process.execPath, [...cli, bundlePath, evidencePath],
      { cwd: process.cwd(), timeout: 30000, env })).stdout);
    assert.equal(signedReport.releaseEligible, false);
    assert.equal(signedReport.records.coverRevisions.length, 1);
    assert.deepEqual(planKclMigration(signedReport, signedReport).records, { added: [], changed: [], removed: [] });
    const root = await mkdtemp(join(tmpdir(), 'kcl-shiori-full-import-'));
    const oldKey = process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY;
    const oldSource = process.env.KCL_SHIORI_TRUSTED_SOURCE_ID;
    try {
      process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY = env.KCL_MIGRATION_AUDIT_PUBLIC_KEY;
      delete process.env.KCL_SHIORI_TRUSTED_SOURCE_ID;
      const saved = await initializeVerifiedKclShioriFull(root, library, registry, objects, evidence);
      assert.equal(saved.fullInventoryVerified, true);
      assert.equal((await projectKclShiori(root)).covers.length, 1);
      assert.equal((await projectKclShiori(root)).readyForRelease, false);
      await writeFile(join(root, 'private', ...`${PREFIX}assets/master/${pngSha}.png`.split('/')), Buffer.from('tampered'));
      await assert.rejects(() => readKclShiori(root), /cover asset|corrupt|missing/i);
    } finally {
      if (oldKey === undefined) delete process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY;
      else process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY = oldKey;
      if (oldSource === undefined) delete process.env.KCL_SHIORI_TRUSTED_SOURCE_ID;
      else process.env.KCL_SHIORI_TRUSTED_SOURCE_ID = oldSource;
      await rm(root, { recursive: true, force: true });
    }
    await writeFile(evidencePath, JSON.stringify({ ...evidence, body: { ...evidence.body, sourceRevision: 'stale' } }));
    await assert.rejects(() => run(process.execPath, [...cli, bundlePath, evidencePath],
      { cwd: process.cwd(), timeout: 30000, env }), /rejected/i);
    objectFiles[`${PREFIX}assets/master/${pngSha}.png`] = '../outside.png';
    await writeFile(bundlePath, JSON.stringify({ format: 'kcl.shiori.cover-export.v1', library, registry, objectFiles }));
    await assert.rejects(() => run(process.execPath, [...cli, bundlePath], { cwd: process.cwd(), timeout: 30000 }), /rejected/i);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
