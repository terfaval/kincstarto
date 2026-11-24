import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { YASURAGI_V2_UX_DEMO } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
import { cloneV2EditorScript } from '../src/features/yasuragi/lib/practice-v2-editor.ts';
import { createV2SelfPacedUnit } from '../src/features/yasuragi/lib/practice-v2-new-self-paced.ts';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';
const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const copy = () => cloneV2EditorScript(YASURAGI_V2_UX_DEMO);
const text = (full = 'Kényelmesen helyezkedj el, és figyeld meg a légzésed ritmusát.', mini = 'Figyeld a légzésed.') => ({ full, mini });
const setup = (changes = {}) => ({
  guidanceText: text('Engedd a testet kényelmesen tartani a pozícióban.', 'Kényelmesen maradj.'),
  timing: { maxActiveSec: 25, typicalActiveSec: 15, exitDurationSec: 12,
    exitText: text('Lassan engedd el a tartást, majd rendezd vissza a végtagjaid.', 'Lassan engedd el.'), ...changes },
});
const select = (ids, allowed = ids) => ({ poseIds: ids, allowedPoseIds: allowed });
const created = result => result.script.nodes.find(node => node.id === result.selectedId);

test('UX04h: pose-first new self-paced hold contains independent T and mandatory exit', () => {
  const source = copy(), original = JSON.stringify(source);
  const result = createV2SelfPacedUnit(source, 'rest', 'hold', select(['catalogue_pose_90']), setup());
  assert.equal(result.ok, true, result.error);
  assert.equal(created(result).poseId, 'catalogue_pose_90');
  assert.equal(created(result).timing.mode, 'self_paced');
  assert.equal(created(result).timing.maxActiveSec, 25);
  assert.equal(created(result).timing.typicalActiveSec, 15);
  assert.equal(created(result).timing.exit.durationSec, 12);
  assert.equal(created(result).guidance.t.full, setup().guidanceText.full);
  assert.notEqual(created(result).timing.exit.text.full, created(result).guidance.t.full);
  assert.equal(result.script.nodes.find(node => node.id === 'rest').nextNodeId, result.selectedId);
  assert.equal(inspectPracticeV2(result.script).report.ok, true);
  assert.equal(JSON.stringify(source), original);
});

test('UX04h: selected image order and transition presentation remain intact', () => {
  for (const kind of ['sequence', 'transition']) {
    const source = copy();
    const result = createV2SelfPacedUnit(source, 'rest', kind, select(['outside_pose_a', 'outside_pose_b']), setup());
    assert.equal(result.ok, true, result.error);
    assert.equal(created(result).type, 'sequence');
    assert.deepEqual(created(result).poseIds, ['outside_pose_a', 'outside_pose_b']);
    assert.equal(created(result).presentation, kind === 'transition' ? 'transition' : 'standard');
    assert.equal(created(result).timing.mode, 'self_paced');
  }
});

test('UX04h: T and exit copy are independently required; invalid timing fails without mutations', () => {
  const source = copy(), before = JSON.stringify(source);
  const errors = [
    { ...setup(), guidanceText: text(' ', 'Jó') },
    { ...setup(), guidanceText: text('Tartás', ' ') },
    { ...setup(), guidanceText: text('a'.repeat(1801), 'Rövid') },
    { ...setup(), timing: { ...setup().timing, exitText: text(' ', 'Kilépés') } },
    { ...setup(), timing: { ...setup().timing, exitText: text('Kilépés', ' ') } },
    setup({ typicalActiveSec: 40 }),
    setup({ exitDurationSec: 0 }),
    setup({ maxActiveSec: 0 }),
    setup({ maxActiveSec: 25.5 }),
  ];
  for (const candidate of errors) {
    const result = createV2SelfPacedUnit(source, 'rest', 'hold', select(['new_pose']), candidate);
    assert.equal(result.ok, false, JSON.stringify(candidate));
  }
  assert.equal(JSON.stringify(source), before);
});

test('UX04h: disallowed or repeated images, and choice target, reject atomically', () => {
  const source = copy(), before = JSON.stringify(source);
  for (const args of [
    ['hold', select(['unavailable_pose'], ['some_other_pose'])],
    ['sequence', select(['x', 'x'])],
    ['transition', select(['x'])],
  ]) assert.equal(createV2SelfPacedUnit(source, 'rest', args[0], args[1], setup()).ok, false);
  assert.equal(createV2SelfPacedUnit(source, 'choice', 'hold', select(['okay_pose']), setup()).ok, false);
  assert.equal(JSON.stringify(source), before);
});

test('UX04h: invalid original graph and overlong final route both fail closed', () => {
  const invalid = copy();
  invalid.nodes.find(node => node.id === 'rest').nextNodeId = 'not-a-node';
  assert.equal(createV2SelfPacedUnit(invalid, 'rest', 'hold', select(['new_pose']), setup()).ok, false);
  const long = copy();
  long.nodes.find(node => node.id === 'seated_intro').timing.durationSec = 7000;
  long.nodes.find(node => node.id === 'rest').timing.durationSec = 7000;
  assert.equal(inspectPracticeV2(long).report.ok, true);
  const before = JSON.stringify(long);
  const result = createV2SelfPacedUnit(long, 'rest', 'hold', select(['new_pose']), setup({ maxActiveSec: 7200, typicalActiveSec: 7200, exitDurationSec: 300 }));
  assert.equal(result.ok, false);
  assert.equal(JSON.stringify(long), before);
});

test('UX04h: UI has deliberate timing choice, mandatory authored copy and final confirmation', async () => {
  const ui = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const css = await read('src/features/yasuragi/styles/YasuragiV2VisualEditor.module.css');
  assert.match(ui, /function NewUnitComposer/);
  assert.match(ui, /Saját ritmus · Kész/);
  assert.match(ui, /T · Új szakasz alapvezetése/);
  assert.match(ui, /Kilépési átvezetés · külön megírt szöveg/);
  assert.match(ui, /timingMode === "self_paced" && !validSelfPaced/);
  assert.match(ui, /createV2SelfPacedUnit\(script, selected/);
  assert.match(ui, /<SelfPacedComposer/);
  assert.match(ui, /canSaveV2EditorScript/);
  assert.match(css, /newUnitSelfPaced/);
  assert.match(css, /max-width:420px/);
});

test('UX04h: editor helper has no persistence, publish, or runtime mutation', async () => {
  const lib = await read('src/features/yasuragi/lib/practice-v2-new-self-paced.ts');
  assert.match(lib, /applyV2StructureAction\(/);
  assert.match(lib, /convertV2UnitToSelfPaced\(/);
  assert.match(lib, /inspectPracticeV2\(converted.script\)/);
  assert.doesNotMatch(lib, /fetch\(|localStorage|sessionStorage|writeFile|\bpublish\b/);
  assert.equal((await read('src/features/yasuragi/lib/practice-v2-runtime.ts')).length > 0, true);
});
