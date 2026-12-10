import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createStartup, readRegistry, initRegistry, importPreflight, applyTransition, activeView, preflightResult, legacyVisibilityByRevision } from '../../src/features/shiori/covers/workflow.ts';
import { createUpload, putChunk, completeUpload, cancelUpload } from '../../src/features/shiori/covers/upload.ts';
import { writeCoverZip } from '../../src/features/shiori/covers/package.ts';
import { sha256, revisionId } from '../../src/features/shiori/covers/core.ts';
import { resolvePublicCover } from '../../src/features/shiori/covers/public.ts';

class MemoryStore {
  data = new Map(); n = 0;
  async read(path) { return this.data.get(path) ?? null; }
  async create(path, bytes) { if (this.data.has(path)) throw new Error('CAS conflict'); const value = { bytes: Buffer.from(bytes), etag: `"v${++this.n}"` }; this.data.set(path, value); return value; }
  async cas(path, etag, bytes) { if (this.data.get(path)?.etag !== etag) throw new Error('CAS conflict'); const value = { bytes: Buffer.from(bytes), etag: `"v${++this.n}"` }; this.data.set(path, value); return value; }
}
const library = JSON.parse(await readFile(new URL('../../data/spirit/library.json', import.meta.url), 'utf8'));
const live = { library, sha256: sha256(Buffer.from(JSON.stringify(library))), schemaCompatible: true };
const descriptor = (path, bytes) => ({ path, bytes: bytes.length, sha256: sha256(bytes) });
const rgb = randomBytes(1024 * 1536 * 3);
const master = await sharp(rgb, { raw: { width: 1024, height: 1536, channels: 3 } }).png().toBuffer();
const preview = await sharp(master).resize(640, 960).webp({ quality: 90 }).toBuffer();

async function setup() {
  const store = new MemoryStore(); await initRegistry(store);
  const output = await createStartup(store, live, [{ bookId: library.books[0].id, preferredLayout: 'B', preferredPalette: 'deep_petrol_gold', visualBrief: 'Test fixture' }]);
  return { store, startup: output.startup, startupSha: output.startupSha };
}
async function upload(store, zip) {
  const session = await createUpload(store, zip.length, sha256(zip));
  for (let offset = 0, index = 0; offset < zip.length; offset += 2 * 1024 * 1024, index++) {
    const bytes = zip.subarray(offset, offset + 2 * 1024 * 1024);
    await putChunk(store, session.id, index, offset, sha256(bytes), bytes);
  }
  return completeUpload(store, live, session.id);
}
function result(startup, startupSha, outcome = 'proposal') {
  const slot = startup.books[0], review = Buffer.from('Plain text review.');
  const base = { slotId: slot.slotId, bookId: slot.book.id, coverInputSha: slot.coverInputSha, expectedActiveRevision: slot.expectedActiveRevision };
  const cover = outcome === 'skipped' ? { ...base, outcome, reason: 'No usable image.' } : { ...base, outcome, layout: 'B', palette: 'deep_petrol_gold', concept: 'Test-only color noise artwork.', artwork: descriptor(`covers/${slot.slotId}.png`, master), preview: descriptor(`previews/${slot.slotId}.webp`, preview) };
  const manifest = { format: 'shiori.cover-result.v1', exportId: startup.exportId, baseSha: startup.baseSha, styleVersion: startup.styleVersion, origin: 'live', startupSha, covers: [cover], review: descriptor('review.md', review) };
  return writeCoverZip([{ path: 'result.json', bytes: Buffer.from(JSON.stringify(manifest)) }, { path: 'review.md', bytes: review }, ...(outcome === 'proposal' ? [{ path: cover.artwork.path, bytes: master }, { path: cover.preview.path, bytes: preview }] : [])]);
}

