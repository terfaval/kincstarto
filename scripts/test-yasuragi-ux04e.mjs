import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildV2EditorPoseCatalogue, MAX_V2_EDITOR_CATALOGUE } from '../src/features/yasuragi/lib/practice-v2-pose-catalogue.ts';
import { YASURAGI_V2_UX_DEMO } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
import { cloneV2EditorScript } from '../src/features/yasuragi/lib/practice-v2-editor.ts';
import { applyV2BranchAction } from '../src/features/yasuragi/lib/practice-v2-branches.ts';
import { replaceV2VisiblePose } from '../src/features/yasuragi/lib/practice-v2-editor-ergonomics.ts';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';

const source = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const preview = (id, name, imageUrl, validated = false) => ({ id, name, imageUrl, validated });
const script = () => cloneV2EditorScript(YASURAGI_V2_UX_DEMO);

test('UX04e: bounded catalogue keeps safely resolved active images and the actual validated flag', () => {
  const list = {
    a: preview('pose_first', 'Z', '/yogi-images/z.png', false),
    b: preview('pose_second', 'Á', '/api/yogi-knowledge/image-proxy?url=https%3A%2F%2Ftest', true),
    c: preview('pose_missing', 'B', ''),
    d: preview('pose_bad', 'C', 'https://untrusted.invalid/p.png'),
    e: preview('pose_other', 'D', '//host.invalid/a.png'),
  };
  const before = JSON.stringify(list);
  const result = buildV2EditorPoseCatalogue(list);
  assert.equal(result.activeCount, 5);
  assert.equal(result.withoutImages, 3);
  assert.deepEqual(result.poses.map(p => p.id), ['pose_second', 'pose_first']);
  assert.equal(result.poses[0].validated, true);
  assert.equal(result.poses[1].validated, false);
  assert.equal(JSON.stringify(list), before);
});

test('UX04e: catalogue never silently truncates the full list', () => {
  const previews = Object.fromEntries(Array.from({length:MAX_V2_EDITOR_CATALOGUE+1}, (_,i) => [`key${i}`, preview(`pose_${i}`, `Ászana ${i}`, '/yogi-images/x.png')]));
  assert.throws(() => buildV2EditorPoseCatalogue(previews), /POSE_CATALOGUE_LIMIT/);
});

test('UX04e: a new active illustrated pose can replace a hold without mutating the original practice', () => {
  const original = script();
  const before = JSON.stringify(original);
  const node = original.nodes.find(n => n.type === 'hold' && !n.guidance.cues.some(c => c.poseIds?.includes(n.poseId)));
  assert.ok(node);
  const changed = replaceV2VisiblePose(original, node.id, 0, 'pose_new_from_catalogue', ['pose_new_from_catalogue']);
  assert.equal(changed.ok, true, changed.error);
  assert.equal(changed.script.nodes.find(n => n.id === node.id).poseId, 'pose_new_from_catalogue');
  assert.equal(inspectPracticeV2(changed.script).report.ok, true);
  assert.equal(JSON.stringify(original), before);
});

test('UX04e: choice images require an explicitly allowed catalogue ID; old restrictions remain', () => {
  const original = script();
  const before = JSON.stringify(original);
  const action = {kind:'set_image',selectedId:'choice',optionId:'end',poseId:'pose_catalogue_only'};
  assert.equal(applyV2BranchAction(original, action).ok, false);
  assert.equal(applyV2BranchAction(original, action, ['pose_unrelated']).ok, false);
  const changed = applyV2BranchAction(original, action, ['pose_catalogue_only']);
  assert.equal(changed.ok, true, changed.error);
  assert.equal(changed.script.nodes.find(n => n.id === 'choice').options.find(o => o.id === 'end').imagePoseId, 'pose_catalogue_only');
  assert.equal(inspectPracticeV2(changed.script).report.ok, true);
  assert.equal(JSON.stringify(original), before);
});

test('UX04e: private compact endpoint has auth, no raw pose snapshot, no writes, and no-store', async () => {
  const api = await source('src/app/api/admin/yasuragi/practices/v2/pose-catalogue/route.ts');
  assert.match(api, /requireAdmin\(/);
  assert.match(api, /loadYasuragiPosePreviews\(/);
  assert.match(api, /buildV2EditorPoseCatalogue\(/);
  assert.match(api, /private, no-store/);
  assert.match(api, /not_supported/);
  assert.doesNotMatch(api, /export async function POST|savePractice|writeJsonStore|savePoses/);
});

test('UX04e: editor loads catalogue on demand and preserves private v2 preview/save gate', async () => {
  const editor = await source('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const css = await source('src/features/yasuragi/styles/YasuragiV2VisualEditor.module.css');
  assert.match(editor, /Teljes ászanatár betöltése/);
  assert.match(editor, /\/pose-catalogue/);
  assert.match(editor, /credentials: "same-origin"/);
  assert.match(editor, /setCatalogue\(items\)/);
  assert.match(editor, /Object\.keys\(catalogue \?\? \{\}\)/);
  assert.match(editor, /allPoses/);
  assert.match(editor, /validated/);
  assert.match(editor, /action: "preview" \| "save"/);
  assert.doesNotMatch(editor, /localStorage|sessionStorage|action: "publish"/);
  assert.match(css, /catalogueLoader/);
  assert.match(css, /@media\(max-width:420px\)/);
});
