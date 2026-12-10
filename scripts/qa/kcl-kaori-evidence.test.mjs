import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { canonicalKclEvidence } from '../../src/lib/kclMigrationEvidence.ts';
import { deriveKaoriEvidenceBody, initializeVerifiedKaori, readKaori, writeKaori } from '../../src/features/kaori/lib/store.ts';
import { makeKaoriQAFixture } from '../../src/features/kaori/lib/qaFixture.ts';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';

function nativeFixture() {
  const f = makeKaoriQAFixture(2);
  const meta = { revision: 1, editorialStatus: 'approved', sourceRefs: [], requiresExpertReview: false };
  const groups = {
    ingredients: f.ingredients.map(({ gramsPerLevelTeaspoon, ...row }) => ({ ...row, ...meta, identityVerified: true })),
    methods: f.methods.map(row => ({ ...row, ...meta, riskClass: 'standard' })),
    teas: f.teas.map(({ visual, ...row }) => ({ ...row, ...meta })),
    preparationProfiles: f.preparationProfiles.map(row => ({ ...row, ...meta })),
  };
  return { format: 'kaori.catalog.v1', editorial: structuredClone(groups), published: groups, releases: [] };
}

test('signed Kaori native catalogue baseline survives a local CAS release', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl-kaori-evidence-'));
  const before = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR,
    key: process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY };
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
    const source = nativeFixture();
    const body = deriveKaoriEvidenceBody(source, 'operator-live', 'offline-operator-export', 'revision-1');
    const evidence = { format: 'kcl.migration-evidence.v1', body,
      signature: sign(null, Buffer.from(canonicalKclEvidence(body)), privateKey).toString('base64') };
    const initial = await initializeVerifiedKaori(source, evidence);
    assert.equal(initial.evidenceVerified, true);
    assert.equal(initial.liveProvenance, true);
    assert.equal(initial.catalog.migrationBaseSha, initial.migrationBaseSha);
    assert.deepEqual(initial.catalog.published.teas.map(row => row.id), ['tea_qa_01', 'tea_qa_02']);
    assert.equal(body.activeIds.length, 2 + 2 + 3 + 3);
    await writeKaori(initial, structuredClone(initial.catalog), { fixture: 1 });
    const after = await readKaori();
    assert.equal(after.evidenceVerified, true);
    assert.equal(after.liveProvenance, true);
    assert.equal(after.catalog.releases.at(-1)?.migrationBaseSha, initial.migrationBaseSha);
    delete process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY;
    assert.equal((await readKaori()).liveProvenance, false);
    process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
    const workspace = fileWorkspace(root);
    const stored = await workspace.read('kaori/catalog.v1.json');
    const unmarked = JSON.parse(stored.bytes.toString('utf8'));
    delete unmarked.migrationBaseSha;
    await workspace.cas('kaori/catalog.v1.json', stored.sha, Buffer.from(`${JSON.stringify(unmarked)}\n`));
    assert.equal((await readKaori()).liveProvenance, false);
  } finally {
    for (const [field, value] of Object.entries({ KCL_LOCAL_MODE: before.mode, KCL_WORKSPACE_DIR: before.root,
      KCL_MIGRATION_AUDIT_PUBLIC_KEY: before.key })) {
      if (value === undefined) delete process.env[field]; else process.env[field] = value;
    }
    await rm(root, { recursive: true, force: true });
  }
});

test('Kaori changed native export is rejected before the workspace is initialized', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl-kaori-evidence-bad-'));
  const before = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR,
    key: process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY };
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    process.env.KCL_MIGRATION_AUDIT_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
    const source = nativeFixture();
    const body = deriveKaoriEvidenceBody(source, 'operator-live', 'offline-operator-export', 'revision-1');
    const evidence = { format: 'kcl.migration-evidence.v1', body,
      signature: sign(null, Buffer.from(canonicalKclEvidence(body)), privateKey).toString('base64') };
    const changed = structuredClone(source); changed.editorial.ingredients.push({ id: 'invalid' });
    await assert.rejects(() => initializeVerifiedKaori(changed, evidence));
    await assert.rejects(() => readKaori(), /inicializálva/i);
  } finally {
    for (const [field, value] of Object.entries({ KCL_LOCAL_MODE: before.mode, KCL_WORKSPACE_DIR: before.root,
      KCL_MIGRATION_AUDIT_PUBLIC_KEY: before.key })) {
      if (value === undefined) delete process.env[field]; else process.env[field] = value;
    }
    await rm(root, { recursive: true, force: true });
  }
});
