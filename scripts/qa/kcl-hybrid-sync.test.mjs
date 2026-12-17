import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { createHybridRevision } from '../../src/lib/kclHybridRevision.ts';
import { register } from 'node:module';
register('./kcl02-test-loader.mjs', import.meta.url);
const { memoryHybridWorkspace } = await import('../../src/lib/kclHybridMemoryWorkspace.ts');
const { buildHybridOverlay } = await import('../../src/lib/kclHybridOverlay.ts');
const { previewHybridSync, commitHybridSync, reconcileHybridSync } = await import('../../src/lib/kclHybridSync.ts');

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const practice = { module: 'yasuragi', contentType: 'practice-v2', contentId: 'practice_1' };
const asana = { module: 'yasuragi', contentType: 'asana', contentId: 'pose_1' };
const equipment = { module: 'yasuragi', contentType: 'equipment', contentId: 'jóga tégla' };
const now = n => `2026-12-17T00:00:${String(n).padStart(2, '0')}.000Z`;
const native = (_revision, bytes) => { JSON.parse(Buffer.from(bytes).toString('utf8')); };
function make(identity, n, { parents = [], dependencies = [], assets = [], delete: remove = false } = {}) {
  const bytes = remove ? null : Buffer.from(JSON.stringify({ value: n }), 'utf8');
  const body = { schema: 'kcl.hybrid-revision.v1', ...identity, parentRevisionIds: [...parents].sort(),
    baseReleaseId: null, operation: remove ? 'delete' : 'upsert', payloadSchema: remove ? null : 'fixture.v1',
    payloadSha256: bytes ? sha(bytes) : null, payloadByteLength: bytes?.length ?? 0,
    dependencies, assets, createdAt: now(n) };
  return { revision: createHybridRevision(body, bytes ?? undefined), bytes };
}
async function seed(store, item, assetBytes = []) {
  for (const bytes of assetBytes) await store.createAsset(sha(bytes), bytes);
  if (item.bytes) await store.createPayload(item.revision, item.bytes);
  await store.createRevision(item.revision);
  const identity = item.revision;
  return store.updateHead(identity, await store.readHead(identity), item.revision.revisionId);
}
const ref = item => ({ target: { module: item.revision.module, contentType: item.revision.contentType, contentId: item.revision.contentId },
  source: 'revision', revisionId: item.revision.revisionId, releaseId: null });

test('fresh published snapshot change invalidates sync preview', async () => {
  const source = memoryHybridWorkspace(), target = memoryHybridWorkspace();
  await seed(source, make(practice, 40));
  let fingerprint = sha(Buffer.from('published A'));
  const provider = async () => [{ identity: asana, releaseId: 'native-release',
    payloadSha256: sha(Buffer.from('pose')), payloadByteLength: 4, assets: [], snapshotSha256: fingerprint }];
  const preview = await previewHybridSync('local-to-online', [practice], source, target, provider, native);
  fingerprint = sha(Buffer.from('published B'));
  await assert.rejects(commitHybridSync(preview, true, source, target, provider, native), /stale/);
  assert.equal(await target.readHead(practice), null);
});

test('multi-record preview counts one shared media object once', async () => {
  const source = memoryHybridWorkspace(), target = memoryHybridWorkspace();
  const image = Buffer.from('one shared image');
  const asset = { assetId: 'image', sha256: sha(image), byteLength: image.length };
  const second = { ...practice, contentId: 'practice_2' };
  await seed(source, make(practice, 41, { assets: [asset] }), [image]);
  await seed(source, make(second, 42, { assets: [asset] }), [image]);
  const preview = await previewHybridSync('local-to-online', [practice, second], source, target, [], native);
  assert.equal(preview.rows.flatMap(row => row.assetSha256).length, 1);
  assert.equal(preview.rows.filter(row => row.assetSha256.length).length, 1);
});