test('multi-chunk Result requires explicit import, approval and activation; title edit falls back', async () => {
  const { store, startup, startupSha } = await setup(); const zip = await result(startup, startupSha);
  assert.ok(zip.length > 2 * 1024 * 1024);
  const preflight = await upload(store, zip);
  assert.equal(preflight.prepared.length, 1);
  assert.equal(Object.keys((await readRegistry(store)).registry.revisions).length, 0);
  const staged = await importPreflight(store, live, preflight.id, preflight.registryEtag);
  assert.equal(staged.replay, false);
  assert.equal((await importPreflight(store, live, preflight.id, preflight.registryEtag)).replay, true);
  const id = staged.receipt.revisionIds[0], afterStage = await readRegistry(store);
  assert.equal(afterStage.registry.revisions[id].status, 'staged');
  assert.equal(activeView(afterStage.registry, live)[startup.books[0].book.id], undefined);
  await applyTransition(store, live, afterStage.etag, 'approve', [id]);
  const afterApprove = await readRegistry(store);
  assert.equal(activeView(afterApprove.registry, live)[startup.books[0].book.id], undefined);
  await applyTransition(store, live, afterApprove.etag, 'activate', [id], { [startup.books[0].book.id]: null });
  const active = await readRegistry(store);
  assert.equal(activeView(active.registry, live)[startup.books[0].book.id].revisionId, id);
  const publicAsset = await resolvePublicCover(store, live, active.registry, startup.books[0].book.id, id, 'cover');
  assert.equal(publicAsset.contentType, 'image/png');
  assert.ok(publicAsset.bytes.length > 1000);
  const thumbUrl = activeView(active.registry, live)[startup.books[0].book.id].thumbnailUrl;
  assert.equal(thumbUrl, `/api/shiori/cover?bookId=${encodeURIComponent(startup.books[0].book.id)}&revisionId=${id}&size=thumbnail`);
  const thumb = await resolvePublicCover(store, live, active.registry, startup.books[0].book.id, id, 'thumbnail');
  assert.equal(thumb.contentType, 'image/webp');
  assert.equal(sha256(thumb.bytes), active.registry.revisions[id].assets.thumbnail);
  assert.equal(await resolvePublicCover(store, live, afterStage.registry, startup.books[0].book.id, id, 'thumbnail'), null);
  assert.equal(await resolvePublicCover(store, live, afterApprove.registry, startup.books[0].book.id, id, 'thumbnail'), null);
  assert.equal(await resolvePublicCover(store, live, afterApprove.registry, startup.books[0].book.id, id, 'cover'), null);
  const edited = structuredClone(library); edited.books[0].title += ' edited';
  assert.equal(activeView(active.registry, { ...live, library: edited })[startup.books[0].book.id], undefined);
  assert.equal(await resolvePublicCover(store, { ...live, library: edited }, active.registry, startup.books[0].book.id, id, 'cover'), null);
  await assert.rejects(() => applyTransition(store, { ...live, library: edited }, active.etag, 'rollback', [id], { [startup.books[0].book.id]: id }));
});

test('all-skipped produces receipt only, no revisions', async () => {
  const { store, startup, startupSha } = await setup(); const zip = await result(startup, startupSha, 'skipped');
  const preflight = await upload(store, zip); assert.equal(preflight.prepared.length, 0);
  const imported = await importPreflight(store, live, preflight.id, preflight.registryEtag);
  assert.deepEqual(imported.receipt.revisionIds, []);
  assert.equal(Object.keys((await readRegistry(store)).registry.revisions).length, 0);
});

test('historical active cover uses its verified export ledger for visibility without changing its revision', async () => {
  const { store, startup, startupSha } = await setup();
  const preflight = await upload(store, await result(startup, startupSha));
  const staged = await importPreflight(store, live, preflight.id, preflight.registryEtag);
  const id = staged.receipt.revisionIds[0];
  let state = await readRegistry(store);
  await applyTransition(store, live, state.etag, 'approve', [id]);
  state = await readRegistry(store);
  await applyTransition(store, live, state.etag, 'activate', [id], { [startup.books[0].book.id]: null });
  state = await readRegistry(store);
  const old = structuredClone(state.registry);
  const revision = old.revisions[id];
  delete revision.visibilitySha;
  const oldId = revisionId(revision);
  revision.revisionId = oldId;
  delete old.revisions[id];
  old.revisions[oldId] = revision;
  old.activeRevisionByBook[revision.bookId] = oldId;
  const edited = structuredClone(library);
  edited.books[0].summary_short = 'Updated editorial copy';
  assert.equal(activeView(old, { ...live, library: edited })[revision.bookId], undefined);
  const visibility = await legacyVisibilityByRevision(store, old);
  assert.equal(activeView(old, { ...live, library: edited }, visibility)[revision.bookId].revisionId, oldId);
  edited.books[0].isbn = 'different';
  assert.equal(activeView(old, { ...live, library: edited }, visibility)[revision.bookId], undefined);
});

test('offline pilot Result is rejected even when structurally valid', async () => {
  const { store } = await setup();
  const path = new URL('./fixtures/shiori-cover-offline-skipped.zip', import.meta.url);
  const bytes = await readFile(path);
  await assert.rejects(() => preflightResult(store, live, fileURLToPath(path), sha256(bytes)), /Offline|offline/);
});

test('upload rejects wrong chunks, permits identical retry, and a cancelled session cannot complete', async () => {
  const { store, startup, startupSha } = await setup(); const zip = await result(startup, startupSha);
  const session = await createUpload(store, zip.length, sha256(zip));
  const first = zip.subarray(0, 2 * 1024 * 1024), hash = sha256(first);
  await assert.rejects(() => putChunk(store, session.id, 0, 1, hash, first), /offset|sorrend/i);
  await assert.rejects(() => putChunk(store, session.id, 0, 0, sha256(zip), first), /SHA/i);
  assert.equal((await putChunk(store, session.id, 0, 0, hash, first)).replay, false);
  assert.equal((await putChunk(store, session.id, 0, 0, hash, first)).replay, true);
  await assert.rejects(() => putChunk(store, session.id, 2, first.length, hash, first), /sorrend|offset/i);
  await assert.rejects(() => completeUpload(store, live, session.id), /Hiányzó ZIP chunk/i);
  await cancelUpload(store, session.id);
  await assert.rejects(() => completeUpload(store, live, session.id), /lezárt|lejárt/i);
  assert.equal(Object.keys((await readRegistry(store)).registry.revisions).length, 0);
});

