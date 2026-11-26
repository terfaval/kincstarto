import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('UX05b: preview art receives its own stable paper surface in both themes', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const css = await read('src/features/yasuragi/styles/YasuragiV2VisualEditor.module.css');
  assert.match(editor, /<figure className=\{styles\.pose\}>\s*<div className=\{styles\.poseArtwork\}>/);
  assert.match(css, /\.poseArtwork\{[^}]*background:#f6ead7/);
  assert.match(css, /\.poseArtwork img\{[^}]*object-fit:contain;mix-blend-mode:normal/);
  assert.doesNotMatch(css, /mix-blend-mode:multiply/);
  assert.match(css, /\.poseArtwork \.missing\{[^}]*color:#6a543f/);
  assert.match(editor, /alt=\{pose\.name \|\| id\}/);
  assert.match(editor, /role="img" aria-label=\{`Nem elérhető illusztráció:/);
});

test('UX05b: multi-pose movement uses smaller independent image surfaces', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const css = await read('src/features/yasuragi/styles/YasuragiV2VisualEditor.module.css');
  assert.match(editor, /imageIds\.length > 1 \? styles\.multiplePoseImages : ""/);
  assert.match(css, /\.multiplePoseImages \.poseArtwork img\{height:clamp\(100px,11vw,170px\)\}/);
  assert.match(editor, /imageIds\.map\(\(id, i\) =>/);
  assert.match(editor, /\{imageIds\.length > 1 \? i \+ 1 : ""\}/);
});

test('UX05b: searchable pose picker and creation cards use paper thumbnails', async () => {
  const css = await read('src/features/yasuragi/styles/YasuragiV2VisualEditor.module.css');
  for (const selector of ['.posePickerResults img', '.newUnitSlots img']) {
    const rule = css.slice(css.indexOf(selector));
    assert.ok(rule.includes('background:#f6ead7;mix-blend-mode:normal'), selector);
  }
});

test('UX05b: editorial preview and save do not gain persistence or publishing code', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  assert.match(editor, /inspect\("preview"\)/);
  assert.match(editor, /inspect\("save"\)/);
  assert.match(editor, /canSaveV2EditorScript/);
  assert.match(editor, /<section ref=\{previewRef\} className=\{styles\.preview\}/);
  assert.doesNotMatch(editor, /publishPractice|releasePracticeV2/);
});
