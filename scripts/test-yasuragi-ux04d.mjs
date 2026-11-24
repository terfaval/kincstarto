import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { YASURAGI_V2_UX_DEMO } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
import { cloneV2EditorScript, canSaveV2EditorScript } from '../src/features/yasuragi/lib/practice-v2-editor.ts';
import { getV2EditorialBranchLanes, getV2CueWindows, replaceV2VisiblePose } from '../src/features/yasuragi/lib/practice-v2-editor-ergonomics.ts';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';
const copy = () => cloneV2EditorScript(YASURAGI_V2_UX_DEMO);
const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');

const valid = script => assert.equal(inspectPracticeV2(script).report.ok, true, JSON.stringify(inspectPracticeV2(script).report.errors));

test('UX04d: branch lanes expose authored choices, default, blocked and meeting point, without mutation', () => {
  const script = copy();
  const before = JSON.stringify(script);
  const lanes = getV2EditorialBranchLanes(script);
  assert.ok(lanes.length >= 2);
  assert.ok(lanes.some(lane => lane.isDefault));
  for (const lane of lanes) {
    assert.ok(lane.ownerId && lane.optionId && lane.label);
    assert.equal(lane.blocked, script.nodes.find(n => n.id === lane.ownerId)?.options.find(o => o.id === lane.optionId)?.availability === 'blocked_missing_pose');
    assert.ok(lane.pathIds.length <= script.nodes.length);
  }
  assert.equal(JSON.stringify(script), before);
});

test('UX04d: branch lane view terminates on an invalid loop without becoming a route engine', () => {
  const script = copy();
  const choice = script.nodes.find(n => n.type === 'choice');
  choice.options.find(o => o.id !== choice.defaultOptionId).nextNodeId = choice.id;
  const lanes = getV2EditorialBranchLanes(script);
  assert.ok(lanes.some(lane => lane.ownerId === choice.id && lane.joinId === null));
});

test('UX04d: timeline percentages preserve authored seconds and sort the display only', () => {
  const script = copy();
  const unit = script.nodes.find(node => node.type !== 'choice' && node.guidance.cues.length > 0);
  const before = JSON.stringify(unit.guidance.cues);
  const { activeSec, windows } = getV2CueWindows(unit);
  assert.ok(activeSec > 0);
  assert.ok(windows.length > 0);
  assert.ok(windows.every(item => item.startPercent >= 0 && item.startPercent <= 100));
  assert.deepEqual(windows.map(item => item.atSec), [...windows.map(item => item.atSec)].sort((a, b) => a - b));
  assert.equal(JSON.stringify(unit.guidance.cues), before);
});

test('UX04d: cue timeline flags an impossible start and stays bounded', () => {
  const script = copy();
  const unit = script.nodes.find(node => node.type !== 'choice' && node.guidance.cues.length > 0);
  unit.guidance.cues[0].latestStartLocalSec = 999999;
  const value = getV2CueWindows(unit);
  assert.equal(value.windows.find(item => item.id === unit.guidance.cues[0].id).valid, false);
  assert.ok(value.windows.every(item => item.startPercent <= 100 && item.minimumPercent <= 100 && item.windowPercent <= 100));
});

test('UX04d: swaps a known illustrated pose in a hold without changing the input or route', () => {
  const script = copy();
  const node = script.nodes.find(node => node.type === 'hold' && !node.guidance.cues.some(c => c.poseIds?.includes(node.poseId)));
  const known = [...new Set(script.nodes.flatMap(n => n.type === 'hold' ? [n.poseId] : n.type === 'sequence' ? n.poseIds : []))];
  const candidate = known.find(id => id !== node.poseId && !node.alternatives?.includes(id));
  assert.ok(candidate);
  const before = JSON.stringify(script);
  const result = replaceV2VisiblePose(script, node.id, 0, candidate, known);
  assert.equal(result.ok, true, result.error);
  assert.equal(result.script.nodes.find(n => n.id === node.id).poseId, candidate);
  valid(result.script);
  assert.equal(JSON.stringify(script), before);
  assert.equal(canSaveV2EditorScript(JSON.stringify(result.script), before, '', true, false), false);
});

test('UX04d: repeated image, unknown pose and invalid slot are rejected', () => {
  const script = copy();
  const seq = script.nodes.find(node => node.type === 'sequence');
  const before = JSON.stringify(script);
  const known = seq.poseIds;
  assert.equal(replaceV2VisiblePose(script, seq.id, 0, 'not-known', known).ok, false);
  assert.equal(replaceV2VisiblePose(script, seq.id, 0, known[1], known).ok, false);
  assert.equal(replaceV2VisiblePose(script, seq.id, 100, known[0], known).ok, false);
  assert.equal(JSON.stringify(script), before);
});

test('UX04d: pose-scoped M instructions and substitutions are not silently retargeted', () => {
  const script = copy();
  const node = script.nodes.find(node => node.type === 'hold');
  const original = node.poseId;
  const known = [...new Set(script.nodes.flatMap(n => n.type === 'hold' ? [n.poseId] : n.type === 'sequence' ? n.poseIds : []))];
  const candidate = known.find(id => id !== original && !node.alternatives?.includes(id));
  node.guidance.cues.push({id:'specific_test',atLocalSec:0,latestStartLocalSec:0,minVisibleSec:2,maxVisibleSec:3,text:{full:'Test',mini:'Test'},poseIds:[original]});
  assert.equal(replaceV2VisiblePose(script, node.id, 0, candidate, known).ok, false);
  const seq = script.nodes.find(n => n.type === 'sequence');
  const other = known.find(id => !seq.poseIds.includes(id));
  if (other) {
    seq.substitutions = [{atIndex:0,poseIds:[other]}];
    const candidate2 = known.find(id => !seq.poseIds.includes(id) && id !== other);
    if (candidate2) assert.equal(replaceV2VisiblePose(script, seq.id, 0, candidate2, known).ok, false);
  }
});

test('UX04d: visual controls do not add storage or publication and retain editor verification gate', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const css = await read('src/features/yasuragi/styles/YasuragiV2VisualEditor.module.css');
  assert.match(editor, /getV2EditorialBranchLanes/);
  assert.match(editor, /getV2CueWindows/);
  assert.match(editor, /replaceV2VisiblePose/);
  assert.match(editor, /aria-label="Választási útvonalak és találkozások"/);
  assert.match(editor, /aria-label="M-instrukciók idővonala"/);
  assert.match(editor, /Ászana keresése/);
  assert.match(editor, /action: "preview" \| "save"/);
  assert.doesNotMatch(editor, /localStorage|sessionStorage|action: "publish"/);
  assert.match(css, /posePickerResults/);
  assert.match(css, /cueRail/);
  assert.match(css, /focus-visible/);
});
