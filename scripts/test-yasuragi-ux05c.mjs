import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getV2EditorNavigation } from '../src/features/yasuragi/lib/practice-v2-editor-navigation.ts';
import { getV2EditorRoute } from '../src/features/yasuragi/lib/practice-v2-editor.ts';
import { YASURAGI_V2_UX_DEMO } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const route = getV2EditorRoute(YASURAGI_V2_UX_DEMO);

test('UX05c: editorial previous/next follows actual default ordering and includes metadata', () => {
  const first = getV2EditorNavigation(route, 'catalogue');
  assert.deepEqual([first.previous, first.next, first.index, first.total], [null, 'entry', 1, 9]);
  const entry = getV2EditorNavigation(route, 'entry');
  assert.deepEqual([entry.previous, entry.next, entry.location], ['catalogue', 'seated_intro', 'metadata']);
  const middle = getV2EditorNavigation(route, 'movement');
  assert.deepEqual([middle.previous, middle.next, middle.location], ['seated_intro', 'transition_sample', 'default']);
});

test('UX05c: alternatives are marked editorial only and never disguised as playback', () => {
  const lastDefault = getV2EditorNavigation(route, 'choice');
  assert.equal(lastDefault.next, 'tabletop_intro');
  assert.equal(lastDefault.location, 'default');
  const alternative = getV2EditorNavigation(route, 'tabletop_intro');
  assert.deepEqual([alternative.previous, alternative.next, alternative.location], ['choice', 'extra', 'alternative']);
  const final = getV2EditorNavigation(route, 'extra');
  assert.equal(final.next, null);
  assert.equal(final.location, 'alternative');
});

test('UX05c: unknown selection fails closed and does not mutate source', () => {
  const before = JSON.stringify(YASURAGI_V2_UX_DEMO);
  const result = getV2EditorNavigation(route, 'missing-node');
  assert.deepEqual([result.index, result.previous, result.next, result.location], [0, null, null, 'unknown']);
  assert.equal(JSON.stringify(YASURAGI_V2_UX_DEMO), before);
});

test('UX05c: source route remains bounded, even if malformed', () => {
  const fake = { path: [{ id: 'A' }, { id: 'A' }], other: [{ id: 'A' }, { id: 'B' }] };
  assert.deepEqual(getV2EditorNavigation(fake, 'B'), { previous: 'A', next: null, index: 4, total: 4, location: 'alternative' });
});

test('UX05c: preview navigation controls select without writing, and left panel tracks current item', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  assert.match(editor, /<nav className=\{styles\.unitNavigation\} aria-label="Szerkesztési sorrend">/);
  assert.match(editor, /disabled=\{busy \|\| !navigation\.previous\}/);
  assert.match(editor, /disabled=\{busy \|\| !navigation\.next\}/);
  assert.match(editor, /setSelected\(navigation\.(previous|next)\)/);
  assert.match(editor, /location === "alternative" \? "Alternatív egység"/);
  assert.match(editor, /<aside ref=\{timelineRef\} className=\{styles\.timeline\}/);
  assert.match(editor, /timeline\.scrollTop \+=/);
  assert.doesNotMatch(editor, /setTimeout\(.*setSelected/);
});

test('UX05c: inspector shortcuts expand the original fold sections, preserving native controls', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const css = await read('src/features/yasuragi/styles/YasuragiV2VisualEditor.module.css');
  assert.match(editor, /<nav className=\{styles\.inspectorJumps\} aria-label="Ugrás a szerkesztőmezőkhöz">/);
  for (const section of ['timing','poses','t','m','e','structure']) assert.ok(editor.includes(`data-editor-section="${section}"`), section);
  assert.match(editor, /details\.open = true/);
  assert.match(editor, /querySelector<HTMLElement>\("summary"\)\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(css, /\.inspectorJumps\{position:sticky/);
  assert.match(css, /\.inspectorJumps button\{min-width:44px;min-height:44px/);
  assert.match(css, /@media\(max-width:420px\)/);
});

test('UX05c: versioned save, admin route and public isolation unchanged', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const nav = await read('src/features/yasuragi/lib/practice-v2-editor-navigation.ts');
  assert.match(editor, /canSaveV2EditorScript/);
  assert.match(editor, /onClick=\{\(\) => void inspect\("save"\)\}/);
  assert.match(editor, /onClickCapture=\{guardNavLinks\}/);
  assert.doesNotMatch(nav, /fetch\(|localStorage|sessionStorage|publish|release|window\./);
});
