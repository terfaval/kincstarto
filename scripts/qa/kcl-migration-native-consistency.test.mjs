import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyShioriRegistrySnapshot, verifyYasuragiDraftSnapshot } from '../kcl-migration-native-consistency.mjs';

class MissingRegistry extends Error {}

test('Shiori export detects registry creation and removal as well as ETag change', async () => {
  await verifyShioriRegistrySnapshot(null, async () => { throw new MissingRegistry(); }, MissingRegistry);
  await verifyShioriRegistrySnapshot('etag-1', async () => ({ etag: 'etag-1' }), MissingRegistry);
  await assert.rejects(() => verifyShioriRegistrySnapshot(null, async () => ({ etag: 'etag-1' }), MissingRegistry), /changed/);
  await assert.rejects(() => verifyShioriRegistrySnapshot('etag-1', async () => { throw new MissingRegistry(); }, MissingRegistry), MissingRegistry);
  await assert.rejects(() => verifyShioriRegistrySnapshot('etag-1', async () => ({ etag: 'etag-2' }), MissingRegistry), /changed/);
});

test('Yasuragi second draft inventory compares immutable content SHA per ID', () => {
  const before = [{ draftId: 'draft-a', sha256: 'a'.repeat(64) }, { draftId: 'draft-b', sha256: 'b'.repeat(64) }];
  verifyYasuragiDraftSnapshot(before, [...before].reverse());
  assert.throws(() => verifyYasuragiDraftSnapshot(before, [{ ...before[0], sha256: 'c'.repeat(64) }, before[1]]), /changed/);
  assert.throws(() => verifyYasuragiDraftSnapshot(before, [before[0]]), /changed/);
  assert.throws(() => verifyYasuragiDraftSnapshot(before, [...before, before[0]]), /changed/);
});
