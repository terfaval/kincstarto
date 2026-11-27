import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  updateAsanaText, updateAsanaList, updateAsanaDuration,
  canSubmitAsana, asanaHasChanges, normalizeAsanaSearch,
} from '../src/features/yasuragi/lib/asana-studio.ts';
const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const pose = JSON.parse(await read('data/yogi/poses.json'))[0];

test('U07: text edit keeps the original canonical pose intact and preserves editorial flags', () => {
  const old = structuredClone(pose);
  const next = updateAsanaText(pose, 'summary', pose.summary + ' Finomhangolt.');
  assert.equal(pose.summary, old.summary);
  assert.notEqual(next.summary, pose.summary);
  for (const key of ['id','slug','status','content_status','validated','mannequin_angled']) {
    assert.deepEqual(next[key], pose[key]);
  }
  assert.equal(asanaHasChanges(pose, next), true);
  assert.equal(asanaHasChanges(pose, structuredClone(pose)), false);
});
test('U07: line editor preserves order, removes empty lines and never touches other pose fields', () => {
  const next = updateAsanaList(pose, 'modifications', ' Első ötlet\r\n\n Második ötlet \n');
  assert.deepEqual(next.modifications, ['Első ötlet', 'Második ötlet']);
  assert.deepEqual(next.mannequin_angled, pose.mannequin_angled);
  assert.notDeepEqual(next.modifications, pose.modifications);
});
test('U07: empty required text/list and impossible duration are blocked before network', () => {
  const empty = updateAsanaText(pose, 'setup', '  ');
  assert.match(canSubmitAsana(empty), /setup/);
  const missing = updateAsanaList(pose, 'attention_points', '\n  \n');
  assert.match(canSubmitAsana(missing), /attention_points/);
  const wrong = updateAsanaDuration(pose, 'max_seconds', 0);
  assert.match(canSubmitAsana(wrong), /időtartam/i);
  assert.equal(canSubmitAsana(pose), null);
});
test('U07: search is accent-insensitive with Hungarian spelling', () => {
  assert.equal(normalizeAsanaSearch('  ÜLŐ PóZ '), 'ulo poz');
});
test('U07: one Shiori-like catalogue+detail editor is default; legacy remains secondary', async () => {
  const source = await read('src/app/admin/yasuragi/asanas/page.tsx');
  assert.match(source, /<YasuragiAsanaStudio initialPoseId=\{poseId\}/);
  assert.match(source, /view === "images" \? <YogiIllustrationManager/);
  assert.match(source, /view === "legacy" \? <main><YogiKnowledgeAdmin/);
  assert.match(source, /await isAdminRequest\(\)/);
  assert.match(source, /robots: \{ index: false, follow: false \}/);
});
test('U07: unchanged guarded data and image APIs are used with revision and expected image ref', async () => {
  const source = await read('src/features/yasuragi/components/YasuragiAsanaStudio.tsx');
  assert.match(source, /"\/api\/admin\/yogi-knowledge\/poses"/);
  assert.match(source, /expectedRevision: revision/);
  assert.match(source, /intent: "save"/);
  assert.match(source, /"\/api\/admin\/yogi-knowledge\/illustration"/);
  assert.match(source, /"expected_asset_ref"/);
  assert.match(source, /setRevision\(result\.revision\)/);
  assert.match(source, /window\.confirm/);
  assert.doesNotMatch(source, /\bintent: "publish"|\/api\/admin\/yasuragi\/practices\/publication/);
});
test('U07: image upload requires review and no outstanding text changes', async () => {
  const source = await read('src/features/yasuragi/components/YasuragiAsanaStudio.tsx');
  assert.match(source, /if \(!selected \|\| !imageFile \|\| !confirmImage \|\| busy \|\| dirty\) return/);
  assert.match(source, /MAX_IMAGE_BYTES = 4 \* 1024 \* 1024/);
  assert.match(source, /document\.addEventListener\("paste"/);
  assert.match(source, /beforeunload/);
  assert.match(source, /history\.replaceState/);
});
test('U07: workshop entry no longer duplicates the three navigation cards', async () => {
  const source = await read('src/features/yasuragi/components/YasuragiWorkshopOverview.tsx');
  assert.doesNotMatch(source, /quickGrid|quickCard/);
  assert.match(source, /shortcutRow/);
  assert.match(source, /href="\/api\/admin\/yasuragi\/authoring-kit\/v2"/);
});
