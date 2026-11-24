import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { YASURAGI_V2_UX_DEMO } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
import { cloneV2EditorScript } from '../src/features/yasuragi/lib/practice-v2-editor.ts';
import { applyV2StructureAction } from '../src/features/yasuragi/lib/practice-v2-structure.ts';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';
const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const copy = () => cloneV2EditorScript(YASURAGI_V2_UX_DEMO);
const selection = (poseIds, allowedPoseIds = poseIds) => ({ poseIds, allowedPoseIds });
const getNew = result => result.script.nodes.find(node => node.id === result.selectedId);

test('UX04f: a previously unused illustrated catalogue pose is inserted directly into a new hold', () => {
  const source = copy(), before = JSON.stringify(source);
  const result = applyV2StructureAction(source, 'rest', 'add_hold', selection(['new_catalogue_pose']));
  assert.equal(result.ok, true, result.error);
  assert.equal(getNew(result).type, 'hold');
  assert.equal(getNew(result).poseId, 'new_catalogue_pose');
  assert.equal(result.script.nodes.find(n => n.id === 'rest').nextNodeId, result.selectedId);
  assert.equal(inspectPracticeV2(result.script).report.ok, true);
  assert.equal(JSON.stringify(source), before);
});

test('UX04f: ordered selected poses survive sequence and transition creation', () => {
  const source = copy();
  const ids = ['outside_pose_second', 'outside_pose_first'];
  const first = applyV2StructureAction(source, 'rest', 'add_sequence', selection(ids));
  assert.equal(first.ok, true, first.error);
  assert.equal(getNew(first).presentation, 'standard');
  assert.deepEqual(getNew(first).poseIds, ids);
  const second = applyV2StructureAction(first.script, first.selectedId, 'add_transition', selection([...ids].reverse()));
  assert.equal(second.ok, true, second.error);
  assert.equal(getNew(second).presentation, 'transition');
  assert.deepEqual(getNew(second).poseIds, [...ids].reverse());
  assert.equal(inspectPracticeV2(second.script).report.ok, true);
});

test('UX04f: rejects unselected, repeated or incorrectly sized pose arrays without mutations', () => {
  const original = copy();
  const originalText = JSON.stringify(original);
  for (const [action, ids] of [['add_hold', []], ['add_hold', ['a', 'b']], ['add_sequence', ['a']], ['add_sequence', ['a', 'a']], ['add_transition', ['a', 'a']]]) {
    const result = applyV2StructureAction(original, 'rest', action, selection(ids));
    assert.equal(result.ok, false, `${action}: ${ids}`);
  }
  assert.equal(JSON.stringify(original), originalText);
});

test('UX04f: rejects ids outside current illustrated inventory, malformed ids and selection on clone', () => {
  const source = copy();
  const invalid = [
    selection(['id_not_loaded'], ['id_other']),
    selection(['ok', '../unsafe'], ['ok', '../unsafe']),
    selection(['ok', 'not_allowed'], ['ok']),
  ];
  for (const item of invalid) assert.equal(applyV2StructureAction(source, 'rest', 'add_sequence', item).ok, false);
  assert.equal(applyV2StructureAction(source, 'rest', 'duplicate', selection(['id'], ['id'])).ok, false);
});

test('UX04f: validator blocks insertion when dynamic route would exceed allowed duration', () => {
  const source = copy();
  for (const node of source.nodes) if (node.type !== 'choice' && node.timing.mode === 'fixed') node.timing.durationSec = 13900;
  const result = applyV2StructureAction(source, 'rest', 'add_hold', selection(['new_catalogue_pose']));
  assert.equal(result.ok, false);
});

test('UX04f: pose-first UI uses a two-stage confirmation, catalogue images and no direct placeholder clicks', async () => {
  const ui = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const css = await read('src/features/yasuragi/styles/YasuragiV2VisualEditor.module.css');
  assert.match(ui, /function NewUnitComposer/);
  assert.match(ui, /aria-label="Új egység képsorrendje"/);
  assert.match(ui, /onCreate=\{(?:\(selectedIds, setup\)|selectedIds) => structureAction/);
  assert.match(ui, /onClick=\{\(\) => setCreateKind\("hold"\)\}/);
  assert.match(ui, /onClick=\{\(\) => setCreateKind\("sequence"\)\}/);
  assert.match(ui, /onClick=\{\(\) => setCreateKind\("transition"\)\}/);
  assert.match(ui, /disabled=\{disabled \|\| !ready(?: \|\| \(timingMode === "self_paced" && !validSelfPaced\))?\}/);
  assert.match(ui, /available = Object.values\(poses\).filter\(pose => pose.imageUrl\)/);
  assert.match(ui, /onLoadCatalogue=\{\(\) => void loadFullCatalogue\(\)\}/);
  assert.doesNotMatch(ui, /onClick=\{\(\) => structureAction\("add_hold"\)\}/);
  assert.match(css, /newUnitComposer/);
  assert.match(css, /max-width:420px/);
  assert.match(css, /newUnitSlots/);
});

test('UX04f: private validation and immutable save remain the only persistence boundary', async () => {
  const ui = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const structure = await read('src/features/yasuragi/lib/practice-v2-structure.ts');
  assert.match(ui, /action: "preview" \| "save"/);
  assert.match(ui, /canSaveV2EditorScript/);
  assert.match(structure, /inspectPracticeV2\(script\)/);
  assert.doesNotMatch(ui, /localStorage|sessionStorage|action: "publish"/);
  assert.doesNotMatch(structure, /fetch\(|localStorage|sessionStorage/);
});
