import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { YASURAGI_V2_UX_DEMO as demo } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
import {
  freshV2EditorHistory, editV2EditorHistory, selectV2EditorHistory,
  undoV2EditorHistory, redoV2EditorHistory, MAX_V2_EDITOR_HISTORY,
} from '../src/features/yasuragi/lib/practice-v2-editor-history.ts';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const initialJSON = JSON.stringify(demo);

function initial() { return freshV2EditorHistory(demo, demo.nodes[0].id); }

// Keep these tests behavioral: every state transition preserves the immutable source.
test('UX05e: one field change is independently undoable and redoable', () => {
  const start = initial();
  const one = editV2EditorHistory(start, draft => { draft.nodes[0].name = 'Szerkesztett név'; });
  assert.equal(one.past.length, 1);
  assert.equal(one.future.length, 0);
  const back = undoV2EditorHistory(one);
  assert.deepEqual(back.script, start.script);
  assert.equal(back.selected, start.selected);
  const again = redoV2EditorHistory(back);
  assert.deepEqual(again.script, one.script);
  assert.equal(JSON.stringify(demo), initialJSON);
});

test('UX05e: repeated typing within one focus session forms one undo step', () => {
  const a = initial();
  const b = editV2EditorHistory(a, s => { s.title += ' A'; }, 'field-1');
  const c = editV2EditorHistory(b, s => { s.title += ' B'; }, 'field-1');
  assert.equal(c.past.length, 1);
  assert.equal(undoV2EditorHistory(c).script.title, demo.title);
  const d = editV2EditorHistory(c, s => { s.title += ' C'; }, 'field-2');
  assert.equal(d.past.length, 2);
  assert.equal(undoV2EditorHistory(d).script.title, c.script.title);
});

test('UX05e: distinct structure edits are distinct undo steps and selection returns', () => {
  const a = initial();
  const b = editV2EditorHistory(a, s => { s.nodes.push({ ...structuredClone(s.nodes[0]), id: 'ux05e_unique_node' }); });
  const c = selectV2EditorHistory(b, 'ux05e_unique_node');
  const d = editV2EditorHistory(c, s => { s.nodes.pop(); });
  assert.equal(d.past.length, 2);
  const back = undoV2EditorHistory(d);
  assert.ok(back.script.nodes.some(n => n.id === 'ux05e_unique_node'));
  assert.equal(back.selected, 'ux05e_unique_node');
  const twice = undoV2EditorHistory(back);
  assert.deepEqual(twice.script, a.script);
  assert.equal(twice.selected, a.selected);
});

test('UX05e: new edit after undo clears redo and does not alter the original draft', () => {
  const a = initial();
  const b = editV2EditorHistory(a, s => { s.title = 'Egy'; });
  const c = editV2EditorHistory(b, s => { s.title = 'Kettő'; });
  const d = undoV2EditorHistory(c);
  assert.equal(d.future.length, 1);
  const e = editV2EditorHistory(d, s => { s.title = 'Harmadik'; });
  assert.equal(e.future.length, 0);
  assert.strictEqual(redoV2EditorHistory(e), e);
  assert.equal(JSON.stringify(demo), initialJSON);
});

test('UX05e: no-op edits produce no history; history is bounded', () => {
  const a = initial();
  assert.strictEqual(editV2EditorHistory(a, s => { s.title = s.title; }), a);
  let current = a;
  for (let n = 0; n < MAX_V2_EDITOR_HISTORY + 12; n++) {
    current = editV2EditorHistory(current, s => { s.title = `Változat ${n}`; });
  }
  assert.equal(current.past.length, MAX_V2_EDITOR_HISTORY);
  for (let n = 0; n < MAX_V2_EDITOR_HISTORY + 12; n++) current = undoV2EditorHistory(current);
  assert.equal(current.past.length, 0);
  assert.equal(current.future.length, MAX_V2_EDITOR_HISTORY);
});

test('UX05e: saved versions and explicit discard reset the local history', () => {
  const changed = editV2EditorHistory(initial(), s => { s.title = 'Változtatva'; });
  const saved = freshV2EditorHistory(changed.script, changed.selected);
  assert.equal(saved.past.length, 0);
  assert.equal(saved.future.length, 0);
  const discarded = freshV2EditorHistory(demo, changed.selected);
  assert.equal(discarded.script.title, demo.title);
  assert.equal(discarded.past.length, 0);
});

test('UX05e: editor integrates buttons, a focused-field grouping and avoids native text undo hijacking', async () => {
  const source = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  assert.match(source, /editV2EditorHistory\(previous, modify, group\)/);
  assert.match(source, /onFocusCapture=\{handleEditorFocus\}/);
  assert.match(source, /onBlurCapture=\{handleEditorBlur\}/);
  assert.match(source, /target instanceof HTMLTextAreaElement/);
  assert.match(source, /restoreHistoryStep\("undo"\)/);
  assert.match(source, /restoreHistoryStep\("redo"\)/);
  assert.match(source, /disabled=\{busy \|\| !editor\?\.past\.length\}/);
  assert.match(source, /disabled=\{busy \|\| !editor\?\.future\.length\}/);
  assert.match(source, /setBase\(checked\); setEditor\(previous => previous \? freshV2EditorHistory/);
  assert.match(source, /setValidated\(""\); setReport\(null\)/);
});

test('UX05e: history is local-only, no storage, network or approval endpoints', async () => {
  const source = await read('src/features/yasuragi/lib/practice-v2-editor-history.ts');
  assert.doesNotMatch(source, /\bfetch\s*\(|localStorage|sessionStorage|\bpublish\s*\(|\brelease\s*\(/);
  assert.match(source, /MAX_V2_EDITOR_HISTORY = 50/);
});
