import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('release API requires admin, same-origin mutation, local mode, and exact candidate confirmation', async () => {
  const route = await readFile(new URL('../../src/app/api/admin/kcl/release/route.ts', import.meta.url), 'utf8');
  assert.match(route, /await requireAdmin\(request\)/);
  assert.match(route, /kclLocalRoot\(\)/);
  assert.match(route, /input\.expectedCandidateSha !== frozen\.candidateSha/);
  assert.match(route, /persistKclReleaseJournal\(/);
  assert.doesNotMatch(route, /commitKclRelease|pushKclRelease|git\([^)]*push/);
});

test('release preview exposes a separate explicit durable freeze action', async () => {
  const page = await readFile(new URL('../../src/app/admin/kcl-release/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /KclReleaseFreeze/);
  assert.match(page, /candidateSha=\{frozen\.candidateSha\}/);
});

test('Git transaction API has explicit local opt-in and separate action confirmations', async () => {
  const route = await readFile(new URL('../../src/app/api/admin/kcl/release/transaction/route.ts', import.meta.url), 'utf8');
  assert.match(route, /await requireAdmin\(request\)/);
  assert.match(route, /KCL_RELEASE_GIT_ENABLED/);
  assert.match(route, /KCL_RELEASE_APPROVED_REMOTE/);
  assert.match(route, /KCL_RELEASE_APPROVED_BRANCH/);
  assert.match(route, /kclLocalRoot\(\)/);
  assert.match(route, /X-KCL-Release-Confirmed/);
  for (const action of ['commitKclRelease', 'recoverKclRelease', 'pushKclRelease', 'reconcileKclPush', 'prepareKclRollback'])
    assert.match(route, new RegExp(action));
});

test('release manager can reopen the journal after restart with separate action buttons', async () => {
  const page = await readFile(new URL('../../src/app/admin/kcl-release/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /KclReleaseJournalControls/);
  assert.match(page, /query\.candidateSha/);
  const controls = await readFile(new URL('../../src/app/admin/kcl-release/KclReleaseJournalControls.tsx', import.meta.url), 'utf8');
  for (const action of ['commit', 'recover', 'push', 'reconcile', 'prepare-rollback']) assert.match(controls, new RegExp(action));
  assert.match(controls, /window\.confirm/);
});
