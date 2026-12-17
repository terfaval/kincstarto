import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { memoryHybridWorkspace } from '../../src/lib/kclHybridMemoryWorkspace.ts';
import { kclHybridMediaTransport } from '../../src/lib/kclHybridMediaTransport.ts';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
test('bounded private staging resumes and activates only after exact full hash', async () => {
  const objects = new Map(), target = memoryHybridWorkspace();
  const gateway = {
    async get(pathname, options) {
      assert.deepEqual(options, { access: 'private', useCache: false });
      return objects.has(pathname) ? { pathname, bytes: objects.get(pathname), etag: 'etag' } : null;
    },
    async put(pathname, bytes, options) {
      assert.deepEqual(options, { access: 'private', allowOverwrite: false });
      if (objects.has(pathname)) throw new Error('collision');
      objects.set(pathname, Buffer.from(bytes));
      return { pathname, etag: 'etag' };
    },
    async list() { throw new Error('not used'); },
  };
  const transport = kclHybridMediaTransport(gateway, target);
  const chunks = [Buffer.from('first'), Buffer.from('second')];
  const all = Buffer.concat(chunks);
  const plan = { uploadId: randomUUID(), assetSha256: sha(all), byteLength: all.length,
    chunkSha256: chunks.map(sha), chunkByteLengths: chunks.map(chunk => chunk.length) };
  await transport.uploadChunk(plan, 0, chunks[0]);
  await transport.uploadChunk(plan, 0, chunks[0]);
  await assert.rejects(transport.finalize(plan), /incomplete/);
  assert.equal(await target.readAsset(plan.assetSha256), null);
  await assert.rejects(transport.uploadChunk(plan, 1, Buffer.from('wrong')), /mismatch/);
  await transport.uploadChunk(plan, 1, chunks[1]);
  assert.equal((await transport.finalize(plan)).state, 'activated');
  assert.deepEqual(Buffer.from(await target.readAsset(plan.assetSha256)), all);
  assert.equal((await transport.finalize(plan)).state, 'already-present');
});
