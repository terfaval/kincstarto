import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeKaori } from '../../src/features/kaori/lib/store.ts';
import { makeKaoriQAFixture } from '../../src/features/kaori/lib/qaFixture.ts';
import { projectKclKaori } from '../../src/lib/kclKaoriProjection.ts';
import { readRepoKaori } from '../../src/lib/kclKaoriRepo.ts';

test('Kaori local projection is public-only and remains unready without verified inventory', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-kaori-'));
  const previous = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR, token: process.env.KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN };
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root; delete process.env.KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN;
    await initializeKaori();
    const projection = await projectKclKaori(root);
    assert.equal(projection.readyForRelease, false);
    assert.deepEqual(projection.files.map(item => item.path), ['data/content/kaori/catalog.json']);
    assert.deepEqual(Object.keys(JSON.parse(projection.files[0].bytes)), ['teas','ingredients','methods','preparationProfiles']);
  } finally {
    if (previous.mode === undefined) delete process.env.KCL_LOCAL_MODE; else process.env.KCL_LOCAL_MODE = previous.mode;
    if (previous.root === undefined) delete process.env.KCL_WORKSPACE_DIR; else process.env.KCL_WORKSPACE_DIR = previous.root;
    if (previous.token === undefined) delete process.env.KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN; else process.env.KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN = previous.token;
    await rm(root, { recursive: true, force: true });
  }
});

test('repo Kaori reader validates native tea/profile links and refuses editorial fields', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'kcl01-kaori-repo-'));
  try {
    const path = join(repo, 'data/content/kaori/catalog.json');
    await mkdir(join(repo, 'data/content/kaori'), { recursive: true });
    const fixture = makeKaoriQAFixture(2);
    await writeFile(path, JSON.stringify(fixture));
    assert.equal((await readRepoKaori(repo)).teas.length, 2);
    await writeFile(path, JSON.stringify({ ...fixture, editorial: { secret: true } }));
    await assert.rejects(() => readRepoKaori(repo));
    const broken = structuredClone(fixture);
    broken.teas[0].preparationIds = ['missing_profile'];
    await writeFile(path, JSON.stringify(broken));
    await assert.rejects(() => readRepoKaori(repo), /profile link/);
  } finally { await rm(repo, { recursive: true, force: true }); }
});
