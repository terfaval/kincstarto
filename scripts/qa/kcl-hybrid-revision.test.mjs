import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { createHybridRevision, parseHybridRevision, compareHybridHeads } from '../../src/lib/kclHybridRevision.ts';

const payload = Buffer.from('{"name":"árvíztűrő"}', 'utf8');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const base = { schema: 'kcl.hybrid-revision.v1', module: 'yasuragi', contentType: 'practice-v2', contentId: 'practice-1',
  parentRevisionIds: [], baseReleaseId: null, operation: 'upsert', payloadSchema: 'yasuragi.practice.v2',
  payloadSha256: hash(payload), payloadByteLength: payload.length, dependencies: [], assets: [], createdAt: '2026-12-17T00:00:00.000Z' };
const make = (parents = [], changes = {}) => createHybridRevision({ ...base, parentRevisionIds: [...parents].sort(), ...changes }, payload);

test('raw payload bytes, canonical revision and strict fields', () => {
  const a = make();
  assert.deepEqual(make(), a);
  assert.equal(parseHybridRevision(a, payload).revisionId, a.revisionId);
  assert.throws(() => parseHybridRevision({ ...a, payloadByteLength: a.payloadByteLength + 1 }), /hash mismatch/);
  assert.throws(() => parseHybridRevision(a, Buffer.from('{}')), /payload hash mismatch/);
  assert.throws(() => createHybridRevision(base), /payload bytes required/);
  assert.throws(() => createHybridRevision({ ...base, extra: true }, payload), /fields/);
  assert.throws(() => createHybridRevision({ ...base, parentRevisionIds: ['a'.repeat(64), 'a'.repeat(64)] }, payload));
});

test('ancestry, divergence, deletion and explicit two-parent resolution', () => {
  const root = make();
  const local = make([root.revisionId], { createdAt: '2026-12-17T01:00:00.000Z' });
  const online = make([root.revisionId], { createdAt: '2026-12-17T02:00:00.000Z' });
  const resolved = make([local.revisionId, online.revisionId], { createdAt: '2026-12-17T03:00:00.000Z' });
  const all = [online, root, local, resolved];
  assert.equal(compareHybridHeads(root.revisionId, root.revisionId, all), 'same');
  assert.equal(compareHybridHeads(local.revisionId, root.revisionId, all), 'local-descendant');
  assert.equal(compareHybridHeads(root.revisionId, online.revisionId, all), 'online-descendant');
  assert.equal(compareHybridHeads(local.revisionId, online.revisionId, all), 'diverged');
  assert.equal(compareHybridHeads(resolved.revisionId, online.revisionId, all), 'local-descendant');
  const deleted = createHybridRevision({ ...base, parentRevisionIds: [root.revisionId], operation: 'delete',
    payloadSchema: null, payloadSha256: null, payloadByteLength: 0, createdAt: '2026-12-17T04:00:00.000Z' });
  assert.equal(compareHybridHeads(local.revisionId, deleted.revisionId, [...all, deleted]), 'deletion-conflict');
});

test('unknown common base, missing ancestry and identity collision', () => {
  const root = make();
  const independent = make([], { createdAt: '2026-12-18T00:00:00.000Z' });
  assert.equal(compareHybridHeads(root.revisionId, independent.revisionId, [root, independent]), 'unknown-base');
  const child = make([root.revisionId], { createdAt: '2026-12-19T00:00:00.000Z' });
  assert.equal(compareHybridHeads(child.revisionId, independent.revisionId, [child, independent]), 'missing-history');
  const other = make([], { contentId: 'practice-2' });
  assert.equal(compareHybridHeads(root.revisionId, other.revisionId, [root, other]), 'identity-conflict');
  assert.throws(() => compareHybridHeads(root.revisionId, root.revisionId, [root, { ...root, contentId: 'forged' }]), /hash mismatch/);
});

test('canonical nested fields, native accented IDs, bounds and iterative depth limit', () => {
  const asset = { assetId: 'borító', sha256: hash(Buffer.from('png')), byteLength: 3 };
  const target = { module: 'yasuragi', contentType: 'equipment', contentId: 'jóga tégla' };
  const dependency = { target, source: 'published', revisionId: null, releaseId: 'release_1' };
  const body = { ...base, contentId: 'Új_Gyakorlás', dependencies: [dependency], assets: [asset] };
  const reordered = { ...body, dependencies: [{ releaseId: 'release_1', revisionId: null, source: 'published',
    target: { contentId: 'jóga tégla', contentType: 'equipment', module: 'yasuragi' } }],
    assets: [{ byteLength: 3, sha256: asset.sha256, assetId: 'borító' }] };
  assert.equal(createHybridRevision(body, payload).revisionId, createHybridRevision(reordered, payload).revisionId);
  assert.throws(() => createHybridRevision({ ...body, assets: [{ ...asset, byteLength: 20 * 1024 * 1024 + 1 }] }, payload), /assets/);
  assert.throws(() => createHybridRevision({ ...body, dependencies: [dependency, dependency] }, payload), /dependency/);
  assert.throws(() => createHybridRevision({ ...body, contentType: 'tea' }, payload), /identity/);
  const chain = [make()];
  for (let i = 1; i < 131; i++) chain.push(make([chain.at(-1).revisionId],
    { createdAt: new Date(Date.UTC(2026, 11, 17) + i * 1000).toISOString() }));
  assert.equal(compareHybridHeads(chain.at(-1).revisionId, chain[0].revisionId, chain), 'depth-limit');
});
