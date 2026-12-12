import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { initializeKclShiori, readKclShiori, writeKclShiori } from '../../src/lib/kclShioriStore.ts';
import { publicShioriJson } from '../../src/lib/shioriPrivateState.ts';
import { projectKclShiori, reviewKclShiori, previewKclShioriEdit } from '../../src/lib/kclShioriProjection.ts';
import { workspaceCoverStore } from '../../src/features/shiori/covers/store.ts';
import { initRegistry, readRegistry } from '../../src/features/shiori/covers/workflow.ts';
import { PREFIX, REGISTRY_PATH, STYLE_VERSION, coverInputSha, coverVisibilitySha, displaySha, projectCoverBook, revisionId, sha256 } from '../../src/features/shiori/covers/core.ts';
import { readRepoShiori, resolveRepoShioriCover } from '../../src/lib/kclShioriRepo.ts';

const fixture = JSON.parse(await readFile(new URL('../../data/spirit/library.json', import.meta.url), 'utf8'));

test('catalogue edit preview works before cover registry initialization', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-projection-'));
  try {
    const snapshot = await initializeKclShiori(root, JSON.parse(publicShioriJson(fixture)), 'fixture');
    const edited = structuredClone(snapshot.library);
    edited.books[0].summary_short = 'Új ajánló';
    const preview = await previewKclShioriEdit(root, snapshot.library, edited);
    assert.equal(preview.covers[0].state, 'new_revision');
    assert.ok(preview.diff.some(item => item.bookId === edited.books[0].id));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('projection contains only the accepted public catalogue and no private/editorial files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-projection-'));
  try {
    await initializeKclShiori(root, JSON.parse(publicShioriJson(fixture)), 'fixture');
    await initRegistry(workspaceCoverStore(root));
    const candidate = await projectKclShiori(root);
    assert.deepEqual(candidate.files.map(file => file.path), ['data/content/shiori/covers.json', 'data/content/shiori/library.json']);
    const catalogue = JSON.parse(candidate.files.find(file => file.path.endsWith('library.json')).bytes);
    assert.equal(catalogue.books.length, fixture.books.length);
    assert.ok(catalogue.books.every(book => !Object.hasOwn(book, 'status') && !Object.hasOwn(book, 'notes')));
    assert.equal(candidate.source, 'fixture');
    assert.equal(candidate.covers.length, 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('active cover projection verifies both public assets and bakes visibility without exporting masters', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-projection-'));
  const repo = await mkdtemp(join(tmpdir(), 'kcl01-repo-'));
  try {
    const snapshot = await initializeKclShiori(root, JSON.parse(publicShioriJson(fixture)), 'fixture');
    const store = workspaceCoverStore(root);
    await initRegistry(store);
    const source = snapshot.library.books[0];
    const { book, display } = projectCoverBook(source);
    const composed = Buffer.from('test-cover'), thumbnail = Buffer.from('test-thumbnail');
    const coverHash = sha256(composed), thumbnailHash = sha256(thumbnail);
    const immutable = { bookId: book.id, artworkSha: 'a'.repeat(64), coverInputSha: coverInputSha(book, display), displaySha: displaySha(display), visibilitySha: coverVisibilitySha(book, display), layout: 'B', palette: 'deep_petrol_gold', styleVersion: STYLE_VERSION, rendererVersion: 'test-v1' };
    const id = revisionId(immutable);
    const { registry, etag } = await readRegistry(store);
    registry.revisions[id] = { ...immutable, revisionId: id, status: 'active', parentRevision: null, sourceExportId: 'fixture', createdAt: new Date().toISOString(), assets: { master: 'a'.repeat(64), composed: coverHash, preview: 'b'.repeat(64), thumbnail: thumbnailHash } };
    registry.activeRevisionByBook[book.id] = id;
    await store.cas(REGISTRY_PATH, etag, Buffer.from(JSON.stringify(registry)));
    await store.create(`${PREFIX}assets/composed/${coverHash}.png`, composed);
    await assert.rejects(() => projectKclShiori(root), /asset missing/i);
    await store.create(`${PREFIX}assets/thumbnail/${thumbnailHash}.webp`, thumbnail);
    const candidate = await projectKclShiori(root);
    assert.equal(candidate.files.length, 4);
    assert.equal(candidate.covers[0].visibilitySha, immutable.visibilitySha);
    assert.equal(candidate.files.some(item => item.path.includes('master') || item.path.includes('private')), false);
    assert.equal(JSON.stringify(candidate.covers).includes('sourceExportId'), false);
    assert.equal(candidate.readyForRelease, false);
    const changed = structuredClone(snapshot.library);
    changed.books[0].title += ' új kiadás';
    const edit = await previewKclShioriEdit(root, snapshot.library, changed);
    assert.equal(edit.covers.find(item => item.bookId === book.id).state, 'review');
    assert.ok(edit.diff.some(item => item.bookId === book.id && item.fields.includes('title')));
    await writeKclShiori(root, await readKclShiori(root), changed);
    const review = await reviewKclShiori(root, repo);
    assert.equal(review.blocked, true);
    assert.equal(review.candidate, null);
    assert.equal(review.baselineSha, null);
    assert.equal(review.activeChanges, null);
    assert.ok(review.releaseBlockers.some(reason => /forrás.*bizonyít|importnyugta/i.test(reason)));
    assert.ok(review.releaseBlockers.some(reason => reason.includes("felülvizsgálandó")));
    assert.equal(review.books.length, snapshot.library.books.length);
    assert.equal(review.pendingCovers.length, 0);
    assert.equal(review.covers.find(item => item.bookId === book.id).state, 'review');
    assert.ok(review.diff.some(item => item.bookId === book.id && item.fields.includes('title')));
    for (const file of candidate.files) {
      const path = join(repo, ...file.path.split('/'));
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, file.bytes);
    }
    const release = await readRepoShiori(repo);
    assert.equal(release.covers[0].revisionId, id);
    assert.deepEqual((await resolveRepoShioriCover(repo, book.id, id, 'cover')).bytes, composed);
    assert.deepEqual((await resolveRepoShioriCover(repo, book.id, id, 'thumbnail')).bytes, thumbnail);
    const manifestPath = join(repo, 'data/content/shiori/covers.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    manifest.covers[0].layout = '../unsafe';
    await writeFile(manifestPath, JSON.stringify(manifest));
    await assert.rejects(() => readRepoShiori(repo), /manifest|cover/i);
    await writeFile(manifestPath, candidate.files.find(item => item.path.endsWith('covers.json')).bytes);
    await writeFile(join(repo, 'public', candidate.covers[0].coverPath.slice(1)), Buffer.from('corrupt'));
    await assert.rejects(() => resolveRepoShioriCover(repo, book.id, id, 'cover'), /integrity/);
  } finally { await rm(root, { recursive: true, force: true }); await rm(repo, { recursive: true, force: true }); }
});

test('a fresh repo snapshot serves the projected catalogue and cover with no private workspace', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'kcl01-work-'));
  const repo = await mkdtemp(join(tmpdir(), 'kcl01-repo-'));
  try {
    await initializeKclShiori(workspace, JSON.parse(publicShioriJson(fixture)), 'fixture');
    await initRegistry(workspaceCoverStore(workspace));
    const candidate = await projectKclShiori(workspace);
    for (const file of candidate.files) {
      const path = join(repo, ...file.path.split('/'));
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, file.bytes);
    }
    const published = await readRepoShiori(repo);
    assert.equal(published.library.books.length, fixture.books.length);
    assert.deepEqual(published.covers, []);
    assert.equal(await resolveRepoShioriCover(repo, 'missing', 'a'.repeat(64), 'cover'), null);
    await writeFile(join(repo, 'data/content/shiori/library.json'), '{"bad":true}');
    await assert.rejects(() => readRepoShiori(repo));
  } finally { await rm(workspace, { recursive: true, force: true }); await rm(repo, { recursive: true, force: true }); }
});