test('registry CAS rejects stale parallel approval and rollback is explicit', async () => {
  const { store, startup, startupSha } = await setup();
  const preflight = await upload(store, await result(startup, startupSha));
  const staged = await importPreflight(store, live, preflight.id, preflight.registryEtag);
  const id = staged.receipt.revisionIds[0], snap = await readRegistry(store);
  await applyTransition(store, live, snap.etag, 'approve', [id]);
  await assert.rejects(() => applyTransition(store, live, snap.etag, 'reject', [id]), /időközben/);
  const approved = await readRegistry(store);
  await applyTransition(store, live, approved.etag, 'activate', [id], { [startup.books[0].book.id]: null });
  const active = await readRegistry(store);
  await assert.rejects(() => applyTransition(store, live, active.etag, 'rollback', [id], { [startup.books[0].book.id]: null }), /conflict|pointer|aktív|expected/i);
  assert.equal((await readRegistry(store)).registry.activeRevisionByBook[startup.books[0].book.id], id);
});

test('04A: lost chunk CAS, same-byte retry and concurrent PUT are recoverable', async () => {
  const store = new MemoryStore(), bytes = Buffer.alloc(22, 7), hash = sha256(bytes);
  const session = await createUpload(store, bytes.length, hash);
  const cas = store.cas.bind(store);
  let fail = true;
  store.cas = async (...args) => { if (fail) { fail = false; throw new Error('injected CAS outage'); } return cas(...args); };
  await assert.rejects(() => putChunk(store, session.id, 0, 0, hash, bytes), /injected CAS outage/);
  const different = Buffer.alloc(22, 8);
  await assert.rejects(() => putChunk(store, session.id, 0, 0, sha256(different), different), /Azonos index/);
  const both = await Promise.all([putChunk(store, session.id, 0, 0, hash, bytes), putChunk(store, session.id, 0, 0, hash, bytes)]);
  assert.ok(both.every(x => x.received === bytes.length));
  assert.equal((await putChunk(store, session.id, 0, 0, hash, bytes)).replay, true);
  await cancelUpload(store, session.id);
  await assert.rejects(() => putChunk(store, session.id, 0, 0, hash, bytes), /lezárt|lejárt/);
});

test('04A: CAS response lost after successful session write returns verified receipt', async () => {
  const store = new MemoryStore(), bytes = Buffer.alloc(22, 9), hash = sha256(bytes);
  const session = await createUpload(store, bytes.length, hash);
  const cas = store.cas.bind(store);
  store.cas = async (...args) => { await cas(...args); throw new Error('lost response'); };
  assert.equal((await putChunk(store, session.id, 0, 0, hash, bytes)).received, bytes.length);
});

test('04A: expired open session rejects PUT and complete', async () => {
  const store = new MemoryStore(), bytes = Buffer.alloc(22, 9), hash = sha256(bytes);
  const session = await createUpload(store, bytes.length, hash);
  const path = [...store.data.keys()].find(p => p.endsWith('/session.json'));
  const saved = await store.read(path);
  await store.cas(path, saved.etag, Buffer.from(JSON.stringify({ ...session, createdAt: '2000-01-01T00:00:00.000Z' })));
  await assert.rejects(() => putChunk(store, session.id, 0, 0, hash, bytes), /lejárt/);
  await assert.rejects(() => completeUpload(store, live, session.id), /lejárt/);
});

test('04A: preflight survives CAS failure and complete replay without rereading ZIP', async () => {
  const { store, startup, startupSha } = await setup(), zip = await result(startup, startupSha, 'skipped');
  const session = await createUpload(store, zip.length, sha256(zip));
  await putChunk(store, session.id, 0, 0, sha256(zip), zip);
  const cas = store.cas.bind(store);
  let fail = true;
  store.cas = async (...args) => { if (fail) { fail = false; throw new Error('injected final CAS outage'); } return cas(...args); };
  await assert.rejects(() => completeUpload(store, live, session.id), /injected final CAS outage/);
  const originalRead = store.read.bind(store);
  store.read = async (path, ...args) => { assert.ok(!path.includes('/chunks/'), 'must not reread ZIP chunks'); return originalRead(path, ...args); };
  const first = await completeUpload(store, live, session.id);
  assert.equal(first.id, session.id);
  assert.deepEqual(await completeUpload(store, live, session.id), first);
  assert.equal(Object.keys((await readRegistry(store)).registry.revisions).length, 0);
});


test('04A: chunk write response lost after create is verified before session commit', async () => {
  const store = new MemoryStore(), bytes = Buffer.alloc(22, 5), hash = sha256(bytes);
  const session = await createUpload(store, bytes.length, hash);
  const create = store.create.bind(store);
  store.create = async (...args) => { await create(...args); throw new Error('lost create response'); };
  assert.equal((await putChunk(store, session.id, 0, 0, hash, bytes)).received, bytes.length);
  assert.equal((await putChunk(store, session.id, 0, 0, hash, bytes)).replay, true);
});
