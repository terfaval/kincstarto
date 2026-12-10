import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeKclShiori, readKclShiori, writeKclShiori } from '../../src/lib/kclShioriStore.ts';
import { publicShioriJson } from '../../src/lib/shioriPrivateState.ts';
import { startup, planUnified } from '../../src/lib/shioriUnified.ts';

const fixture = JSON.parse(await readFile(new URL('../../data/spirit/library.json', import.meta.url), 'utf8'));

test('fixture initialization is explicit, private fields stay out, and accepted edits survive restart', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-shiori-'));
  try {
    await assert.rejects(() => readKclShiori(root), /not initialized/i);
    await assert.rejects(() => initializeKclShiori(root, fixture, 'fixture'), /personal/i);
    const publicFixture = JSON.parse(publicShioriJson(fixture));
    await assert.rejects(() => initializeKclShiori(root, publicFixture, 'verified-live'), /independent migration evidence/i);
    const initial = await initializeKclShiori(root, publicFixture, 'fixture');
    assert.equal(initial.library.books.length, fixture.books.length);
    const kit = startup(initial.library, initial.sha256);
    assert.equal(JSON.stringify(kit).includes('personal'), false);
    const revisedSummary = `${initial.library.books[0].summary_short} Local editorial correction.`;
    const result = { format: 'shiori.result.v1', baseSha: kit.baseSha, changes: { books: [{ id: initial.library.books[0].id, summary_short: revisedSummary }] } };
    const plan = planUnified(initial.library, result, initial.sha256);
    assert.equal(plan.changeCount, 1);
    await writeKclShiori(root, initial, plan.candidate);
    const restarted = await readKclShiori(root);
    assert.equal(restarted.library.books[0].summary_short, revisedSummary);
    assert.equal(restarted.source, 'fixture');
    await assert.rejects(() => writeKclShiori(root, initial, plan.candidate), /conflict/i);
    assert.notEqual((await readFile(new URL('../../data/spirit/library.json', import.meta.url), 'utf8')).includes('Local editorial correction.'), true);
  } finally { await rm(root, { recursive: true, force: true }); }
});
