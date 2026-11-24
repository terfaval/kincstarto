import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { YASURAGI_V2_UX_DEMO } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
import { cloneV2EditorScript } from '../src/features/yasuragi/lib/practice-v2-editor.ts';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';
import { applyV2BranchAction, getV2RejoinCandidates } from '../src/features/yasuragi/lib/practice-v2-branches.ts';
const copy = () => cloneV2EditorScript(YASURAGI_V2_UX_DEMO);
const assertValid = script => assert.equal(inspectPracticeV2(script).report.ok, true, JSON.stringify(inspectPracticeV2(script).report.errors));
const run = (script, action) => applyV2BranchAction(script, action);
const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('UX04c: deliberately chosen rejoin is on the authored default suffix', () => {
  const script = copy();
  assert.deepEqual(getV2RejoinCandidates(script, 'transition_sample'), ['transition_sample', 'rest', 'choice', 'END']);
  const old = JSON.stringify(script);
  const invalid = run(script, {kind:'insert_choice', selectedId:'movement', unit:'hold', rejoinId:'seated_intro'});
  assert.equal(invalid.ok, false);
  assert.equal(JSON.stringify(script), old);
});

test('UX04c: new mid-practice choice retains default route, creates an explicit alternative join', () => {
  const original = copy();
  const before = JSON.stringify(original);
  const result = run(original, {kind:'insert_choice', selectedId:'rest', unit:'hold', rejoinId:'choice'});
  assert.equal(result.ok, true, result.error);
  const decision = result.script.nodes.find(n => n.id === result.selectedId);
  assert.equal(decision.type, 'choice');
  assert.equal(result.script.nodes.find(n => n.id === 'rest').nextNodeId, decision.id);
  assert.equal(decision.durationSec, 20);
  assert.equal(decision.options.find(o => o.id === decision.defaultOptionId).nextNodeId, 'choice');
  const alternate = result.script.nodes.find(n => n.id === decision.options[1].nextNodeId);
  assert.equal(alternate.type, 'hold');
  assert.equal(alternate.nextNodeId, 'choice');
  assertValid(result.script);
  assert.equal(JSON.stringify(original), before);
});

test('UX04c: transition alternative has two ordered poses and explicit later meeting point', () => {
  const result = run(copy(), {kind:'insert_choice', selectedId:'movement', unit:'transition', rejoinId:'rest'});
  assert.equal(result.ok, true, result.error);
  const decision = result.script.nodes.find(n => n.id === result.selectedId);
  const alternate = result.script.nodes.find(n => n.id === decision.options[1].nextNodeId);
  assert.equal(alternate.type, 'sequence');
  assert.equal(alternate.presentation, 'transition');
  assert.equal(alternate.poseIds.length, 2);
  assert.equal(alternate.nextNodeId, 'rest');
  assertValid(result.script);
});

test('UX04c: direct entry can become an untimed prestart choice without resurrecting removed nodes', () => {
  const script = copy();
  script.entry = {type:'direct', nextNodeId:'seated_intro'};
  script.nodes = script.nodes.filter(n => n.id !== 'tabletop_intro');
  assertValid(script);
  const result = run(script, {kind:'enable_prestart', selectedId:'entry', unit:'hold', rejoinId:'movement'});
  assert.equal(result.ok, true, result.error);
  assert.equal(result.script.entry.type, 'prestart_choice');
  assert.equal('durationSec' in result.script.entry, false);
  assert.equal(result.script.entry.options[0].nextNodeId, 'seated_intro');
  const alt = result.script.nodes.find(n => n.id === result.script.entry.options[1].nextNodeId);
  assert.equal(alt.nextNodeId, 'movement');
  assertValid(result.script);
});

test('UX04c: active option target and default can be explicitly changed', () => {
  const script = copy();
  const target = run(script, {kind:'set_target', selectedId:'choice', optionId:'end', targetId:'extra'});
  assert.equal(target.ok, true, target.error);
  assertValid(target.script);
  const replacement = run(target.script, {kind:'set_default', selectedId:'choice', optionId:'extra'});
  assert.equal(replacement.ok, true, replacement.error);
  assert.equal(replacement.script.nodes.find(n=>n.id==='choice').defaultOptionId, 'extra');
  assertValid(replacement.script);
});

