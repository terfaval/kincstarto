import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getV2EditorChangeSummary } from '../src/features/yasuragi/lib/practice-v2-editor-changes.ts';
import { cloneV2EditorScript } from '../src/features/yasuragi/lib/practice-v2-editor.ts';
import { YASURAGI_V2_UX_DEMO as demo } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const baseline = JSON.stringify(demo);

test('UX05d: unchanged document has no edit marks and never mutates source', () => {
  const before = JSON.stringify(demo);
  const summary = getV2EditorChangeSummary(baseline, demo);
  assert.equal(summary.touchedCount, 0);
  assert.equal(Object.keys(summary.nodes).length, 0);
  assert.equal(JSON.stringify(demo), before);
});

test('UX05d: modified catalogue, entry and named node are tracked independently', () => {
  const copy = cloneV2EditorScript(demo);
  copy.title = 'Szerkesztett gyakorlás';
  copy.entry = { ...copy.entry };
  if (copy.entry.type === 'direct') copy.entry.nextNodeId = 'movement';
  else copy.entry.question.full += ' Frissítés.';
  copy.nodes[0].name = 'Új cím';
  const result = getV2EditorChangeSummary(baseline, copy);
  assert.equal(result.catalogue, true);
  assert.equal(result.entry, true);
  assert.equal(result.nodes[copy.nodes[0].id], 'modified');
  assert.equal(result.touchedCount, 3);
});

test('UX05d: inserted and removed units are counted; original remains immutable', () => {
  const copy = cloneV2EditorScript(demo);
  const deleted = copy.nodes.shift();
  assert.ok(deleted);
  const added = { ...structuredClone(copy.nodes[0]), id: 'ux05d_unique_new_unit' };
  copy.nodes.push(added);
  const result = getV2EditorChangeSummary(baseline, copy);
  assert.equal(result.nodes[added.id], 'new');
  assert.equal(result.removedCount, 1);
  assert.equal(result.nodes[deleted.id], undefined);
  assert.equal(JSON.stringify(demo), baseline);
});

test('UX05d: malformed baseline is not invented into a trustworthy change summary', () => {
  const result = getV2EditorChangeSummary('{missing', demo);
  assert.equal(result.touchedCount, 0);
  assert.equal(result.removedCount, 0);
});

test('UX05d: inspector shortcut no longer exposes scrolled content under translucent panel', async () => {
  const css = await read('src/features/yasuragi/styles/YasuragiV2VisualEditor.module.css');
  assert.match(css, /\.inspectorJumps\{background:var\(--bg\);box-shadow:/);
  assert.match(css, /\.editorChangeMark\{/);
  assert.match(css, /\.discardButton\{/);
});

test('UX05d: confirm-before-discard restores only in-memory script and existing validator gate remains', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  assert.match(editor, /getV2EditorChangeSummary\(base, script\)/);
  assert.match(editor, /window\.confirm\("Elveted az összes helyi módosítást/);
  assert.match(editor, /setEditor\(previous => freshV2EditorHistory\(restored/);
  assert.match(editor, /previous\.selected === \"catalogue\"/);
  assert.match(editor, /setValidated\(""\)/);
  assert.match(editor, /onClick=\{discardChanges\}/);
  assert.match(editor, /<em className=\{styles\.editorChangeMark\}>/);
  assert.match(editor, /canSaveV2EditorScript/);
  assert.match(editor, /onClick=\{\(\) => void inspect\("save"\)\}/);
});

test('UX05d: newly created helper cannot store, publish or trigger network requests', async () => {
  const helper = await read('src/features/yasuragi/lib/practice-v2-editor-changes.ts');
  assert.doesNotMatch(helper, /\bfetch\s*\(|localStorage|sessionStorage|\bpublish\s*\(|\brelease\s*\(/);
});
