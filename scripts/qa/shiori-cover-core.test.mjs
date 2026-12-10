import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canonicalJson, sha256, projectCoverBook, coverInputSha, coverVisibilitySha, revisionId, transitionRegistry, activeCoverForBook, assertRegistry } from '../../src/features/shiori/covers/core.ts';
import { LIVING_STYLE, ILLUSTRATION_STYLE, FINISHED_STYLE } from '../../src/features/shiori/covers/styles.ts';

const vectors = JSON.parse(readFileSync(new URL('./fixtures/shiori-cover-vectors.json', import.meta.url), 'utf8'));

test('canonical UTF-8 input hashes match the independent Python vectors', () => {
  for (const vector of vectors.vectors) {
    assert.equal(coverInputSha(vector.input.book, vector.input.display), vector.expectedSha256);
    assert.equal(sha256(Buffer.from(canonicalJson(vector.input))), vector.expectedSha256);
  }
  assert.throws(() => canonicalJson({ unsafe: Number.MAX_SAFE_INTEGER + 1 }), /safe integer/);
});

test('projection excludes personal fields and keeps Unicode IDs and literal title', () => {
  const source = { ...vectors.vectors[0].input.book, status: 'befejezett', notes: 'private', cover_family: 'pigment' };
  const result = projectCoverBook(source);
  assert.equal(result.book.id, source.id);
  assert.equal(result.display.title, source.title);
  assert.equal(JSON.stringify(result).includes('private'), false);
  assert.equal(JSON.stringify(result).includes('cover_family'), false);
});

test('approval never publishes, activation is atomic and stale books fall back', () => {
  const { book, display } = vectors.vectors[0].input;
  const inputSha = coverInputSha(book, display);
  const immutable = { bookId: book.id, artworkSha: 'a'.repeat(64), coverInputSha: inputSha, displaySha: sha256(Buffer.from(canonicalJson(display))), layout: 'B', palette: 'deep_petrol_gold', styleVersion: 'shiori-cover-classic-v1', rendererVersion: 'test-v1' };
  const id = revisionId(immutable);
  const revision = { ...immutable, revisionId: id, status: 'staged', parentRevision: null, sourceExportId: 'ex', assets: { master: 'a'.repeat(64), composed: 'b'.repeat(64), thumbnail: 'c'.repeat(64), preview: 'd'.repeat(64) }, createdAt: '2026-12-06T00:00:00Z' };
  const initial = { version: 1, revisions: { [id]: revision }, activeRevisionByBook: {}, receipts: {} };
  const approved = transitionRegistry(initial, { action: 'approve', revisionIds: [id] });
  assert.equal(activeCoverForBook(approved, book, display), null);
  const active = transitionRegistry(approved, { action: 'activate', revisionIds: [id], expectedActive: { [book.id]: null } });
  assert.equal(activeCoverForBook(active, book, display)?.revisionId, id);
  const secondImmutable = { ...immutable, artworkSha: 'e'.repeat(64) };
  const secondId = revisionId(secondImmutable);
  const staleApproved = structuredClone(active);
  staleApproved.revisions[secondId] = { ...revision, ...secondImmutable, revisionId: secondId, status: 'approved', parentRevision: null };
  assert.throws(() => transitionRegistry(staleApproved, { action: 'activate', revisionIds: [secondId], expectedActive: { [book.id]: id } }), /stale/);
  assert.equal(activeCoverForBook(active, { ...book, title: 'Edited' }, { ...display, title: 'Edited' }), null);
  assert.equal(initial.activeRevisionByBook[book.id], undefined);
});

