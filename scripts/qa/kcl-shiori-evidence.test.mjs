import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { canonicalKclEvidence } from '../../src/lib/kclMigrationEvidence.ts';
import { deriveShioriEvidenceBody, initializeVerifiedKclShiori, readKclShiori, writeKclShiori } from '../../src/lib/kclShioriStore.ts';
import { publicShioriJson } from '../../src/lib/shioriPrivateState.ts';

const source = JSON.parse(publicShioriJson(JSON.parse(await readFile(new URL('../../data/spirit/library.json', import.meta.url), 'utf8'))));

test('signed Shiori source inventory binds the original base while editorial CAS edits preserve lineage', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl-shiori-evidence-'));
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const previousKey = process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY;
  try {
    process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
    const body = deriveShioriEvidenceBody(source, 'operator-live', 'offline-operator-export', 'revision-1');
    const evidence = { format: 'kcl.migration-evidence.v1', body,
      signature: sign(null, Buffer.from(canonicalKclEvidence(body)), privateKey).toString('base64') };
    const initial = await initializeVerifiedKclShiori(root, source, evidence);
    assert.equal(initial.evidenceVerified, true);
    assert.equal(initial.liveProvenance, true);
    const updated = structuredClone(initial.library);
    updated.books[0].summary_short += ' Editorial update.';
    await writeKclShiori(root, initial, updated);
    const restarted = await readKclShiori(root);
    assert.equal(restarted.evidenceVerified, true);
    assert.equal(restarted.liveProvenance, true);
    assert.notEqual(restarted.sha256, initial.sha256);
    delete process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY;
    const noKey = await readKclShiori(root);
    assert.equal(noKey.evidenceVerified, false);
    assert.equal(noKey.liveProvenance, false);
    process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
    await writeFile(join(root, 'shiori', 'migration-base.json'), '{}');
    await assert.rejects(() => readKclShiori(root), /migration base/i);
  } finally {
    if (previousKey === undefined) delete process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY;
    else process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY = previousKey;
    await rm(root, { recursive: true, force: true });
  }
});

test('Shiori independent inventory signature rejects a changed book', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl-shiori-evidence-bad-'));
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const previousKey = process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY;
  try {
    process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
    const body = deriveShioriEvidenceBody(source, 'operator-live', 'offline-operator-export', 'revision-1');
    const evidence = { format: 'kcl.migration-evidence.v1', body,
      signature: sign(null, Buffer.from(canonicalKclEvidence(body)), privateKey).toString('base64') };
    const changed = structuredClone(source); changed.books[0].title += ' changed';
    await assert.rejects(() => initializeVerifiedKclShiori(root, changed, evidence), /evidence|inventory|identity/i);
    await assert.rejects(() => readKclShiori(root), /not initialized/i);
  } finally {
    if (previousKey === undefined) delete process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY;
    else process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY = previousKey;
    await rm(root, { recursive: true, force: true });
  }
});
