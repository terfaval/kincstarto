import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { persistKclReleaseJournal, readKclReleaseJournal, listKclReleaseHistory } from '../../src/lib/kclReleaseJournal.ts';

const run = promisify(execFile);
const git = (repo, ...args) => run('git', ['-C', repo, ...args]);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function put(repo, path, bytes) { const target = join(repo, ...path.split('/')); await mkdir(dirname(target), { recursive: true }); await writeFile(target, bytes); }

test('frozen candidate persists exact bytes and journal outside repo without staging', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'kcl-release-journal-repo-'));
  const root = await mkdtemp(join(tmpdir(), 'kcl-release-journal-workspace-'));
  try {
    await git(repo, 'init', '-b', 'main');
    await git(repo, 'config', 'user.name', 'KCL Fixture');
    await git(repo, 'config', 'user.email', 'kcl-fixture@example.invalid');
    await put(repo, 'data/content/kaori/catalog.json', 'before');
    await git(repo, 'add', '--', 'data/content/kaori/catalog.json');
    await git(repo, 'commit', '-m', 'fixture base');
    const bytes = Buffer.from('after');
    const projected = { module: 'kaori', readyForRelease: true, acceptedSha: sha('accepted'),
      files: [{ path: 'data/content/kaori/catalog.json', bytes, sha256: sha(bytes) }] };
    const before = (await git(repo, 'rev-parse', 'HEAD')).stdout.trim();
    const saved = await persistKclReleaseJournal(root, repo, [projected]);
    assert.equal(saved.state, 'frozen'); assert.equal(saved.candidate.head, before);
    const listing = await listKclReleaseHistory(root, repo);
    assert.deepEqual(listing.entries, [{candidateSha:saved.candidate.candidateSha, createdAt:saved.createdAt, state:'frozen', modules:['kaori']}]);
    assert.equal(listing.omitted, 0);
    assert.equal(listing.limited, false);
    assert.equal(Object.keys(listing.entries[0]).sort().join('|'), 'candidateSha|createdAt|modules|state');
    await writeFile(join(root,'releases','candidates',`${'a'.repeat(64)}.json`), JSON.stringify({...saved, state:'pushed'}));
    const withInvalid = await listKclReleaseHistory(root, repo);
    assert.equal(withInvalid.entries.length, 1); assert.equal(withInvalid.omitted, 1);
    const reopened = await readKclReleaseJournal(root, saved.candidate.candidateSha);
    assert.equal(reopened.sha, saved.sha); assert.equal(reopened.candidate.candidateSha, saved.candidate.candidateSha);
    assert.deepEqual(reopened.files[0].bytes, bytes);
    assert.equal((await git(repo, 'status', '--porcelain')).stdout.trim(), '');
    assert.equal((await git(repo, 'rev-parse', 'HEAD')).stdout.trim(), before);
    await assert.rejects(() => persistKclReleaseJournal(root, repo, [projected]), /already exists/i);
    await writeFile(join(root, 'releases', 'objects', `${sha(bytes)}.bin`), 'tampered');
    // A summary is navigation only, not a byte-level or deployment verification.
    assert.equal((await listKclReleaseHistory(root,repo)).entries.length, 1);
    await assert.rejects(() => readKclReleaseJournal(root, saved.candidate.candidateSha), /hash|corrupt/i);
  } finally { await rm(repo, { recursive: true, force: true }); await rm(root, { recursive: true, force: true }); }
});
