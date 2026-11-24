import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { YASURAGI_V2_UX_DEMO } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';
import { cloneV2EditorScript } from '../src/features/yasuragi/lib/practice-v2-editor.ts';
import { applyV2StructureAction, getV2BranchSummary } from '../src/features/yasuragi/lib/practice-v2-structure.ts';
const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const copy = () => cloneV2EditorScript(YASURAGI_V2_UX_DEMO);
const check = script => assert.equal(inspectPracticeV2(script).report.ok, true);

test('UX04b: insert hold after selected linear node and preserve both prestart paths and original record', () => {
  const old = JSON.stringify(YASURAGI_V2_UX_DEMO);
  const result = applyV2StructureAction(copy(), 'movement', 'add_hold');
  assert.equal(result.ok, true, result.error);
  const movement = result.script.nodes.find(node => node.id === 'movement');
  const inserted = result.script.nodes.find(node => node.id === result.selectedId);
  assert.equal(movement.nextNodeId, inserted.id);
  assert.equal(inserted.nextNodeId, 'transition_sample');
  assert.equal(inserted.type, 'hold');
  check(result.script);
  assert.equal(JSON.stringify(YASURAGI_V2_UX_DEMO), old);
});

test('UX04b: insert a two-image standard sequence and a transition, both ordered and validator-compliant', () => {
  const standard = applyV2StructureAction(copy(), 'rest', 'add_sequence');
  assert.equal(standard.ok, true, standard.error);
  const node = standard.script.nodes.find(item => item.id === standard.selectedId);
  assert.equal(node.type, 'sequence');
  assert.equal(node.presentation, 'standard');
  assert.equal(new Set(node.poseIds).size, node.poseIds.length);
  const transition = applyV2StructureAction(standard.script, node.id, 'add_transition');
  assert.equal(transition.ok, true, transition.error);
  assert.equal(transition.script.nodes.find(item => item.id === transition.selectedId).presentation, 'transition');
  check(transition.script);
});

test('UX04b: clone keeps local scripted cues and timing but gives a distinct node and correct continuation', () => {
  const result = applyV2StructureAction(copy(), 'movement', 'duplicate');
  assert.equal(result.ok, true, result.error);
  const original = result.script.nodes.find(item => item.id === 'movement');
  const clone = result.script.nodes.find(item => item.id === result.selectedId);
  assert.notEqual(original.id, clone.id);
  assert.deepEqual(original.guidance.cues, clone.guidance.cues);
  assert.deepEqual(original.timing, clone.timing);
  assert.equal(clone.nextNodeId, 'transition_sample');
  assert.equal(original.nextNodeId, clone.id);
  check(result.script);
});

test('UX04b: move up/down only on one-to-one chain without changing branch option targets', () => {
  const original = copy();
  const originalOptions = JSON.stringify(original.entry);
  const up = applyV2StructureAction(original, 'rest', 'move_up');
  assert.equal(up.ok, true, up.error);
  assert.equal(up.script.nodes.find(item => item.id === 'movement').nextNodeId, 'rest');
  assert.equal(up.script.nodes.find(item => item.id === 'rest').nextNodeId, 'transition_sample');
  assert.equal(JSON.stringify(up.script.entry), originalOptions);
  check(up.script);
  const down = applyV2StructureAction(up.script, 'rest', 'move_down');
  assert.equal(down.ok, true, down.error);
  assert.equal(down.script.nodes.find(item => item.id === 'movement').nextNodeId, 'transition_sample');
  check(down.script);
});

test('UX04b: remove a regular unit by bypass, but not shared route join', () => {
  const result = applyV2StructureAction(copy(), 'transition_sample', 'remove');
  assert.equal(result.ok, true, result.error);
  assert.equal(result.script.nodes.some(node => node.id === 'transition_sample'), false);
  assert.equal(result.script.nodes.find(node => node.id === 'movement').nextNodeId, 'rest');
  check(result.script);
  const shared = applyV2StructureAction(copy(), 'movement', 'remove');
  assert.equal(shared.ok, false);
  assert.match(shared.error, /több útvonalról/);
});

test('UX04b: refuses replacing a branch or non-linear step', () => {
  const original = copy();
  assert.equal(applyV2StructureAction(original, 'choice', 'duplicate').ok, false);
  assert.equal(applyV2StructureAction(original, 'catalogue', 'add_hold').ok, false);
  assert.equal(applyV2StructureAction(original, 'movement', 'move_up').ok, false);
  assert.equal(applyV2StructureAction(original, 'seated_intro', 'move_down').ok, false);
});

test('UX04b: refuses duration overflow, invalid draft and missing distinct pose images without mutation', () => {
  const original = copy();
  const before = JSON.stringify(original);
  const huge = copy();
  for (const node of huge.nodes) if (node.type === 'hold' || node.type === 'sequence') {
    if (node.timing.mode === 'fixed') node.timing.durationSec = 13900;
  }
  assert.equal(applyV2StructureAction(huge, 'rest', 'add_hold').ok, false);
  const broken = copy();
  broken.nodes.find(node => node.id === 'rest').nextNodeId = 'missing';
  assert.equal(applyV2StructureAction(broken, 'rest', 'duplicate').ok, false);
  const onePose = copy();
  onePose.entry = { type: 'direct', nextNodeId: 'seated_intro' };
  onePose.nodes = [onePose.nodes.find(node => node.id === 'seated_intro')];
  onePose.nodes[0].nextNodeId = 'END';
  onePose.nodes[0].timing.durationSec = 65;
  assert.equal(inspectPracticeV2(onePose).report.ok, true);
  const noSequence = applyV2StructureAction(onePose, 'seated_intro', 'add_sequence');
  assert.equal(noSequence.ok, false);
  assert.match(noSequence.error, /két különböző/);
  assert.equal(JSON.stringify(original), before);
});

test('UX04b: branch summary is informative only, keeps default and blocked labels', () => {
  const base = copy();
  const entry = getV2BranchSummary(base, 'entry');
  assert.equal(entry.length, 2);
  assert.equal(entry[0].default, true);
  assert.equal(entry[1].target, 'tabletop_intro');
  const branch = getV2BranchSummary(base, 'choice');
  assert.equal(branch[0].target, 'END');
  assert.equal(branch[0].default, true);
  assert.deepEqual(getV2BranchSummary(base, 'rest'), []);
});

test('UX04b: UI hooks, private-only persistence boundary and accessible controls', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const css = await read('src/features/yasuragi/styles/YasuragiV2VisualEditor.module.css');
  assert.match(editor, /applyV2StructureAction/);
  assert.match(editor, /getV2BranchSummary/);
  assert.match(editor, /aria-label="Egység szerkezeti műveletei"/);
  assert.match(editor, /aria-label="Választási útvonalak"/);
  assert.match(editor, /structureAction\("remove"\)/);
  assert.match(editor, /window.confirm/);
  assert.match(editor, /action: "preview" \| "save"/);
  assert.doesNotMatch(editor, /localStorage|sessionStorage|action: "publish"/);
  assert.match(css, /structureActions/);
  assert.match(css, /branchSummary/);
  assert.match(css, /focus-visible/);
});
