import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';
import { savePrivateYasuragiCover, readPrivateYasuragiCover } from '../../src/features/yasuragi/lib/practice-cover-store.ts';

test('local cover proposal stays in external workspace and survives reread', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-yasuragi-cover-'));
  const old = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR };
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    const bytes = await sharp({ create: { width: 400, height: 240, channels: 4, background: '#ffffff' } }).png().toBuffer();
    const saved = await savePrivateYasuragiCover(bytes);
    assert.match(saved.assetId, /^yc_[a-f0-9]{64}_png$/);
    assert.deepEqual((await fileWorkspace(root).read(`yasuragi/cover-proposals/${saved.assetId}.png`)).bytes, bytes);
    assert.deepEqual(Buffer.from((await readPrivateYasuragiCover(saved.assetId)).bytes), bytes);
    assert.equal((await savePrivateYasuragiCover(bytes)).assetId, saved.assetId);
  } finally {
    if (old.mode === undefined) delete process.env.KCL_LOCAL_MODE; else process.env.KCL_LOCAL_MODE = old.mode;
    if (old.root === undefined) delete process.env.KCL_WORKSPACE_DIR; else process.env.KCL_WORKSPACE_DIR = old.root;
    await rm(root, { recursive: true, force: true });
  }
});
