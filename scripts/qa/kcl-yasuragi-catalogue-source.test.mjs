import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKclGradualYasuragiCatalogue } from '../../src/features/yasuragi/lib/kcl-catalogue-source.ts';

const row = (practiceId, title = practiceId) => ({ practiceId, title, version: '1', durationSec: 900,
  publishedAt: '2026-01-01T00:00:00Z', releaseId: 'a'.repeat(64) });

test('v2 repo rows remain visible with an explicit partial warning if legacy source fails', async () => {
  const result = await loadKclGradualYasuragiCatalogue(async () => { throw new Error('Blob unavailable'); }, async () => [row('v2')], 'day');
  assert.deepEqual(result.practices.map(item => item.practiceId), ['v2']);
  assert.equal(result.partialUnavailable, true);
  assert.equal(result.unavailable, false);
});

test('gradual catalogue replaces matching v1 row with v2 and reports total failure', async () => {
  const merged = await loadKclGradualYasuragiCatalogue(async () => [row('shared', 'old'), row('v1')],
    async () => [row('shared', 'new')], 'day');
  assert.equal(merged.practices.find(item => item.practiceId === 'shared').title, 'new');
  assert.equal(merged.partialUnavailable, false);
  const failed = await loadKclGradualYasuragiCatalogue(async () => { throw new Error('legacy'); },
    async () => { throw new Error('repo'); }, 'day');
  assert.equal(failed.unavailable, true);
});
