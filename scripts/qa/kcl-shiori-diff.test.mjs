import test from 'node:test';
import assert from 'node:assert/strict';
import { assessShioriCover, diffShioriBooks } from '../../src/lib/kclShioriDiff.ts';
import { coverVisibilitySha, displaySha, projectCoverBook } from '../../src/features/shiori/covers/core.ts';

const before = { id: 'book', title: 'Cím', author: 'Szerző', publisher: 'Kiadó', isbn: '9781234567890', summary_short: 'Régi ajánló' };
const projected = projectCoverBook(before);
const revision = { bookId: before.id, styleVersion: 'shiori-cover-classic-v1', displaySha: displaySha(projected.display), visibilitySha: coverVisibilitySha(projected.book, projected.display) };

test('record diff identifies exact changed public fields', () => {
  const after = { ...before, summary_short: 'Új ajánló', tags: ['változott'] };
  const rows = diffShioriBooks([before], [after]);
  assert.deepEqual(rows[0].fields, ['summary_short', 'tags']);
  assert.equal(rows[0].bookId, 'book');
});

test('cover status separates editorial copy, edition review, and missing revision', () => {
  assert.equal(assessShioriCover(before, revision).state, 'unchanged');
  assert.equal(assessShioriCover({ ...before, summary_short: 'Új ajánló' }, revision).state, 'unchanged');
  assert.equal(assessShioriCover({ ...before, isbn: 'other' }, revision).state, 'review');
  assert.equal(assessShioriCover(before, null).state, 'new_revision');
});
