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
