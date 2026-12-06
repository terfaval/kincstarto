import test from 'node:test';
import assert from 'node:assert/strict';
import { BlobNotFoundError } from '@vercel/blob';
import { blobCoverStore, saveImmutable } from '../../src/features/shiori/covers/store.ts';
import { initRegistry, readRegistry } from '../../src/features/shiori/covers/workflow.ts';
import { PREFIX } from '../../src/features/shiori/covers/core.ts';

function sdkFixture() {
  const data = new Map(); let serial = 0;
  const sdk = {
    async head(path) {
      const x = data.get(path); if (!x) throw new BlobNotFoundError();
      return { pathname: path, size: x.bytes.length, etag: x.etag };
    },
    async get(path, options) {
      assert.equal(options.useCache, false); assert.equal(options.access, 'private');
      const x = data.get(path); if (!x) return null;
      return { statusCode: 200, blob: { pathname: path, etag: x.etag }, stream: new Response(Uint8Array.from(x.bytes)).body };
    },
    async put(path, bytes, options) {
      assert.equal(options.access, 'private'); assert.equal(options.addRandomSuffix, false);
      if (options.allowOverwrite === false) assert.ok(!data.has(path));
      else assert.equal(data.get(path)?.etag, options.ifMatch);
      const x = { bytes: Buffer.from(bytes), etag: `"v${++serial}"` }; data.set(path, x);
      return { pathname: path, etag: x.etag };
    },
  };
  return { sdk, data };
}
test('04A: empty Blob head throws SDK NotFound; registry init, immutable asset and CAS succeed', async () => {
  const { sdk } = sdkFixture(), store = blobCoverStore('test-only-token', sdk);
  assert.equal(await store.read(`${PREFIX}missing`), null);
  await initRegistry(store);
  assert.equal((await readRegistry(store)).registry.version, 1);
  const bytes = Buffer.from('asset-test');
  const first = await saveImmutable(store, 'master', bytes, 'png', 'image/png');
  assert.deepEqual(await saveImmutable(store, 'master', bytes, 'png', 'image/png'), first);
  const path = `${PREFIX}test.json`, created = await store.create(path, Buffer.from('{}'));
  const next = await store.cas(path, created.etag, Buffer.from('{"x":1}'));
  assert.notEqual(created.etag, next.etag);
  await assert.rejects(() => store.cas(path, created.etag, Buffer.from('{}')));
});
test('04A: auth errors and disappearing/changing objects fail closed', async () => {
  const { sdk } = sdkFixture(), path = `${PREFIX}test`;
  const head = sdk.head.bind(sdk);
  sdk.head = async () => { throw new Error('auth error'); };
  const denied = blobCoverStore('test-only-token', sdk);
  await assert.rejects(() => denied.read(path), /auth error/);
  sdk.head = head;
  const store = blobCoverStore('test-only-token', sdk);
  await store.create(path, Buffer.from('test'));
  const get = sdk.get.bind(sdk);
  sdk.get = async () => null;
  await assert.rejects(() => store.read(path), /not fresh/);
  sdk.get = get;
  let n = 0;
  sdk.head = async p => { const x = await head(p); return ++n === 2 ? { ...x, etag: 'changed' } : x; };
  await assert.rejects(() => store.read(path), /read changed/);
});
