import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { canonicalKclEvidence, verifyKclMigrationEvidence } from '../../src/lib/kclMigrationEvidence.ts';

const sha = value => createHash('sha256').update(value).digest('hex');
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const fixture = module => ({ module, sourceKind: 'fixture', sourceIdentity: `offline-${module}-fixture`, sourceRevision: 'rev-1',
  exportSha: sha(`export-${module}`), inventorySha: sha(`inventory-${module}`), activeIds: [`${module}-a`, `${module}-b`],
  assetHashes: { [`${module}-image`]: sha(`image-${module}`) } });
const signed = body => ({ format: 'kcl.migration-evidence.v1', body, signature: sign(null, Buffer.from(canonicalKclEvidence(body)), privateKey).toString('base64') });

test('signed offline inventory evidence validates all three modules but fixture remains unreleasable', () => {
  for (const module of ['shiori', 'yasuragi', 'kaori']) {
    const body = fixture(module);
    const result = verifyKclMigrationEvidence(signed(body), body, publicKey.export({ type: 'spki', format: 'pem' }));
    assert.equal(result.module, module);
    assert.equal(result.sourceKind, 'fixture');
    assert.equal(result.releaseEligible, false);
    assert.match(result.receiptSha, /^[a-f0-9]{64}$/);
  }
});

test('tamper, incomplete inventory, wrong module/key and malformed source identity fail closed', () => {
  const body = fixture('yasuragi'); const proof = signed(body);
  const other = generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' });
  assert.throws(() => verifyKclMigrationEvidence(proof, body, other), /signature/i);
  assert.throws(() => verifyKclMigrationEvidence(proof, { ...body, module: 'kaori' }, publicKey.export({ type: 'spki', format: 'pem' })), /module|identity/i);
  assert.throws(() => verifyKclMigrationEvidence(proof, { ...body, activeIds: ['yasuragi-a'] }, publicKey.export({ type: 'spki', format: 'pem' })), /inventory|identity/i);
  assert.throws(() => verifyKclMigrationEvidence(proof, { ...body, assetHashes: {} }, publicKey.export({ type: 'spki', format: 'pem' })), /asset|identity/i);
  assert.throws(() => verifyKclMigrationEvidence({ ...proof, body: { ...body, sourceKind: 'operator-live' } }, body, publicKey.export({ type: 'spki', format: 'pem' })), /identity|signature/i);
  assert.throws(() => verifyKclMigrationEvidence(signed({ ...body, activeIds: ['yasuragi-a', 'yasuragi-a'] }), body, publicKey.export({ type: 'spki', format: 'pem' })), /duplicate/i);
});
