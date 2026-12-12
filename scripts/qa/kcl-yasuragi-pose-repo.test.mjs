import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { saveKclPoseImageAsset } from '../../src/lib/kclYasuragiImages.ts';
import { projectKclPoseCatalogue, readRepoKclPoseCatalogue } from '../../src/lib/kclYasuragiPoseRepo.ts';
import { getYogiKnowledgeStore } from '../../src/lib/yogiKnowledgeStore.ts';
import { resolveYogiImageUrl } from '../../src/lib/yogiImageUrl.ts';

test('standalone native pose catalogue projects unlinked records and both image slots without release provenance', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl-pose-workspace-'));
  const repo = await mkdtemp(join(tmpdir(), 'kcl-pose-repo-'));
  const old = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR };
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    const bytes = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#fff' } }).png().toBuffer();
    const image = await saveKclPoseImageAsset(bytes, 'png');
    const sample = JSON.parse(await readFile(join(process.cwd(), 'data/yogi/poses.json'), 'utf8'));
    const first = { ...sample[0], mannequin_angled: { ...sample[0].mannequin_angled, asset_ref: image.url, status: 'verified' },
      mannequin_front: { prompt: 'fixture', asset_ref: image.url, status: 'verified' } };
    const second = { ...sample[1], status: 'draft', content_status: 'draft', mannequin_angled: { ...sample[1].mannequin_angled, asset_ref: null, status: 'missing' } };
    const projected = await projectKclPoseCatalogue(repo, [first, second], 'a'.repeat(64));
    assert.equal(projected.poseCount, 1);
    assert.equal(projected.imageCount, 1);
    assert.equal(projected.files.length, 2);
    for (const file of projected.files) {
      const target = join(repo, ...file.path.split('/'));
      await mkdir(dirname(target), { recursive: true }); await writeFile(target, file.bytes);
    }
    const published = await readRepoKclPoseCatalogue(repo);
    assert.equal(published.poses.length, 1);
    assert.equal(published.poses[0].mannequin_front.asset_ref, published.poses[0].mannequin_angled.asset_ref);
    assert.match(published.poses[0].mannequin_angled.asset_ref, /^\/content\/yasuragi\/poses\/[a-f0-9]{64}\.png$/);
    assert.equal(resolveYogiImageUrl(published.poses[0].mannequin_angled.asset_ref), published.poses[0].mannequin_angled.asset_ref);
    const cataloguePath = join(repo, 'data/content/yasuragi/poses.json');
    const publishedBytes = await readFile(cataloguePath);
    await writeFile(cataloguePath, JSON.stringify({ ...JSON.parse(publishedBytes), poses: [...published.poses, second] }));
    await assert.rejects(() => readRepoKclPoseCatalogue(repo), /Unpublished pose/);
    await writeFile(cataloguePath, publishedBytes);
    const priorCwd = process.cwd();
    try {
      delete process.env.KCL_LOCAL_MODE; delete process.env.KCL_WORKSPACE_DIR;
      process.env.KCL_YASURAGI_REPO_READ = '1';
      process.chdir(repo);
      const store = getYogiKnowledgeStore();
      assert.equal((await store.listPoses()).length, 1);
      await assert.rejects(() => store.savePoses([first, second], published.revision), /read-only/);
    } finally {
      process.chdir(priorCwd);
      delete process.env.KCL_YASURAGI_REPO_READ;
      process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    }
    const publicFile = projected.files.find(file => file.path.startsWith('public/'));
    await writeFile(join(repo, ...publicFile.path.split('/')), 'corrupt');
    await assert.rejects(() => readRepoKclPoseCatalogue(repo), /Corrupt public pose image/);
  } finally {
    if (old.mode === undefined) delete process.env.KCL_LOCAL_MODE; else process.env.KCL_LOCAL_MODE = old.mode;
    if (old.root === undefined) delete process.env.KCL_WORKSPACE_DIR; else process.env.KCL_WORKSPACE_DIR = old.root;
    await rm(root, { recursive: true, force: true }); await rm(repo, { recursive: true, force: true });
  }
});
