import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startupHash, startupJson, describeStartup } from '../../src/lib/kclStartupManifest.ts';
import { practiceStartupFiles } from '../../src/lib/kclYasuragiAuthoringCore.ts';
const taskId = '1760000000000-00000000-0000-4000-8000-000000000001';
const draftId = `${taskId}.json`;
function fixture(revision = false) {
  const baseline = revision ? { format: 'yasuragi.practice.v2', practiceId: 'p', nodes: [{ id: 'h' }] } : null;
  const value = { meta: { taskId, createdAt: '2026-12-09T12:00:00Z', kind: revision ? 'revision' : 'new', draftId: revision ? draftId : null, practiceId: revision ? 'p' : null, baselineSha: baseline ? startupHash(JSON.stringify(baseline)) : null, relatedPoseIds: revision ? ['pose_a'] : [], title: 'Próba', catalogueRevision: 'x', limitations: ['Részleges publikus index'] }, kit: { format: 'yasuragi.authoring-kit.v2', poses: [] }, practiceIndex: { drafts: [], publicIndex: [] }, baseline };
  return { ...value, baseSha: startupHash(startupJson(value)) };
}
test('new and revision tasks retain native formats and exact baseline', () => {
  const fresh = practiceStartupFiles(fixture());
  assert.deepEqual(fresh.context.targetIds, []);
  assert.equal(fresh.files.length, 3);
  const task = fixture(true), result = practiceStartupFiles(task);
  assert.deepEqual(result.context.targetIds, ['p']);
  assert.deepEqual(result.context.relatedIds, ['pose_a']);
  assert.deepEqual(JSON.parse(result.files.find(f => f.path === 'practice.json').bytes), task.baseline);
  assert.deepEqual(JSON.parse(result.files.find(f => f.path === 'authoring-kit.json').bytes), task.kit);
  assert.match(result.files[0].bytes.toString(), /Őrizd meg a practiceId-t/);
  const manifest = describeStartup(result.context, result.files);
  for (const f of manifest.files) assert.equal(f.sha256, startupHash(result.files.find(x => x.path === f.path).bytes));
});
test('tampered snapshots, mismatched native baseline, invalid task IDs fail closed', () => {
  for (const change of [t => {t.kit.poses.push('wrong')}, t => {t.meta.taskId = '../bad'}, t => {t.baseline.practiceId = 'other'}, t => {t.meta.baselineSha = 'a'.repeat(64)}]) {
    const task = fixture(true); change(task); assert.throws(() => practiceStartupFiles(task));
  }
  const task = fixture(); task.meta.draftId = draftId;
  assert.throws(() => practiceStartupFiles(task));
});
test('workshop presents one active view, preserves native import and trial gates, task restore binds comparison', async () => {
  const ui = await readFile(new URL('../../src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx', import.meta.url), 'utf8');
  const api = await readFile(new URL('../../src/app/api/admin/kcl/yasuragi/authoring/route.ts', import.meta.url), 'utf8');
  const helper = await readFile(new URL('../../src/features/yasuragi/lib/practice-v2-authoring-kit-server.ts', import.meta.url), 'utf8');
  const page = await readFile(new URL('../../src/app/admin/yasuragi/practices/v2/page.tsx', import.meta.url), 'utf8');
  assert.match(ui, /initialDraftId \? "work" : initialAuthoring \? "import" : "list"/);
  assert.match(page, /initialAuthoring=\{params\.view === "authoring"\}/);
  for (const screen of ['list','import','work']) assert.ok(ui.includes(`hidden={screen !== "${screen}"}`));
  assert.match(ui, /setCompareDraftId\(task\?\.draftId \?\? ""\)/);
  assert.match(ui, /disabled=\{busy \|\| Boolean\(startupTask\)\}/);
  assert.match(ui, /preflight\?\.canSavePracticeOnly/);
  assert.match(ui, /YasuragiV2ProjectCommit/);
  assert.match(ui, /inventory\.inventory\.readyForOwnerReview/);
  assert.equal((api.match(/await requireAdmin\(request\)/g) ?? []).length, 2);
  assert.equal((api.match(/kclLocalRoot\(\)/g) ?? []).length, 2);
  assert.match(helper, /z\.toJSONSchema\(PoseSchema\)/);
});
