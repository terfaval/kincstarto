import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createStartup, initRegistry, readRegistry } from '../../src/features/shiori/covers/workflow.ts';
import { sha256 } from '../../src/features/shiori/covers/core.ts';
import { openCoverZip, parseStrictJson } from '../../src/features/shiori/covers/package.ts';

class MemoryStore {
  data = new Map(); n = 0;
  async read(path) { return this.data.get(path) ?? null; }
  async create(path, bytes) { if (this.data.has(path)) throw new Error('conflict'); const value = { bytes: Buffer.from(bytes), etag: `"v${++this.n}"` }; this.data.set(path, value); return value; }
  async cas(path, etag, bytes) { if (this.data.get(path)?.etag !== etag) throw new Error('CAS conflict'); const value = { bytes: Buffer.from(bytes), etag: `"v${++this.n}"` }; this.data.set(path, value); return value; }
}
const library = JSON.parse(await readFile(new URL('../../data/spirit/library.json', import.meta.url), 'utf8'));
const live = { library, sha256: sha256(Buffer.from(JSON.stringify(library))), schemaCompatible: true };

test('live export uses exact catalog IDs, bounded 12 slots and unchanged contract bytes', async () => {
  const store = new MemoryStore(); await initRegistry(store);
  const selection = library.books.slice(0, 12).map((book, i) => ({ bookId: book.id, preferredLayout: i % 2 ? 'D' : 'B', preferredPalette: 'deep_petrol_gold', visualBrief: '' }));
  const output = await createStartup(store, live, selection);
  const chunks = []; for await (const chunk of output.stream) chunks.push(Buffer.from(chunk));
  const dir = await mkdtemp(join(tmpdir(), 'shiori-startup-'));
  try {
    const path = join(dir, 'startup.zip'); await writeFile(path, Buffer.concat(chunks));
    const archive = await openCoverZip(path);
    const startupBytes = await archive.read('startup.json'), startup = parseStrictJson(startupBytes);
    assert.equal(startup.origin, 'live'); assert.equal(startup.books.length, 12);
    assert.equal(startup.books[0].book.id, library.books[0].id);
    assert.equal(output.startupSha, sha256(startupBytes));
    assert.equal(sha256(await archive.read('style-spec.json')), '6490d5fc55ba0a3cee5d15324c23978ee43a8170a88e31edf99f6c6f2bbd0a76');
    archive.close();
    const validator = spawnSync('python', ['scripts/qa/shiori-cover-contract/tools/validate_cover_package.py', '--require-live', path], { encoding: 'utf8' });
    assert.equal(validator.status, 0, validator.stdout + validator.stderr);
    await assert.rejects(() => createStartup(store, live, [...selection, selection[0]]), /1–12/);
    assert.equal((await readRegistry(store)).registry.version, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
