import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { legacyVisibilityByRevision } from '../../src/features/shiori/covers/workflow.ts';

test('legacy visibility only reads the requested active historical ledger', async () => {
  const calls = [];
  const store = { async read(path) { calls.push(path); return null; } };
  const registry = { activeRevisionByBook: { a: 'r1', b: 'r2', c: 'r3' }, revisions: {
    r1: { sourceExportId: 'export1' }, r2: { sourceExportId: 'export2' }, r3: { visibilitySha: 'present' },
  } };
  assert.deepEqual(await legacyVisibilityByRevision(store, registry, { bookId: 'a', revisionId: 'r1' }), {});
  assert.equal(calls.length, 1);
  assert.match(calls[0], /export1/);
  calls.length = 0;
  for (const selection of [{ bookId: 'a', revisionId: 'r2' }, { bookId: 'c', revisionId: 'r3' }, { bookId: 'missing', revisionId: 'r1' }]) {
    assert.deepEqual(await legacyVisibilityByRevision(store, registry, selection), {});
  }
  assert.equal(calls.length, 0);
  await legacyVisibilityByRevision(store, registry);
  assert.equal(calls.length, 2);
});
test('public image route scopes historical lookup; page view retains full lookup', async () => {
  const route = await readFile(new URL('../../src/app/api/shiori/cover/route.ts', import.meta.url), 'utf8');
  const page = await readFile(new URL('../../src/features/shiori/covers/server.ts', import.meta.url), 'utf8');
  assert.match(route, /legacyVisibilityByRevision\(store, registry, \{ bookId, revisionId \}\)/);
  assert.match(page, /legacyVisibilityByRevision\(store, registry\)/);
});