test('fake adapters: closure order, exact Unicode identity, media, receipt and idempotent reconciliation', async () => {
  const source = memoryHybridWorkspace(), target = memoryHybridWorkspace();
  const image = Buffer.from('image bytes');
  const pose = make(asana, 1, { assets: [{ assetId: 'mannequin_angled', sha256: sha(image), byteLength: image.length }] });
  const prop = make(equipment, 2);
  const root = make(practice, 3, { dependencies: [ref(pose), ref(prop)].sort((a, b) => JSON.stringify([a.target.module,a.target.contentType,a.target.contentId]).localeCompare(JSON.stringify([b.target.module,b.target.contentType,b.target.contentId]), 'en')) });
  await seed(source, pose, [image]); await seed(source, prop); await seed(source, root);
  const preview = await previewHybridSync('local-to-online', [practice], source, target, [], native);
  assert.equal(preview.rows[0].status, 'source-only');
  assert.deepEqual(preview.rows[0].closureRevisionIds, [pose.revision.revisionId, prop.revision.revisionId, root.revision.revisionId]);
  assert.ok(preview.rows[0].bytesToCopy > image.length);
  await assert.rejects(commitHybridSync(preview, false, source, target, [], native), /confirmation/);
  const result = await commitHybridSync(preview, true, source, target, [], native);
  assert.equal(result.state, 'complete'); assert.equal(result.outcomes[0].state, 'committed');
  assert.ok(result.outcomes[0].receiptId);
  assert.equal((await target.inventory()).length, 3);
  assert.deepEqual(Buffer.from(await target.readAsset(sha(image))), image);
  assert.equal((await previewHybridSync('local-to-online', [practice], source, target, [], native)).rows[0].status, 'same');
  assert.equal((await reconcileHybridSync(preview, source, target)).outcomes[0].receiptId, result.outcomes[0].receiptId);
  await assert.rejects(commitHybridSync(preview, true, source, target, [], native), /stale/);
  assert.equal(buildHybridOverlay([], [root.revision]).find(row => row.identity.contentId === practice.contentId).source, 'authoring');
});

test('descendant direction, conflict, tombstone and stale preview never overwrite', async () => {
  const source = memoryHybridWorkspace(), target = memoryHybridWorkspace();
  const root = make(practice, 1), local = make(practice, 2, { parents: [root.revision.revisionId] });
  const online = make(practice, 3, { parents: [root.revision.revisionId] });
  await seed(source, root); await seed(target, root); await seed(source, local);
  const preview = await previewHybridSync('local-to-online', [practice], source, target, [], native);
  assert.equal(preview.rows[0].status, 'source-descendant');
  await seed(target, online);
  await assert.rejects(commitHybridSync(preview, true, source, target, [], native), /stale/);
  assert.equal((await previewHybridSync('local-to-online', [practice], source, target, [], native)).rows[0].status, 'conflict');
  const deleted = make(practice, 4, { parents: [local.revision.revisionId], delete: true });
  await seed(source, deleted);
  assert.equal((await previewHybridSync('local-to-online', [practice], source, target, [], native)).rows[0].status, 'conflict');
  assert.equal((await target.readHead(practice)).revisionId, online.revision.revisionId);
  assert.equal((await previewHybridSync('online-to-local', [practice], target, source, [], native)).rows[0].status, 'conflict');
});

test('partial write and uncertain receipt readback reconcile only verified target', async () => {
  const source = memoryHybridWorkspace(), realTarget = memoryHybridWorkspace();
  const root = make(practice, 1); await seed(source, root);
  let fail = true;
  const target = { ...realTarget, async createReceipt(id, bytes) { if (fail) throw new Error('injected receipt failure'); return realTarget.createReceipt(id, bytes); } };
  const preview = await previewHybridSync('local-to-online', [practice], source, target, [], native);
  const result = await commitHybridSync(preview, true, source, target, [], native);
  assert.equal(result.state, 'partial'); assert.match(result.outcomes[0].reason, /receipt failure/);
  assert.equal((await target.readHead(practice)).revisionId, root.revision.revisionId);
  fail = false;
  const reconciled = await reconcileHybridSync(preview, source, target);
  assert.equal(reconciled.state, 'complete'); assert.ok(reconciled.outcomes[0].receiptId);
});

