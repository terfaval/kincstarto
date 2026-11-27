import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { inspectCoverBytes, parseCoverAssetId, coverPrivatePreviewUrl, MAX_YASURAGI_COVER_BYTES } from '../src/features/yasuragi/lib/practice-cover-core.ts';

// Header/chunk-level fixtures are sufficient to test the allowlist and bounds;
// actual browser image decoding must also be checked in manual QA.
function png(width = 1200, height = 675) {
  const chunk = (name, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0); out.write(name, 4, 'ascii'); data.copy(out, 8);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', ihdr), chunk('IDAT', Buffer.from([1,2,3])), chunk('IEND', Buffer.alloc(0))]);
}
function webp(width = 1200, height = 675) {
  const data = Buffer.alloc(30);
  data.write('RIFF', 0); data.writeUInt32LE(22,4); data.write('WEBP',8); data.write('VP8X',12);
  data.writeUInt32LE(10,16);
  data[24] = (width-1) & 255; data[25] = ((width-1) >> 8) & 255; data[26] = ((width-1) >> 16) & 255;
  data[27] = (height-1) & 255; data[28] = ((height-1) >> 8) & 255; data[29] = ((height-1) >> 16) & 255;
  return data;
}
const text = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('PNG/WebP are bounded, content-addressed and ID parsing is strict', () => {
  for (const [bytes, format] of [[png(), 'png'], [webp(), 'webp']]) {
    const info = inspectCoverBytes(bytes);
    assert.equal(info.format, format);
    assert.equal(info.width, 1200); assert.equal(info.height, 675);
    assert.equal(info.assetId, `yc_${createHash('sha256').update(bytes).digest('hex')}_${format}`);
    assert.deepEqual(parseCoverAssetId(info.assetId)?.assetId, info.assetId);
    assert.equal(coverPrivatePreviewUrl(info.assetId), `/api/admin/yasuragi/covers?id=${info.assetId}`);
  }
  for (const invalid of ['../foo', 'https://x.test/x.png','cover_a', `yc_${'a'.repeat(65)}_png`, 'yc_bad_png', null]) {
    assert.equal(parseCoverAssetId(invalid), null);
    assert.equal(coverPrivatePreviewUrl(invalid), null);
  }
});

test('rejects fake images, invalid geometry, corrupt containers and oversize inputs', () => {
  for (const bytes of [Buffer.from('<svg></svg>'), Buffer.from('Hello world'.repeat(10)), png(100,50), png(10000,300), png(8192,8192), Buffer.alloc(MAX_YASURAGI_COVER_BYTES + 1), png().subarray(0,40), Buffer.concat([webp(), Buffer.from('x')])]) {
    assert.throws(() => inspectCoverBytes(bytes));
  }
});

test('admin-only HTTP and separated immutable workflow; no public publication introduced', () => {
  const route = text('../src/app/api/admin/yasuragi/covers/route.ts');
  const store = text('../src/features/yasuragi/lib/practice-cover-store.ts');
  const editor = text('../src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const publication = text('../src/features/yasuragi/lib/practice-v2-review.ts');
  assert.match(route, /export async function GET[\s\S]+?requireAdmin\(\)/);
  assert.match(route, /export async function POST[\s\S]+?requireAdmin\(request\)/);
  assert.match(route, /Content-Type/); assert.match(route, /no-store/);
  assert.match(store, /YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN/);
  assert.match(store, /assertYasuragiPrivateBlobIsolation/);
  assert.match(store, /access: "private"/);
  assert.doesNotMatch(store, /access: "public"/);
  assert.match(store, /flag: "wx"/);
  assert.match(editor, /next\.catalogue\.coverAssetId = payload\.assetId/);
  assert.match(editor, /script\.catalogue\.featuredPoseIds/);
  assert.doesNotMatch(editor, /next\.catalogue\.featuredPoseIds\s*=/);
  assert.match(publication, /V2_COVER_PUBLIC_RESOLUTION_PENDING/);
});
