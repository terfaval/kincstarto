import { createPrivateKey, sign } from 'node:crypto';
import { assertKclEvidenceBody, canonicalKclEvidence } from '../src/lib/kclMigrationEvidence.ts';

/** Pure signature operation; source authorization remains in the separate CLI audit. */
export function signKclMigrationBody(body, privateKeyPem) {
  assertKclEvidenceBody(body);
  const key = createPrivateKey(privateKeyPem);
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Audit key must be Ed25519');
  return { format: 'kcl.migration-evidence.v1', body,
    signature: sign(null, Buffer.from(canonicalKclEvidence(body)), key).toString('base64') };
}
