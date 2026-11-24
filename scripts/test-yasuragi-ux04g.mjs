import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { YASURAGI_V2_UX_DEMO } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
import { cloneV2EditorScript } from '../src/features/yasuragi/lib/practice-v2-editor.ts';
import { convertV2UnitToSelfPaced } from '../src/features/yasuragi/lib/practice-v2-self-paced-editor.ts';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';
const file = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const copy = () => cloneV2EditorScript(YASURAGI_V2_UX_DEMO);
const payload = (changes = {}) => ({ maxActiveSec: 25, typicalActiveSec: 18, exitDurationSec: 12,
  exitText: { full: 'Engedd lassan el a tartást, és helyezkedj kényelmesen a következő szakaszhoz.', mini: 'Finoman engedd el a tartást.' }, ...changes });

test('UX04g: a fixed hold becomes self paced with an explicitly authored, timed exit', () => {
  const source = copy(); const before = JSON.stringify(source);
  const result = convertV2UnitToSelfPaced(source, 'rest', payload());
  assert.equal(result.ok, true, result.error);
  const old = source.nodes.find(node => node.id === 'rest');
  const converted = result.script.nodes.find(node => node.id === 'rest');
  assert.equal(converted.timing.mode, 'self_paced');
  assert.equal(converted.timing.typicalActiveSec, 18);
  assert.equal(converted.timing.maxActiveSec, 25);
  assert.equal(converted.timing.exit.durationSec, 12);
  assert.equal(converted.timing.exit.text.full, payload().exitText.full);
  assert.equal(converted.nextNodeId, old.nextNodeId);
  assert.deepEqual(converted.guidance, old.guidance);
  assert.equal(JSON.stringify(source), before);
  assert.equal(inspectPracticeV2(result.script).report.ok, true);
});

test('UX04g: a fixed ordered movement may be converted without changing pose order', () => {
  const source = copy();
  const converted = convertV2UnitToSelfPaced(source, 'transition_sample', payload({ maxActiveSec: 12, typicalActiveSec: 10 }));
  assert.equal(converted.ok, true, converted.error);
  const original = source.nodes.find(node => node.id === 'transition_sample');
  const next = converted.script.nodes.find(node => node.id === 'transition_sample');
  assert.deepEqual(next.poseIds, original.poseIds);
  assert.equal(next.presentation, original.presentation);
  assert.equal(next.timing.exit.durationSec, 12);
});

test('UX04g: rejects missing authored exit copy, invalid time values, or impossible typical duration', () => {
  const source = copy();
  const before = JSON.stringify(source);
  const wrong = [
    payload({ exitText: { full: '   ', mini: 'Távozás' } }),
    payload({ exitText: { full: 'Lassan elengedjük.', mini: ' ' } }),
    payload({ exitText: { full: 'a'.repeat(1801), mini: 'Rövid.' } }),
    payload({ maxActiveSec: 5, typicalActiveSec: 6 }),
    payload({ typicalActiveSec: 0 }),
    payload({ maxActiveSec: 7201 }),
    payload({ maxActiveSec: 1.5 }),
    payload({ exitDurationSec: 4 }),
    payload({ exitDurationSec: 301 }),
    payload({ exitDurationSec: Number.NaN }),
  ];
  for (const choice of wrong) assert.equal(convertV2UnitToSelfPaced(source, 'rest', choice).ok, false);
  assert.equal(JSON.stringify(source), before);
});

test('UX04g: cannot convert a choice, an already self-paced unit or a missing node', () => {
  const source = copy();
  for (const id of ['choice', 'movement', 'missing']) assert.equal(convertV2UnitToSelfPaced(source, id, payload()).ok, false);
});

test('UX04g: rejects a conversion that would put an existing M cue outside the active window', () => {
  const source = copy();
  const rest = source.nodes.find(node => node.id === 'rest');
  rest.guidance.cues.push({ id: 'rest_scope', atLocalSec: 10, latestStartLocalSec: 15,
    minVisibleSec: 5, maxVisibleSec: 7, text: { full: 'Figyeld meg a légzésed.', mini: 'Légzésfigyelés.' } });
  assert.equal(inspectPracticeV2(source).report.ok, true);
  const before = JSON.stringify(source);
  const result = convertV2UnitToSelfPaced(source, 'rest', payload({ maxActiveSec: 12, typicalActiveSec: 10 }));
  assert.equal(result.ok, false);
  assert.match(result.error, /aktív időablakba/);
  assert.equal(JSON.stringify(source), before);
});

test('UX04g: malformed original draft and excessive total practice time both fail closed', () => {
  const source = copy();
  source.nodes.find(node => node.id === 'rest').nextNodeId = 'not_a_real_node';
  assert.equal(convertV2UnitToSelfPaced(source, 'rest', payload()).ok, false);
  const otherwiseValid = copy();
  otherwiseValid.nodes.find(node => node.id === 'seated_intro').timing.durationSec = 7000;
  otherwiseValid.nodes.find(node => node.id === 'rest').timing.durationSec = 7000;
  assert.equal(inspectPracticeV2(otherwiseValid).report.ok, true);
  const before = JSON.stringify(otherwiseValid);
  const result = convertV2UnitToSelfPaced(otherwiseValid, 'rest', payload({ maxActiveSec: 7200, typicalActiveSec: 7200, exitDurationSec: 300 }));
  assert.equal(result.ok, false);
  assert.equal(JSON.stringify(otherwiseValid), before);
});

test('UX04g: conversion requires a deliberate editor action, leaves existing self-paced fields editable', async () => {
  const ui = await file('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const css = await file('src/features/yasuragi/styles/YasuragiV2VisualEditor.module.css');
  assert.match(ui, /function SelfPacedComposer/);
  assert.match(ui, /Saját ritmusúvá alakítás/);
  assert.match(ui, /onCreate=\{convertToSelfPaced\}/);
  assert.match(ui, /convertV2UnitToSelfPaced\(script, node.id, setup\)/);
  assert.match(ui, /<TextFields label="Kilépési átvezetés/);
  assert.match(ui, /exit\.durationSec/);
  assert.match(ui, /if \(!result\.ok\) \{ setError\(result\.error\);/);
  assert.match(css, /selfPacedComposer/);
  assert.match(css, /max-width:420px/);
});

test('UX04g: conversion library does not write, publish, or alter the v2 runtime', async () => {
  const logic = await file('src/features/yasuragi/lib/practice-v2-self-paced-editor.ts');
  const ui = await file('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  assert.match(logic, /inspectPracticeV2\(next\)/);
  assert.doesNotMatch(logic, /fetch\(|localStorage|sessionStorage|publish|writeFile/);
  assert.match(ui, /canSaveV2EditorScript/);
  assert.match(ui, /action: "preview" \| "save"/);
});
