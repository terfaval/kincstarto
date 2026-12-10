import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeKaori, readKaori, writeKaori, readKaoriBackup, restoreKaori, KaoriStoreConflict } from '../../src/features/kaori/lib/store.ts';

test('Kaori native catalogue uses external local CAS, restart, backup and restore without Blob tokens', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-kaori-'));
  const previous = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR, kaoriToken: process.env.KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN };
  try {
    process.env.KCL_LOCAL_MODE = '1';
    process.env.KCL_WORKSPACE_DIR = root;
    delete process.env.KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN;
    const initial = await initializeKaori();
    assert.deepEqual((await readKaori()).catalog, initial.catalog);
    const saved = await writeKaori(initial, initial.catalog, { fixture: 1 });
    assert.equal((await readKaori()).catalog.releases.length, 1);
    assert.deepEqual(await readKaoriBackup(saved.backupPath), initial.catalog);
    await assert.rejects(() => writeKaori(initial, initial.catalog, {}), KaoriStoreConflict);
    const restored = await restoreKaori(await readKaori(), saved.backupPath);
    assert.equal((await readKaori()).catalog.releases.at(-1).id, restored.releaseId);
  } finally {
    if (previous.mode === undefined) delete process.env.KCL_LOCAL_MODE; else process.env.KCL_LOCAL_MODE = previous.mode;
    if (previous.root === undefined) delete process.env.KCL_WORKSPACE_DIR; else process.env.KCL_WORKSPACE_DIR = previous.root;
    if (previous.kaoriToken === undefined) delete process.env.KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN; else process.env.KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN = previous.kaoriToken;
    await rm(root, { recursive: true, force: true });
  }
});
