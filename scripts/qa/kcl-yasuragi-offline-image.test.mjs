import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { planKclOfflinePoseImage, applyKclOfflinePoseImage } from '../../src/lib/kclYasuragiOfflineImage.ts';

const sourceRef = 'https://fixture.public.blob.vercel-storage.com/yogi/images/pose-a.png';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

test('operator supplied remote source bytes import to local workspace without network or automatic visual approval', async () => {
  const image = await sharp({ create: { width: 128, height: 128, channels: 4, background: '#af9564' } }).png().toBuffer();
  const state = { revision: 'r1', poses: [{ id: 'pose-a', mannequin_angled: { asset_ref: sourceRef, status: 'verified', warning: null, warning_detail: null } },
    { id: 'pose-b', mannequin_angled: { asset_ref: null, status: 'missing' } }] };
  let saved = 0;
  const deps = { readSnapshot: async () => structuredClone(state), saveImage: async bytes => { saved++; assert.deepEqual(bytes, image); return `/api/admin/kcl/yasuragi/image/${sha(bytes)}.png`; },
    saveCatalogue: async (poses, expected) => { assert.equal(expected, state.revision); state.poses = poses; state.revision = 'r2'; return 'r2'; } };
  const input = { poseId: 'pose-a', sourceRef, revision: 'r1', expectedSha: sha(image), format: 'png' };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('network access forbidden in offline fixture'); };
  try {
  const preview = await planKclOfflinePoseImage(input, image, deps);
  assert.equal(saved, 0);
  assert.equal(preview.sourceSha, sha(image));
  await assert.rejects(planKclOfflinePoseImage({ ...input, expectedSha: sha(Buffer.from('wrong')) }, image, deps), /SHA/);
  await assert.rejects(planKclOfflinePoseImage({ ...input, poseId: 'pose-b' }, image, deps), /source/i);
  await assert.rejects(planKclOfflinePoseImage({ ...input, sourceRef: 'https://127.0.0.1/yogi/images/a.png' }, image, deps), /source/i);
  await assert.rejects(planKclOfflinePoseImage(input, Buffer.from('fake png'), deps), /image/i);
  await assert.rejects(applyKclOfflinePoseImage(input, image, '0'.repeat(64), deps), /preview/i);
  assert.equal(saved, 0);
  const result = await applyKclOfflinePoseImage(input, image, preview.fingerprint, deps);
  assert.equal(saved, 1); assert.equal(result.revision, 'r2');
  assert.equal(state.poses[0].mannequin_angled.status, 'generated');
  assert.equal(state.poses[0].mannequin_angled.asset_ref, `/api/admin/kcl/yasuragi/image/${sha(image)}.png`);
  assert.equal(state.poses[1].mannequin_angled.asset_ref, null);
  await assert.rejects(applyKclOfflinePoseImage(input, image, preview.fingerprint, deps), /revision/i);
  } finally { globalThis.fetch = originalFetch; }
});
