import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { memoryHybridWorkspace } from '../../src/lib/kclHybridMemoryWorkspace.ts';
import { readKclPublishedYasuragiSnapshot } from '../../src/lib/kclHybridPublishedYasuragi.ts';
import { importHybridYasuragiPracticeResult, readHybridYasuragiPracticeSnapshot } from '../../src/lib/kclHybridYasuragiPractice.ts';
import { buildHybridOverlay } from '../../src/lib/kclHybridOverlay.ts';
import { previewHybridSync, commitHybridSync } from '../../src/lib/kclHybridSync.ts';

test('native direct Result -> immutable practice -> exact private snapshot -> isolated sync preview and transfer', async () => {
  const published = await readKclPublishedYasuragiSnapshot();
  const original = JSON.parse(await readFile('data/content/yasuragi/catalog.json', 'utf8'));
  const id = original.practices[0].practiceId;
  const wrapper = JSON.parse(await readFile(`data/content/yasuragi/v2/${id}.json`, 'utf8'));
  const raw = Buffer.from(`${JSON.stringify(wrapper.script, null, 2)}\n`);
  const verify = async dep => published.records.some(row => row.identity.module === dep.target.module &&
    row.identity.contentType === dep.target.contentType && row.identity.contentId === dep.target.contentId &&
    row.releaseId === dep.releaseId);
  const local = memoryHybridWorkspace(verify), online = memoryHybridWorkspace(verify);
  const saved = await importHybridYasuragiPracticeResult(raw, published, local, '2026-12-17T00:00:00.000Z');
  const identity = { module: 'yasuragi', contentType: 'practice-v2', contentId: id };
  const revision = await local.readRevision(identity, saved.revisionId);
  assert.equal(revision.baseReleaseId, original.practices[0].releaseId);
  assert.deepEqual(Buffer.from(await local.readPayload(revision)), raw);
  assert.ok(revision.dependencies.some(dep => dep.target.contentType === 'asana'));
  assert.ok(revision.dependencies.some(dep => dep.target.contentType === 'equipment'));
  const privateSnapshot = await readHybridYasuragiPracticeSnapshot(id, local, verify);
  assert.deepEqual(Buffer.from(privateSnapshot.payload), raw);
  assert.equal(privateSnapshot.script.practiceId, id);
  const overlay = buildHybridOverlay(published.records, [revision]);
  assert.equal(overlay.find(row => row.identity.contentId === id && row.identity.contentType === 'practice-v2').source, 'authoring');
  const provider = async () => published.records;
  const native = (_revision, bytes) => { if (!JSON.parse(Buffer.from(bytes).toString('utf8')).practiceId) throw new Error('native'); };
  const preview = await previewHybridSync('local-to-online', [identity], local, online, provider, native);
  assert.equal(preview.rows[0].status, 'source-only');
  assert.equal((await commitHybridSync(preview, true, local, online, provider, native)).state, 'complete');
  assert.deepEqual(Buffer.from((await readHybridYasuragiPracticeSnapshot(id, online, verify)).payload), raw);
  assert.equal((await local.readHead(identity)).revisionId, saved.revisionId);
});
