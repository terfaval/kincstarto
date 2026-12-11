import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { planKclMigration } from '../../src/lib/kclMigrationPlan.ts';

const sha = value => createHash('sha256').update(value).digest('hex');
const row = (id, value) => ({ id, sha: sha(value) });
const receipt = (module, records, assets = {}, revision = 'rev-1') => ({ format: 'kcl.migration-inventory.v1',
  body: { module, sourceKind: 'fixture', sourceIdentity: 'offline-fixture', sourceRevision: revision,
    exportSha: sha(JSON.stringify(records)), inventorySha: sha(JSON.stringify(records)),
    activeIds: module === 'shiori' ? records.books.map(item => item.id) : [], assetHashes: assets },
  records, releaseEligible: false });

test('dry Shiori plan reports exact record and asset changes without making fixtures releasable', () => {
  const before = receipt('shiori', { books: [row('a', 'old'), row('b', 'same')], paths: [], themes: [row('t', 'same')], tags: [row('x', 'old')] }, { cover_a: sha('old') });
  const after = receipt('shiori', { books: [row('a', 'new'), row('b', 'same'), row('c', 'add')], paths: [], themes: [row('t', 'same')], tags: [row('x', 'new')] }, { cover_a: sha('new') }, 'rev-2');
  const plan = planKclMigration(after, before);
  assert.deepEqual(plan.records, { added: ['books:c'], changed: ['books:a', 'tags:x'], removed: [] });
  assert.deepEqual(plan.assets, { added: [], changed: ['cover_a'], removed: [] });
  assert.deepEqual(plan.conflicts, { records: ['books:a', 'tags:x'], assets: ['cover_a'], sourceIdentityChanged: false });
  assert.deepEqual(plan.missing, { records: [], assets: [] });
  assert.equal(plan.releaseEligible, false);
  assert.equal(plan.requiresOperatorApproval, true);
  assert.throws(() => planKclMigration(after, { ...before, body: { ...before.body, module: 'kaori' } }), /module|record groups/i);
  assert.throws(() => planKclMigration({ ...after, records: { books: [], paths: [], tags: [], themes: [] } }, before), /inventory/i);
  assert.throws(() => planKclMigration({ ...after, body: { ...after.body, sourceRevision: 'rev-1' } }, before), /revision/i);
});
