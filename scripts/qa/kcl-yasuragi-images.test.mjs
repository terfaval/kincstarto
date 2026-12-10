import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyKclLocalPoseImages, saveKclPoseImageAsset } from '../../src/lib/kclYasuragiImages.ts';
import sharp from 'sharp';

test('only bounded local PNG bytes satisfy a pose image reference', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'kcl01-images-'));
  try {
    await mkdir(join(repo, 'public', 'yogi-images'), { recursive: true });
    const png = await sharp({ create: { width: 1, height: 1, channels: 4, background: '#ffffff' } }).png().toBuffer();
    await writeFile(join(repo, 'public', 'yogi-images', 'a.png'), png);
    await writeFile(join(repo, 'public', 'yogi-images', 'bad.png'), 'not an image');
    await writeFile(join(repo, 'public', 'yogi-images', 'truncated.png'), png.subarray(0, 8));
    const result = await verifyKclLocalPoseImages(repo, [
      { id: 'a', mannequin_angled: { asset_ref: '/yogi-images/a.png' } },
      { id: 'bad', mannequin_angled: { asset_ref: '/yogi-images/bad.png' } },
      { id: 'truncated', mannequin_angled: { asset_ref: '/yogi-images/truncated.png' } },
      { id: 'remote', mannequin_angled: { asset_ref: 'https://public.blob.vercel-storage.com/x.png' } },
    ]);
    assert.deepEqual([...result.verified].sort(), ['a']);
    assert.match(result.hashes.a, /^[a-f0-9]{64}$/);
    const linkedRepo = await mkdtemp(join(tmpdir(), 'kcl01-linked-repo-'));
    try {
      await symlink(join(repo, 'public'), join(linkedRepo, 'public'), 'junction');
      const linked = await verifyKclLocalPoseImages(linkedRepo, [{ id: 'a', mannequin_angled: { asset_ref: '/yogi-images/a.png' } }]);
      assert.equal(linked.verified.has('a'), false);
    } finally { await rm(linkedRepo, { recursive: true, force: true }); }
  } finally { await rm(repo, { recursive: true, force: true }); }
});

test('new pose image stays in the external local workspace until projection', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'kcl01-image-repo-'));
  const root = await mkdtemp(join(tmpdir(), 'kcl01-image-workspace-'));
  const old = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR };
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    const bytes = await sharp({ create: { width: 128, height: 128, channels: 4, background: '#ffffff' } }).png().toBuffer();
    const saved = await saveKclPoseImageAsset(bytes, 'png');
    assert.match(saved.url, /^\/api\/admin\/kcl\/yasuragi\/image\/[a-f0-9]{64}\.png$/);
    assert.deepEqual(await readFile(join(root, 'yasuragi/images', saved.url.split('/').at(-1))), bytes);
    const verified = await verifyKclLocalPoseImages(repo, [{ id: 'local', mannequin_angled: { asset_ref: saved.url } }]);
    assert.deepEqual([...verified.verified], ['local']);
    assert.equal(verified.hashes.local, saved.sha);
    await assert.rejects(() => readFile(join(repo, 'public', saved.url)), /ENOENT/);
  } finally {
    if (old.mode === undefined) delete process.env.KCL_LOCAL_MODE; else process.env.KCL_LOCAL_MODE = old.mode;
    if (old.root === undefined) delete process.env.KCL_WORKSPACE_DIR; else process.env.KCL_WORKSPACE_DIR = old.root;
    await rm(repo, { recursive: true, force: true }); await rm(root, { recursive: true, force: true });
  }
});
