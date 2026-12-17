import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { readKclPublishedYasuragiSnapshot, kclPublishedYasuragiVerifier } from '../../src/lib/kclHybridPublishedYasuragi.ts';

test('real published Yasuragi snapshot preserves native release and media identities', async () => {
  const source = await readKclPublishedYasuragiSnapshot();
  const catalog = JSON.parse(await readFile('data/content/yasuragi/catalog.json', 'utf8'));
  const poses = JSON.parse(await readFile('data/content/yasuragi/poses.json', 'utf8'));
  const practice = source.records.find(row => row.identity.contentType === 'practice-v2');
  assert.ok(practice);
  assert.equal(practice.releaseId, catalog.practices.find(row => row.practiceId === practice.identity.contentId).releaseId);
  assert.ok(practice.dependencies.some(dep => dep.target.contentType === 'cover'));
  assert.ok(practice.dependencies.some(dep => dep.target.contentType === 'asana'));
  assert.ok(practice.dependencies.some(dep => dep.target.contentType === 'equipment'));
  assert.ok(source.records.filter(row => row.identity.contentType === 'asana').every(row => row.releaseId === poses.sourceSha));
  assert.ok(source.records.some(row => row.identity.contentType === 'cover' && row.assets.length === 1));
  assert.equal(source.records.some(row => row.identity.contentType === 'pose-family'), false);

  const root = await mkdtemp(join(tmpdir(), 'kcl-hybrid-published-'));
  try {
    for (const relative of Object.keys(source.sourceHashes)) {
      const target = join(root, ...relative.split('/'));
      await mkdir(join(target, '..'), { recursive: true });
      await writeFile(target, await readFile(relative));
    }
    const isolated = await readKclPublishedYasuragiSnapshot(root);
    assert.equal(isolated.snapshotSha256, source.snapshotSha256);
    const dep = practice.dependencies[0];
    const verify = kclPublishedYasuragiVerifier(isolated, root);
    assert.equal(await verify(dep), true);
    const wrapper = `data/content/yasuragi/v2/${practice.identity.contentId}.json`;
    await writeFile(join(root, ...wrapper.split('/')), Buffer.concat([await readFile(join(root, ...wrapper.split('/'))), Buffer.from(' ')]));
    assert.equal(await verify(dep), false);
  } finally {
    const target = resolve(root), parent = resolve(tmpdir());
    if (!target.startsWith(parent + sep) || !target.split(sep).at(-1).startsWith('kcl-hybrid-published-')) throw new Error('Unsafe fixture cleanup');
    await rm(target, { recursive: true, force: true });
  }
});
