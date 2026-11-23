import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { YASURAGI_V2_UX_DEMO } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';
import { createV2Session, reduceV2Session, viewV2Session } from '../src/features/yasuragi/lib/practice-v2-runtime.ts';

const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const script = YASURAGI_V2_UX_DEMO;
const move = (session, event) => reduceV2Session(script, session, event);
const advance = (session, seconds) => {
  let next = session;
  for (let i = 0; i < seconds; i++) next = move(next, { type: 'tick', deltaMs: 1000 });
  return next;
};

test('UX03b: private demo remains validator-compatible with a 3-image transition and equipment cue', () => {
  const { report } = inspectPracticeV2(script);
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  assert.equal(script.status, 'draft');
  const transition = script.nodes.find(node => node.id === 'transition_sample');
  assert.equal(transition?.type, 'sequence');
  assert.equal(transition.presentation, 'transition');
  assert.equal(transition.poseIds.length, 3);
  assert.equal(script.nodes.find(node => node.id === 'rest')?.guidance.equipment?.[0]?.catalogKey, 'takaró');
});

test('UX03b: one-tap Kész keeps the authored exit, preserves three-image order and resolves the default path', () => {
  let state = createV2Session(script);
  state = move(state, { type: 'pick_entry', optionId: 'seated' });
  state = move(state, { type: 'start' });
  assert.equal(state.nodeId, 'seated_intro');
  state = advance(state, 20);
  assert.equal(state.nodeId, 'movement');
  assert.deepEqual(viewV2Session(script, state).visiblePoseIds, ['pose_cat_pose', 'pose_cow_pose']);
  state = advance(state, 8);
  assert.equal(viewV2Session(script, state).text.kind, 'M');
  state = move(state, { type: 'finish' });
  assert.equal(viewV2Session(script, state).text.kind, 'exit');
  state = advance(state, 12);
  assert.equal(state.nodeId, 'transition_sample');
  assert.deepEqual(viewV2Session(script, state).visiblePoseIds, ['pose_cat_pose', 'pose_cow_pose', 'pose_childs_pose']);
  state = advance(state, 12);
  assert.equal(state.nodeId, 'rest');
  state = advance(state, 25);
  assert.equal(state.phase, 'decision');
  assert.equal(viewV2Session(script, state).options.length, 2);
  const paused = move(state, { type: 'pause', reason: 'manual' });
  assert.equal(advance(paused, 12).nodeId, 'choice');
  state = advance(state, 12);
  assert.equal(state.phase, 'completed');
  assert.equal(state.chosenOptions.choice, 'end');
});

test('UX03b: visible choice cards, honest default label and no fake countdown or persisted progress', async () => {
  const player = await read('src/features/yasuragi/components/YasuragiV2Player.tsx');
  const css = await read('src/features/yasuragi/styles/YasuragiV2Player.module.css');
  assert.match(player, /styles\.decisionChoiceStage/);
  assert.match(player, /styles\.decisionScene/);
  assert.match(player, /optionCard\(option, false, \(\) => send\(\{ type: "choose_option"/);
  assert.match(player, /const defaultChoice = node\?\.type === "choice"/);
  assert.match(player, /Ha nem választasz, innen folytatódik:/);
  assert.match(player, /disabled=\{exitDialog \|\| \(view\.phase === "decision" && view\.paused\)\}/);
  assert.doesNotMatch(player, /decisionArtwork|localStorage|sessionStorage|publishPractice|navigator\.sendBeacon/);
  assert.match(css, /\.decisionChoiceStage \.option/);
});

test('UX03b: guidance, info and equipment remain distinct without altering timing semantics', async () => {
  const player = await read('src/features/yasuragi/components/YasuragiV2Player.tsx');
  const css = await read('src/features/yasuragi/styles/YasuragiV2Player.module.css');
  assert.match(player, /view\.text\?\.kind === "M" \? "MOST FIGYELJ ERRE"/);
  assert.match(player, /className=\{`\$\{styles\.primaryText\} \$\{view\.text\?\.kind === "M" \? styles\.activeCue/);
  assert.match(player, /aria-live="polite" aria-atomic="true"/);
  assert.match(player, /Pózinformáció · a gyakorlás ideje szünetel/);
  assert.match(player, /ESZKÖZTIPP · NEM ÁLLÍTJA MEG AZ ÓRÁT/);
  assert.match(player, /aria-controls="yasuragi-equipment-tip"/);
  assert.match(player, /send\(\{ type: "pause", reason: "pose_info" \}\)/);
  assert.match(player, /send\(\{ type: "resume", reason: "pose_info" \}\)/);
  assert.match(css, /\.activeCue \{/);
  assert.match(css, /\.equipmentEyebrow \{/);
});

test('UX03b: neutral end screen and small-screen ordered pose layout preserve the UX03a layout study', async () => {
  const player = await read('src/features/yasuragi/components/YasuragiV2Player.tsx');
  const css = await read('src/features/yasuragi/styles/YasuragiV2Player.module.css');
  const route = await read('src/app/admin/yasuragi/practices/v2/demo/page.tsx');
  const preview = await read('src/app/admin/yasuragi/practices/v2/preview/[draftId]/page.tsx');
  assert.match(player, /A gyakorlás véget ért\. Maradhatsz még egy pillanatra/);
  assert.match(player, /Vissza a Műhelybe/);
  assert.match(player, /endHeadingRef\.current\?\.focus\(\)/);
  assert.match(player, /node\?\.type === "sequence" && <span className=\{styles\.poseOrder\}/);
  assert.match(player, /view\.visiblePoseIds\.length >= 2 \? styles\.multiPose/);
  assert.match(css, /\.multiPose \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 420px\)/);
  assert.match(css, /orientation: landscape/);
  assert.match(player, /showCenterFinish = layoutStudy && finishPlacement === "center"/);
  assert.match(route, /layoutStudy/);
  assert.doesNotMatch(preview, /layoutStudy/);
});