test('UX04c: reject cycles and orphaned branch after retarget without mutating source', () => {
  const script = copy();
  const before = JSON.stringify(script);
  const cyclic = run(script, {kind:'set_target', selectedId:'choice', optionId:'extra', targetId:'rest'});
  assert.equal(cyclic.ok, false);
  assert.match(cyclic.error, /körkörös|kör/i);
  const orphan = run(script, {kind:'set_target', selectedId:'choice', optionId:'extra', targetId:'END'});
  assert.equal(orphan.ok, false);
  assert.match(orphan.error, /érhető el/i);
  assert.equal(JSON.stringify(script), before);
});

test('UX04c: add and remove third option, respecting two-option minimum and default', () => {
  const script = copy();
  const added = run(script, {kind:'add_option', selectedId:'choice', targetId:'extra'});
  assert.equal(added.ok, true, added.error);
  const choice = added.script.nodes.find(n => n.id === 'choice');
  assert.equal(choice.options.length, 3);
  assertValid(added.script);
  const appended = choice.options[2];
  const removed = run(added.script, {kind:'remove_option', selectedId:'choice', optionId:appended.id});
  assert.equal(removed.ok, true, removed.error);
  assertValid(removed.script);
  assert.equal(run(script, {kind:'remove_option', selectedId:'choice', optionId:'extra'}).ok, false);
  assert.equal(run(added.script, {kind:'remove_option', selectedId:'choice', optionId:'end'}).ok, false);
});

test('UX04c: cannot silently orphan a protected exclusive branch when removing an option', () => {
  const original = copy();
  const branched = run(original, {kind:'insert_choice', selectedId:'rest', unit:'hold', rejoinId:'choice'});
  assert.equal(branched.ok, true, branched.error);
  const result = run(branched.script, {kind:'add_option', selectedId:branched.selectedId, targetId:'choice'});
  assert.equal(result.ok, true, result.error);
  const attempt = run(result.script, {kind:'remove_option', selectedId:branched.selectedId, optionId:'alternative'});
  assert.equal(attempt.ok, false);
  assert.match(attempt.error, /érhető el/i);
});

test('UX04c: blocked route cannot be default and image can only use known poses', () => {
  const script = copy();
  const blocked = run(script, {kind:'set_availability', selectedId:'choice', optionId:'extra', availability:'blocked_missing_pose'});
  assert.equal(blocked.ok, true, blocked.error);
  assert.equal(run(blocked.script, {kind:'set_default', selectedId:'choice', optionId:'extra'}).ok, false);
  assert.equal(run(script, {kind:'set_availability', selectedId:'choice', optionId:'end', availability:'blocked_missing_pose'}).ok, false);
  assert.equal(run(script, {kind:'set_image', selectedId:'choice', optionId:'extra', poseId:'unknown_pose'}).ok, false);
  assert.equal(run(script, {kind:'set_image', selectedId:'choice', optionId:'extra', poseId:'pose_cat_pose'}).ok, true);
});

test('UX04c: caps, invalid draft and non-choice actions fail closed', () => {
  const original = copy();
  const prior = JSON.stringify(original);
  assert.equal(run(original, {kind:'set_default', selectedId:'rest', optionId:'extra'}).ok, false);
  const broken = copy();
  broken.nodes.find(n=>n.id==='rest').nextNodeId = 'missing';
  assert.equal(run(broken, {kind:'add_option', selectedId:'choice', targetId:'extra'}).ok, false);
  let script = copy();
  for (let i = 0; i < 6; i++) {
    const result = run(script, {kind:'add_option', selectedId:'choice', targetId:'extra'});
    assert.equal(result.ok, true, result.error);
    script = result.script;
  }
  assert.equal(run(script, {kind:'add_option', selectedId:'choice', targetId:'END'}).ok, false);
  assert.equal(JSON.stringify(original), prior);
});

test('UX04c: UI and API remain private, no graph persistence bypass or public publication', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const css = await read('src/features/yasuragi/styles/YasuragiV2VisualEditor.module.css');
  assert.match(editor, /applyV2BranchAction/);
  assert.match(editor, /getV2RejoinCandidates/);
  assert.match(editor, /aria-label="Új választási ág létrehozása"/);
  assert.match(editor, /Folytatási cél \/ újracsatlakozás/);
  assert.match(editor, /Alapfolytatásnak/);
  assert.match(editor, /kind: "remove_option"/);
  assert.match(editor, /action: "preview" \| "save"/);
  assert.doesNotMatch(editor, /localStorage|sessionStorage|action: "publish"/);
  assert.match(css, /branchBuilder/);
  assert.match(css, /focus-visible/);
});
