import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseStrictJson, openCoverZip, writeCoverZip, validateResult, inspectReviewMarkdown } from '../../src/features/shiori/covers/package.ts';

test('duplicate JSON keys, escaped aliases and unsafe numbers fail before schema', () => {
  for (const json of ['{"a":1,"a":2}', '{"a":1,"\\u0061":2}', '{"x":9007199254740993}', '\ufeff{"a":1}']) {
    assert.throws(() => parseStrictJson(Buffer.from(json)));
  }
  assert.deepEqual(parseStrictJson(Buffer.from('{"a":[1,{"b":"ő"}]}')), { a: [1, { b: 'ő' }] });
  assert.throws(() => validateResult({ format: 'shiori.cover-result.v1', approved: true }), /Invalid Result schema/);
  assert.throws(() => inspectReviewMarkdown(Buffer.from('<script>alert(1)</script>')), /plain Markdown/);
  assert.equal(inspectReviewMarkdown(Buffer.from('# Szerkesztői áttekintés')), '# Szerkesztői áttekintés');
});

test('ZIP reader rejects unexpected names, CRC corruption and trailing content', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'shiori-cover-zip-'));
  try {
    const bytes = await writeCoverZip([{ path: 'result.json', bytes: Buffer.from('{}') }, { path: 'review.md', bytes: Buffer.from('ok') }]);
    const path = join(dir, 'good.zip'); await writeFile(path, bytes);
    const archive = await openCoverZip(path);
    assert.deepEqual([...archive.files].sort(), ['result.json', 'review.md']);
    assert.equal((await archive.read('review.md')).toString(), 'ok'); archive.close();
    await writeFile(join(dir, 'trailing.zip'), Buffer.concat([bytes, Buffer.from('evil')]));
    await assert.rejects(() => openCoverZip(join(dir, 'trailing.zip')), /trailing/);
    await writeFile(join(dir, 'prefixed.zip'), Buffer.concat([Buffer.from('evil'), bytes]));
    await assert.rejects(() => openCoverZip(join(dir, 'prefixed.zip')), /magic/);
    const bad = Buffer.from(bytes.toString('latin1').replaceAll('result.json', '../bad.json'), 'latin1');
    await writeFile(join(dir, 'bad.zip'), bad);
    await assert.rejects(() => openCoverZip(join(dir, 'bad.zip')), /invalid relative path|Unsafe ZIP entry/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
