import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { createHybridRevision, hybridIdentityKey, hybridSha } from '../../src/lib/kclHybridRevision.ts';
import { register } from 'node:module';
register('./kcl02-test-loader.mjs', import.meta.url);
const { blobHybridWorkspace } = await import('../../src/lib/kclHybridBlobWorkspace.ts');

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const identity = { module: 'yasuragi', contentType: 'practice-v2', contentId: 'blob_fixture' };
const payload = Buffer.from('{"practiceId":"blob_fixture"}');
const revision = createHybridRevision({ schema: 'kcl.hybrid-revision.v1', ...identity, parentRevisionIds: [],
  baseReleaseId: null, operation: 'upsert', payloadSchema: 'yasuragi.practice.v2',
  payloadSha256: sha(payload), payloadByteLength: payload.length, dependencies: [], assets: [],
  createdAt: '2026-12-17T00:00:00.000Z' }, payload);

function gateway() {
  const objects = new Map(); let serial = 0, uncertain = false, failAfterPut = false;
  return {
    objects,
    reads: [],
    lists: [],
    failReadback() { uncertain = true; },
    failPutReadback() { failAfterPut = true; },
    async get(pathname, options) {
      this.reads.push(pathname);
      assert.deepEqual(options, { access: 'private', useCache: false });
      if (uncertain) { uncertain = false; return null; }
      const saved = objects.get(pathname);
      return saved ? { pathname, bytes: Buffer.from(saved.bytes), etag: saved.etag } : null;
    },
    async put(pathname, bytes, options) {
      assert.equal(options.access, 'private');
      const current = objects.get(pathname);
      if (current && !options.allowOverwrite || options.ifMatch && current?.etag !== options.ifMatch)
        throw new Error('precondition failed');
      if (!current && options.allowOverwrite) throw new Error('precondition failed');
      const etag = `etag-${++serial}`;
      objects.set(pathname, { bytes: Buffer.from(bytes), etag });
      if (failAfterPut) { uncertain = true; failAfterPut = false; }
      return { pathname, etag };
    },
    async list(prefix, cursor, limit) {
      this.lists.push(prefix);
      assert.equal(limit, 100);
      const names = [...objects.keys()].filter(name => name.startsWith(prefix)).sort();
      const start = cursor ? Number(cursor) : 0;
      return { pathnames: names.slice(start, start + limit), cursor: start + limit < names.length ? String(start + limit) : null };
    },
  };
}

test('private Blob workspace exact bytes, CAS generation, ABA, inventory and receipt', async () => {
  const io = gateway();
  await assert.rejects(blobHybridWorkspace(io).createRevision(revision), /write disabled/);
  const store = blobHybridWorkspace(io, true);
  await store.createRevision(revision);
  await store.createRevision(revision);
  await assert.rejects(store.updateHead(identity, null, revision.revisionId), /payload missing/);
  await store.createPayload(revision, payload);
  assert.deepEqual(await store.readPayload(revision), payload);
  const first = await store.updateHead(identity, null, revision.revisionId);
  assert.equal(first.revisionId, revision.revisionId);
  assert.equal((await store.inventory()).length, 1);
  const competing = await Promise.allSettled([
    store.updateHead(identity, first, revision.revisionId),
    store.updateHead(identity, first, revision.revisionId),
  ]);
  assert.equal(competing.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(competing.filter(result => result.status === 'rejected').length, 1);
  const second = await store.readHead(identity);
  assert.notEqual(second.storageEtag, first.storageEtag);
  await assert.rejects(store.updateHead(identity, first, revision.revisionId), /conflict/);
  const asset = Buffer.from('asset');
  await store.createAsset(sha(asset), asset);
  await store.createAsset(sha(asset), asset);
  assert.deepEqual(await store.readAsset(sha(asset)), asset);
  const receipt = Buffer.from('{"done":true}');
  await store.createReceipt(sha(receipt), receipt);
  assert.deepEqual(await store.readReceipt(sha(receipt)), receipt);
  io.objects.get(`hybrid/v1/assets/${sha(asset)}.bin`).bytes = Buffer.from('wrong');
  await assert.rejects(store.readAsset(sha(asset)), /integrity/);
});

test('immutable collision and uncertain fresh readback fail closed', async () => {
  const io = gateway(), store = blobHybridWorkspace(io, true);
  const asset = Buffer.from('asset');
  await store.createAsset(sha(asset), asset);
  io.objects.get(`hybrid/v1/assets/${sha(asset)}.bin`).bytes = Buffer.from('other');
  await assert.rejects(store.createAsset(sha(asset), asset), /collision/);
  await store.createRevision(revision);
  await store.createPayload(revision, payload);
  io.failPutReadback();
  // The write may have happened, but absent fresh readback is never reported as success.
  await assert.rejects(store.updateHead(identity, null, revision.revisionId), /readback uncertain|identity uncertain/);
});

test('bounded paginated inventory verifies each exact head instead of trusting list metadata', async () => {
  const io = gateway(), store = blobHybridWorkspace(io);
  for (let index = 0; index < 101; index++) {
    const item = { ...identity, contentId: `page_${index}` };
    const path = `hybrid/v1/heads/${hybridSha(hybridIdentityKey(item))}.json`;
    io.objects.set(path, { bytes: Buffer.from(JSON.stringify({ schema: 'kcl.hybrid-head.v1', identity: item,
      revisionId: revision.revisionId, mutationId: '00000000-0000-4000-8000-000000000000' })), etag: `etag-${index}` });
  }
  assert.equal((await store.inventory()).length, 101);
  assert.equal(io.reads.length, 101);
  assert.equal(new Set(io.reads).size, 101);
  assert.equal(io.lists.length, 2);
  const firstPath = [...io.objects.keys()][0];
  io.objects.get(firstPath).bytes = Buffer.from('not-json');
  await assert.rejects(store.inventory());
});

test('inventory rejects a malformed or missing listed head without trusting list metadata', async () => {
  const io = gateway(), store = blobHybridWorkspace(io);
  const path = `hybrid/v1/heads/${hybridSha(hybridIdentityKey(identity))}.json`;
  io.objects.set(path, { bytes: Buffer.from(JSON.stringify({ schema: 'wrong', identity,
    revisionId: revision.revisionId, mutationId: '00000000-0000-4000-8000-000000000000' })), etag: 'etag-1' });
  await assert.rejects(store.inventory(), /Invalid hybrid Blob head/);
  io.failReadback();
  await assert.rejects(store.inventory(), /inventory changed/);
});
