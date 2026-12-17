import assert from 'node:assert/strict';
import { test } from 'node:test';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
register('./kcl02-test-loader.mjs', import.meta.url);
const { readPrivateYasuragiCover, savePrivateYasuragiCover } = await import('../../src/features/yasuragi/lib/practice-cover-store.ts');
const { inspectCoverBytes } = await import('../../src/features/yasuragi/lib/practice-cover-core.ts');
const { objects, calls } = await import('./fixtures/kcl02-blob.mjs');
test('only explicit preview enables private SDK cache; save and default reads stay fresh', async () => {
  const old = {...process.env};
  try {
    delete process.env.KCL_LOCAL_MODE;
    delete process.env.KCL_WORKSPACE_DIR;
    process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN = 'fixture-cover-token';
    const bytes = Buffer.alloc(30);
    bytes.write('RIFF',0); bytes.writeUInt32LE(22,4); bytes.write('WEBPVP8X',8);
    bytes.writeUIntLE(399,24,3); bytes.writeUIntLE(239,27,3);
    const {assetId} = inspectCoverBytes(bytes);
    const path = `yasuragi/cover-proposals/${assetId}.webp`;
    objects.set(path, bytes); calls.length = 0;
    await readPrivateYasuragiCover(assetId, 'preview');
    await readPrivateYasuragiCover(assetId);
    await savePrivateYasuragiCover(bytes);
    assert.deepEqual(calls.map(c => [c[0],c[2].access,c[2].useCache]), [
      ['get','private',true], ['get','private',false], ['get','private',false], ['get','private',false]]);
    const wrong = Buffer.from(bytes); wrong[20] = 1; objects.set(path,wrong);
    await assert.rejects(readPrivateYasuragiCover(assetId,'preview'), /azonosítójával/);
    objects.delete(path);
    assert.equal(await readPrivateYasuragiCover(assetId,'preview'),null);
  } finally {
    objects.clear(); calls.length=0;
    for (const key of Object.keys(process.env)) if (!(key in old)) delete process.env[key];
    Object.assign(process.env,old);
  }
});
test('preview opt-in is behind admin authorization and HTTP no-store', async () => {
  const route = await readFile('src/app/api/admin/yasuragi/covers/route.ts','utf8');
  assert.match(route,/private, no-store/);
  assert.ok(route.indexOf('await requireAdmin()') < route.indexOf('readPrivateYasuragiCover(parsed.assetId, "preview")'));
  for (const file of ['src/lib/kclYasuragiProjection.ts','src/lib/kclYasuragiInventory.ts']) {
    assert.match(await readFile(file,'utf8'), /readPrivateYasuragiCover\(coverId\)/);
  }
});