test('active cover keeps its revision for editorial copy but detects an edition change', () => {
  const { book, display } = vectors.vectors[0].input;
  const immutable = { bookId: book.id, artworkSha: 'a'.repeat(64), coverInputSha: coverInputSha(book, display), displaySha: sha256(Buffer.from(canonicalJson(display))), visibilitySha: coverVisibilitySha(book, display), layout: 'B', palette: 'deep_petrol_gold', styleVersion: 'shiori-cover-classic-v1', rendererVersion: 'test-v1' };
  const id = revisionId(immutable);
  const revision = { ...immutable, revisionId: id, status: 'active', parentRevision: null, sourceExportId: 'ex', assets: { master: 'a'.repeat(64), composed: 'b'.repeat(64), thumbnail: 'c'.repeat(64), preview: 'd'.repeat(64) }, createdAt: '2026-12-06T00:00:00Z' };
  const registry = { version: 1, revisions: { [id]: revision }, activeRevisionByBook: { [book.id]: id }, receipts: {} };
  assert.equal(activeCoverForBook(registry, { ...book, summary_short: 'New copy', tags: ['new'] }, display)?.revisionId, id);
  assert.equal(activeCoverForBook(registry, { ...book, isbn: 'different' }, display), null);
  assert.equal(activeCoverForBook(registry, { ...book, title: 'New title' }, { ...display, title: 'New title' }), null);
  assert.throws(() => assertRegistry({ ...registry, revisions: { [id]: { ...revision, visibilitySha: 'f'.repeat(64) } } }), /Corrupt cover revision/);
});

test('all native edition and displayed fields are part of cover visibility for classic, living and finished covers', () => {
  const base = { id: 'book', title: 'Cím', author: 'Szerző', translator: 'Fordító', author_display_short: 'Rövid szerző', publisher: 'Kiadó', year: 2020, edition: 'Első', isbn: '9781234567890', language: 'hu', format: 'hardcover', summary_short: 'Ajánló' };
  for (const style of ['shiori-cover-classic-v1', LIVING_STYLE, ILLUSTRATION_STYLE, FINISHED_STYLE]) {
    const original = projectCoverBook(base, style);
    const originalSha = coverVisibilitySha(original.book, original.display);
    for (const field of ['id', 'publisher', 'year', 'edition', 'isbn', 'language', 'format', 'title', 'translator', 'author_display_short']) {
      const next = { ...base, [field]: field === 'year' ? 2021 : `${base[field]} más` };
      const projection = projectCoverBook(next, style);
      assert.notEqual(coverVisibilitySha(projection.book, projection.display), originalSha, `${style}: ${field}`);
    }
    const withoutShort = { ...base, author_display_short: undefined };
    const beforeAuthor = projectCoverBook(withoutShort, style);
    const afterAuthor = projectCoverBook({ ...withoutShort, author: 'Másik szerző' }, style);
    assert.notEqual(coverVisibilitySha(afterAuthor.book, afterAuthor.display), coverVisibilitySha(beforeAuthor.book, beforeAuthor.display), `${style}: author without short credit`);
    const editorial = projectCoverBook({ ...base, summary_short: 'Új ajánló' }, style);
    assert.equal(coverVisibilitySha(editorial.book, editorial.display), originalSha, `${style}: editorial copy`);
  }
});


test('06: edition credit is scoped to exact ISBN and Living Cloth; original bibliography and Classic hash remain intact',()=>{
  const source={id:'a_het_taoista_mester',title:'A hét taoista mester',author:'Ismeretlen szerző',translator:'Kiss Zoltán',isbn:'963-86839-0-2'};
  const legacy=projectCoverBook(source),living=projectCoverBook(source,'shiori-cover-living-v2');
  assert.equal(legacy.display.author,null);assert.equal(living.display.author,'Eva Wong');
  assert.equal(living.display.translator,'Kiss Zoltán');assert.deepEqual(living.book,legacy.book);
  assert.equal(living.book.author,'Ismeretlen szerző');assert.notEqual(coverInputSha(legacy.book,legacy.display),coverInputSha(living.book,living.display));
  assert.equal(projectCoverBook({...source,isbn:'other'},'shiori-cover-living-v2').display.author,null);
  assert.equal(projectCoverBook({...source,id:'other'},'shiori-cover-living-v2').display.author,null);
  assert.equal(projectCoverBook({...source,author_display_short:'Curated name'},'shiori-cover-living-v2').display.author,'Curated name');
});
