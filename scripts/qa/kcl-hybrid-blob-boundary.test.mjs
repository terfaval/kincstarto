import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hybridBlobCasBoundary } from '../../src/lib/kclHybridBlobCasBoundary.ts';

const pathname = `hybrid/v1/heads/${'a'.repeat(64)}.json`;
test('mocked private Blob CAS requires ifMatch and fresh exact readback', async () => {
  let state = null, version = 0, stale = false;
  const calls = [];
  const gateway = {
    async get(path, options) {
      calls.push({ kind: 'get', path, options });
      return state && { pathname: path, bytes: stale && version >= 3 ? Buffer.from('old') : state.bytes, etag: state.etag };
    },
    async put(path, bytes, options) {
      calls.push({ kind: 'put', path, options });
      if (state ? !options.allowOverwrite || options.ifMatch !== state.etag : options.allowOverwrite)
        throw new Error('BlobPreconditionFailedError');
      state = { bytes: Buffer.from(bytes), etag: `"etag-${++version}"` };
      return { pathname: path, etag: state.etag };
    },
  };
  assert.throws(() => hybridBlobCasBoundary(gateway), /disabled/);
  const adapter = hybridBlobCasBoundary(gateway, true);
  const first = await adapter.conditionalWrite(pathname, null, Buffer.from('one'));
  assert.ok(calls.every(call => call.kind !== 'get' || call.options.useCache === false));
  await assert.rejects(adapter.conditionalWrite(pathname, null, Buffer.from('wrong')), /conflict/);
  const second = await adapter.conditionalWrite(pathname, first, Buffer.from('two'));
  assert.notEqual(first.etag, second.etag);
  assert.equal(calls.filter(call => call.kind === 'put').at(-1).options.ifMatch, first.etag);
  await assert.rejects(adapter.conditionalWrite(pathname, first, Buffer.from('three')), /conflict/);
  stale = true;
  await assert.rejects(adapter.conditionalWrite(pathname, second, Buffer.from('four')), /readback uncertain/);
  assert.equal(state.bytes.toString(), 'four');
  await assert.rejects(adapter.fresh('legacy/other.json'), /pathname invalid/);
});
