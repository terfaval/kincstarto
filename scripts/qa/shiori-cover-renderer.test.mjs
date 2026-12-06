import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { renderCover, inspectMaster, inspectImportedPreview } from '../../src/features/shiori/covers/renderer.ts';

const master = await sharp({ create: { width: 1024, height: 1536, channels: 3, background: '#456876' } }).png().toBuffer();
const display = { title: 'Tao Te King – A csendes út és a hosszú magyar cím', author: 'Lao-ce (Weöres ford.)', translator: null };

test('B and D render reproducible RGB cover, preview and thumbnail', async () => {
  for (const layout of ['B', 'D']) {
    const first = await renderCover(master, display, layout, 'deep_petrol_gold');
    const second = await renderCover(master, display, layout, 'deep_petrol_gold');
    assert.deepEqual(first.composed, second.composed);
    assert.equal((await sharp(first.composed).metadata()).width, 1024);
    assert.equal((await sharp(first.preview).metadata()).width, 640);
    assert.equal((await sharp(first.thumbnail).metadata()).width, 160);
  }
});

test('rejects invalid master and unrenderable title', async () => {
  await assert.rejects(() => awaitSharpRgba().then(inspectMaster), /RGB PNG/);
  await assert.rejects(() => renderCover(master, { ...display, title: '道' }, 'B', 'deep_petrol_gold'), /Missing cover font glyph/);
  await assert.rejects(() => renderCover(master, { ...display, title: 'A'.repeat(500) }, 'B', 'deep_petrol_gold'), /cannot fit/);
});

async function awaitSharpRgba() { return sharp({ create: { width: 1024, height: 1536, channels: 4, background: '#ffffff' } }).png().toBuffer(); }
