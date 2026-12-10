import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { readEquipmentCatalogue, saveEquipmentCatalogue } from '../../src/lib/kclEquipmentStore.ts';
import { saveKclPoseImageAsset } from '../../src/lib/kclYasuragiImages.ts';
import { resolveKclEquipmentDependencies } from '../../src/lib/kclYasuragiEquipment.ts';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';

test('required equipment projects only verified image bytes and public-safe fields', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-equipment-workspace-'));
  const repo = await mkdtemp(join(tmpdir(), 'kcl01-equipment-repo-'));
  const old = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR };
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    await mkdir(join(repo, 'public/yogi/props'), { recursive: true });
    const legacyStatic = await readFile(join(process.cwd(), 'public/yogi/props/heveder.png'));
    await writeFile(join(repo, 'public/yogi/props/heveder.png'), legacyStatic);
    const bytes = await sharp({ create: { width: 2, height: 2, channels: 4, background: '#eeeeee' } }).png().toBuffer();
    const asset = await saveKclPoseImageAsset(bytes, 'png');
    const initial = await readEquipmentCatalogue(root);
    const candidate = { ...initial.catalogue, records: initial.catalogue.records.map(row => row.key === 'takaró' ? { ...row, imageRef: asset.url } : row) };
    await saveEquipmentCatalogue(root, initial, candidate);
    const result = await resolveKclEquipmentDependencies(['takaró', 'heveder'], repo);
    assert.equal(result.localRecords.takaró.imageUrl, asset.url);
    assert.equal(result.publicRecords.takaró.imageUrl, `/content/yasuragi/equipment/${asset.sha}.png`);
    assert.ok(result.files.some(file => file.path === `public/content/yasuragi/equipment/${asset.sha}.png` && file.bytes.equals(bytes)));
    assert.ok(!JSON.stringify(result.publicRecords).includes('/api/admin/'));
    assert.match(result.semanticHashes.takaró, /^[a-f0-9]{64}$/);
    assert.equal(result.localRecords.heveder.imageUrl, '/yogi/props/heveder.png');
    assert.equal(result.publicRecords.heveder.imageUrl, `/content/yasuragi/equipment/${result.imageHashes.heveder}.png`);
    assert.ok(result.files.some(file => file.path === `public/content/yasuragi/equipment/${result.imageHashes.heveder}.png`));
    await assert.rejects(() => resolveKclEquipmentDependencies(['wrong-key'], repo), /Ismeretlen eszközkulcs/);
    const imageKey = `yasuragi/images/${asset.sha}.png`;
    const store = fileWorkspace(root);
    await store.cas(imageKey, asset.sha, Buffer.from('broken'));
    await assert.rejects(() => resolveKclEquipmentDependencies(['takaró'], repo), /missing or corrupt/i);
    await store.cas(imageKey, (await store.read(imageKey)).sha, bytes);
  } finally {
    if (old.mode === undefined) delete process.env.KCL_LOCAL_MODE; else process.env.KCL_LOCAL_MODE = old.mode;
    if (old.root === undefined) delete process.env.KCL_WORKSPACE_DIR; else process.env.KCL_WORKSPACE_DIR = old.root;
    await rm(root, { recursive: true, force: true }); await rm(repo, { recursive: true, force: true });
  }
});
