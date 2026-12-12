import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';
import { kclOwnerAdoptionReceiptKey, readKclOwnerAdoption } from '../../src/lib/kclOwnerAdoption.ts';

const sha = value => createHash('sha256').update(value).digest('hex');

test('separate signed owner-adoption receipt is bound to the exact partial report and workspace backup', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl-owner-adoption-'));
  const keys = ['KCL_OWNER_ADOPTION_PUBLIC_KEY', 'KCL_OWNER_ADOPTION_REPORT_SHA', 'KCL_OWNER_ADOPTION_BACKUP_SHA'];
  const old = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const plan = { format: 'kcl.owner-adoption-plan.v1', sourceScope: 'partial-checked-blob-backup',
      originalReportSha: 'a'.repeat(64), workspaceBackupSha: 'b'.repeat(64), shioriSha: 'c'.repeat(64),
      kaoriSha: 'd'.repeat(64), yasuragiSha: 'e'.repeat(64), coverRegistrySha: 'f'.repeat(64),
      v1Sha: '1'.repeat(64), books: 108, poses: 88, images: 73,
      emptyCoverRegistry: true, emptyKaori: true, emptyActivePractices: true };
    const planSha = sha(JSON.stringify(plan));
    const receipt = { format: 'kcl.owner-adoption.v1', plan, planSha,
      signature: sign(null, Buffer.from(planSha), privateKey).toString('base64'), approvedAt: '2026-12-12T10:00:00.000Z' };
    const workspace = fileWorkspace(root);
    const stored = await workspace.create(kclOwnerAdoptionReceiptKey, Buffer.from(JSON.stringify(receipt)));
    process.env.KCL_OWNER_ADOPTION_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
    process.env.KCL_OWNER_ADOPTION_REPORT_SHA = plan.originalReportSha;
    process.env.KCL_OWNER_ADOPTION_BACKUP_SHA = plan.workspaceBackupSha;
    assert.deepEqual(await readKclOwnerAdoption(root), plan);
    process.env.KCL_OWNER_ADOPTION_BACKUP_SHA = '0'.repeat(64);
    assert.equal(await readKclOwnerAdoption(root), null);
    process.env.KCL_OWNER_ADOPTION_BACKUP_SHA = plan.workspaceBackupSha;
    await workspace.cas(kclOwnerAdoptionReceiptKey, stored.sha,
      Buffer.from(JSON.stringify({ ...receipt, plan: { ...plan, books: 109 } })));
    assert.equal(await readKclOwnerAdoption(root), null);
  } finally {
    for (const key of keys) if (old[key] === undefined) delete process.env[key]; else process.env[key] = old[key];
    await rm(root, { recursive: true, force: true });
  }
});
