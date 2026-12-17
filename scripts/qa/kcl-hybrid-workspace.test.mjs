import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { createHybridRevision } from '../../src/lib/kclHybridRevision.ts';
import { localHybridWorkspace } from '../../src/lib/kclHybridWorkspace.ts';
import { previewHybridSync, commitHybridSync } from '../../src/lib/kclHybridSync.ts';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const bytes = Buffer.from('{"practiceId":"test"}', 'utf8');
const identity = { module: 'yasuragi', contentType: 'practice-v2', contentId: 'test' };
const revision = createHybridRevision({ ...identity, schema: 'kcl.hybrid-revision.v1', parentRevisionIds: [], baseReleaseId: null,
  operation: 'upsert', payloadSchema: 'yasuragi.practice.v2', payloadSha256: sha(bytes), payloadByteLength: bytes.length,
  dependencies: [], assets: [], createdAt: '2026-12-17T00:00:00.000Z' }, bytes);

test('external workspace immutable create, CAS head and asset readback', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl-hybrid-test-'));
  try {
    const store = localHybridWorkspace(root);
    assert.equal(await store.readHead(identity), null);
    await store.createRevision(revision);
    await store.createRevision(Object.fromEntries(Object.entries(revision).reverse()));
    await store.createRevision(revision);
    assert.deepEqual(await store.readRevision(identity, revision.revisionId), revision);
    await assert.rejects(store.updateHead(identity, null, revision.revisionId), /payload missing/);
    await store.createPayload(revision, bytes);
    assert.deepEqual(await store.readPayload(revision), bytes);
    const head = await store.updateHead(identity, null, revision.revisionId);
    assert.equal(head.revisionId, revision.revisionId);
    assert.equal((await store.inventory()).length, 1);
    await assert.rejects(store.updateHead(identity, null, revision.revisionId), /conflict/);
    const head2 = await store.updateHead(identity, head, revision.revisionId);
    assert.equal(head2.revisionId, revision.revisionId);
    await assert.rejects(store.updateHead(identity, head, revision.revisionId), /conflict/);
    await store.createAsset(sha(bytes), bytes);
    await store.createAsset(sha(bytes), bytes);
    assert.deepEqual(await store.readAsset(sha(bytes)), bytes);
    await assert.rejects(store.createAsset(sha(bytes), Buffer.from('wrong')), /Invalid hybrid asset/);
    const receipt = Buffer.from('{"ok":true}');
    await store.createReceipt(sha(receipt), receipt);
    assert.deepEqual(await store.readReceipt(sha(receipt)), receipt);
    await writeFile(join(root, 'hybrid', 'v1', 'payloads', `${sha(bytes)}.bin`), Buffer.from('corrupt'));
    await assert.rejects(store.readPayload(revision), /integrity mismatch/);
    await assert.rejects(store.updateHead(identity, head2, revision.revisionId), /integrity mismatch/);
  } finally {
    const target = resolve(root), parent = resolve(tmpdir());
    if (!target.startsWith(parent + sep) || !target.split(sep).at(-1).startsWith('kcl-hybrid-test-')) throw new Error('Unsafe test cleanup');
    await rm(target, { recursive: true, force: true });
  }
});

test('two isolated local workspaces sync exact bytes and reject parallel stale CAS', async () => {
  const leftRoot = await mkdtemp(join(tmpdir(), 'kcl-hybrid-test-'));
  const rightRoot = await mkdtemp(join(tmpdir(), 'kcl-hybrid-test-'));
  try {
    const left = localHybridWorkspace(leftRoot), right = localHybridWorkspace(rightRoot);
    await left.createPayload(revision, bytes); await left.createRevision(revision);
    const initial = await left.updateHead(identity, null, revision.revisionId);
    const preview = await previewHybridSync('local-to-online', [identity], left, right, [], () => undefined);
    const result = await commitHybridSync(preview, true, left, right, [], () => undefined);
    assert.equal(result.state, 'complete'); assert.ok(result.outcomes[0].receiptId);
    assert.equal((await right.readHead(identity)).revisionId, revision.revisionId);
    assert.deepEqual(await right.readPayload(revision), bytes);
    assert.ok(await right.readReceipt(result.outcomes[0].receiptId));
    const competing = await Promise.allSettled([
      left.updateHead(identity, initial, revision.revisionId),
      left.updateHead(identity, initial, revision.revisionId),
    ]);
    assert.equal(competing.filter(item => item.status === 'fulfilled').length, 1);
    assert.equal(competing.filter(item => item.status === 'rejected').length, 1);
    await assert.rejects(commitHybridSync(preview, true, left, right, [], () => undefined), /stale/);
  } finally {
    for (const root of [leftRoot, rightRoot]) {
      const target = resolve(root), parent = resolve(tmpdir());
      if (!target.startsWith(parent + sep) || !target.split(sep).at(-1).startsWith('kcl-hybrid-test-')) throw new Error('Unsafe test cleanup');
      await rm(target, { recursive: true, force: true });
    }
  }
});