test('reverse transfer and tombstone are explicit; target descendant is retained', async () => {
  const online = memoryHybridWorkspace(), local = memoryHybridWorkspace();
  const original = make(practice, 1);
  await seed(online, original);
  const inbound = await previewHybridSync('online-to-local', [practice], online, local, [], native);
  assert.equal(inbound.rows[0].status, 'source-only');
  assert.equal((await commitHybridSync(inbound, true, online, local, [], native)).state, 'complete');
  const newer = make(practice, 2, { parents: [original.revision.revisionId] });
  await seed(local, newer);
  assert.equal((await previewHybridSync('online-to-local', [practice], online, local, [], native)).rows[0].status, 'target-descendant');
  const newerPreview = await previewHybridSync('online-to-local', [practice], online, local, [], native);
  assert.equal((await commitHybridSync(newerPreview, true, online, local, [], native)).state, 'blocked');
  const deleted = make(practice, 3, { parents: [original.revision.revisionId], delete: true });
  await seed(online, deleted);
  assert.equal((await previewHybridSync('online-to-local', [practice], online, local, [], native)).rows[0].status, 'conflict');
  const empty = memoryHybridWorkspace();
  await empty.createRevision(deleted.revision);
  await empty.updateHead(practice, null, deleted.revision.revisionId);
  const receiver = memoryHybridWorkspace();
  const tombstone = await previewHybridSync('online-to-local', [practice], empty, receiver, [], native);
  assert.equal(tombstone.rows[0].status, 'source-only');
  assert.equal((await commitHybridSync(tombstone, true, empty, receiver, [], native)).state, 'complete');
  assert.equal((await receiver.readHead(practice)).revisionId, deleted.revision.revisionId);
  assert.equal(buildHybridOverlay([], [deleted.revision])[0].source, 'deleted');
});

test('published dependency requires explicit exact release verifier at both heads', async () => {
  const publishedRef = { target: equipment, source: 'published', revisionId: null, releaseId: 'release_1' };
  const item = make(practice, 1, { dependencies: [publishedRef] });
  const closed = memoryHybridWorkspace();
  await closed.createPayload(item.revision, item.bytes); await closed.createRevision(item.revision);
  await assert.rejects(closed.updateHead(practice, null, item.revision.revisionId), /unverified/);
  const verifier = async dep => dep.source === 'published' && dep.releaseId === 'release_1' && dep.target.contentId === equipment.contentId;
  const source = memoryHybridWorkspace(verifier), target = memoryHybridWorkspace(verifier);
  await seed(source, item);
  const catalogue = [{ identity: equipment, releaseId: 'release_1', payloadSha256: sha(Buffer.from('published')),
    payloadByteLength: 9, assets: [] }];
  const preview = await previewHybridSync('local-to-online', [practice], source, target, catalogue, native);
  assert.equal((await commitHybridSync(preview, true, source, target, catalogue, native)).state, 'complete');
  await assert.rejects(previewHybridSync('local-to-online', [practice], source, memoryHybridWorkspace(), [], native), /published dependency missing/);
});

test('reconciliation uses exact dependency heads without inventory and rejects changed closure', async () => {
  const source = memoryHybridWorkspace(), realTarget = memoryHybridWorkspace();
  const pose = make(asana, 1), root = make(practice, 2, { dependencies: [ref(pose)] });
  await seed(source, pose); await seed(source, root);
  const preview = await previewHybridSync('local-to-online', [practice], source, realTarget, [], native);
  assert.equal((await commitHybridSync(preview, true, source, realTarget, [], native)).state, 'complete');
  const target = { ...realTarget, async inventory() { throw new Error('inventory must not run'); } };
  assert.equal((await reconcileHybridSync(preview, source, target)).state, 'complete');
  const wrong = structuredClone(preview); wrong.rows[0].closureRevisionIds.shift();
  assert.match((await reconcileHybridSync(wrong, source, target)).outcomes[0].reason, /closure mismatch/);
  await seed(realTarget, make(asana, 3, { parents: [pose.revision.revisionId] }));
  assert.match((await reconcileHybridSync(preview, source, target)).outcomes[0].reason, /dependency head/);
});
