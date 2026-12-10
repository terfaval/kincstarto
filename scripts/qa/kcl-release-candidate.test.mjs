import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { freezeKclCandidate, verifyKclCandidate, verifyKclGitReleaseBoundary } from '../../src/lib/kclReleaseCandidate.ts';

const run = promisify(execFile);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (repo, ...args) => run('git', ['-C', repo, ...args]);
async function put(repo, path, bytes) { const target = join(repo, ...path.split('/')); await mkdir(dirname(target), { recursive: true }); await writeFile(target, bytes); }

test('isolated Git candidate freezes only selected module files and detects stale base or index', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'kcl01-git-'));
  try {
    await git(repo, 'init', '-b', 'main');
    await git(repo, 'config', 'user.name', 'KCL Test');
    await git(repo, 'config', 'user.email', 'kcl-test@example.invalid');
    const oldCover = `public/content/shiori/covers/${'a'.repeat(64)}.png`;
    await put(repo, 'data/content/shiori/library.json', '{}');
    await put(repo, 'data/content/shiori/covers.json', '{}');
    await put(repo, oldCover, 'old');
    await put(repo, 'data/content/kaori/catalog.json', 'kaori-untouched');
    await git(repo, 'add', '--', 'data/content/shiori', 'public/content/shiori', 'data/content/kaori');
    await git(repo, 'commit', '-m', 'fixture base');
    const bytes = Buffer.from('{"books":[]}');
    const projected = { module: 'shiori', acceptedSha: sha('accepted'), readyForRelease: true, files: [
      { path: 'data/content/shiori/library.json', bytes, sha256: sha(bytes) },
      { path: 'data/content/shiori/covers.json', bytes: Buffer.from('{}'), sha256: sha('{}') },
    ] };
    const frozen = await freezeKclCandidate(repo, [projected]);
    assert.deepEqual(frozen.modules, ['shiori']);
    assert.deepEqual(frozen.removed.map(item => item.path), [oldCover]);
    assert.equal(frozen.files.find(item => item.path.endsWith('library.json')).change, 'modify');
    assert.equal(JSON.stringify(frozen).includes('kaori'), false);
    assert.equal((await verifyKclCandidate(repo, frozen, [projected])).candidateSha, frozen.candidateSha);
    await put(repo, 'foreign.txt', 'staged');
    await git(repo, 'add', '--', 'foreign.txt');
    await assert.rejects(() => verifyKclCandidate(repo, frozen, [projected]), /index is not empty/);
    await git(repo, 'reset', '--', 'foreign.txt');
    await put(repo, 'data/content/shiori/library.json', 'changed after preview');
    await assert.rejects(() => verifyKclCandidate(repo, frozen, [projected]), /stale/);
    const unsafe = { ...projected, files: [{ path: 'data/content/shiori/../secret.json', bytes, sha256: sha(bytes) }] };
    await assert.rejects(() => freezeKclCandidate(repo, [unsafe]), /Invalid KCL projection file/);
    const kaoriExtra = { module: 'kaori', acceptedSha: sha('accepted-kaori'), readyForRelease: true, files: [
      { path: 'data/content/kaori/private.json', bytes, sha256: sha(bytes) },
    ] };
    await assert.rejects(() => freezeKclCandidate(repo, [kaoriExtra]), /Invalid KCL projection file/);
    const yasuragiExtra = { module: 'yasuragi', acceptedSha: sha('accepted-yasuragi'), readyForRelease: true, files: [
      { path: 'data/content/yasuragi/private.json', bytes, sha256: sha(bytes) },
    ] };
    await assert.rejects(() => freezeKclCandidate(repo, [yasuragiExtra]), /Invalid KCL projection file/);
    const v1Files = ['data/content/yasuragi/v1/catalog.json', 'data/content/yasuragi/v1/legacy_fixture.json'];
    const v1Projected = { module: 'yasuragi', acceptedSha: sha('accepted-v1'), readyForRelease: true,
      files: v1Files.map(path => ({ path, bytes, sha256: sha(bytes) })) };
    const v1Frozen = await freezeKclCandidate(repo, [v1Projected]);
    assert.deepEqual(v1Frozen.files.map(item => item.path), v1Files);
    const equipmentPath = `public/content/yasuragi/equipment/${sha(bytes)}.png`;
    const equipmentFrozen = await freezeKclCandidate(repo, [{ ...v1Projected, files: [
      ...v1Projected.files, { path: equipmentPath, bytes, sha256: sha(bytes) },
    ] }]);
    assert.ok(equipmentFrozen.files.some(item => item.path === equipmentPath));
    await assert.rejects(() => freezeKclCandidate(repo, [{ ...v1Projected, files: [
      { path: 'public/content/yasuragi/equipment/private.png', bytes, sha256: sha(bytes) },
    ] }]), /Invalid KCL projection file/);
    await assert.rejects(() => freezeKclCandidate(repo, [{ ...v1Projected, files: [
      { path: 'data/content/yasuragi/v1/private/secret.json', bytes, sha256: sha(bytes) },
    ] }]), /Invalid KCL projection file/);
    const external = await mkdtemp(join(tmpdir(), 'kcl01-git-outside-'));
    try {
      await put(external, 'catalog.json', 'outside');
      await symlink(external, join(repo, 'data/content/yasuragi'), 'junction');
      const linked = { module: 'yasuragi', acceptedSha: sha('accepted-yasuragi'), readyForRelease: true, files: [
        { path: 'data/content/yasuragi/catalog.json', bytes, sha256: sha(bytes) },
      ] };
      await assert.rejects(() => freezeKclCandidate(repo, [linked]), /symlink|junction/i);
    } finally { await rm(external, { recursive: true, force: true }); }
    await put(repo, 'data/content/shiori/library.json', '{}');
    await git(repo, 'add', '--', 'foreign.txt');
    await git(repo, 'commit', '-m', 'fixture unrelated commit');
    await assert.rejects(() => verifyKclCandidate(repo, frozen, [projected]), /stale/);
  } finally { await rm(repo, { recursive: true, force: true }); }
});

test('isolated Git release guard checks remote tip, outbound commits and clean worktree before writes', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'kcl01-guard-'));
  const bare = await mkdtemp(join(tmpdir(), 'kcl01-guard-remote-'));
  const otherBare = await mkdtemp(join(tmpdir(), 'kcl01-guard-other-'));
  try {
    await git(bare, 'init', '--bare');
    await git(repo, 'init', '-b', 'main');
    await git(repo, 'config', 'user.name', 'KCL Test');
    await git(repo, 'config', 'user.email', 'kcl-test@example.invalid');
    await put(repo, 'README.md', 'fixture');
    await git(repo, 'add', '--', 'README.md');
    await git(repo, 'commit', '-m', 'fixture base');
    await git(repo, 'remote', 'add', 'origin', bare);
    await git(repo, 'push', '-u', 'origin', 'main');
    const head = (await git(repo, 'rev-parse', 'HEAD')).stdout.trim();
    const expected = { branch: 'main', head, remoteUrl: bare };
    assert.equal((await verifyKclGitReleaseBoundary(repo, expected)).head, head);
    await git(repo, 'remote', 'set-url', '--push', 'origin', otherBare);
    await assert.rejects(() => verifyKclGitReleaseBoundary(repo, expected), /push.*(remote|url|target)/i);
    await git(repo, 'config', '--unset-all', 'remote.origin.pushurl');
    await git(repo, 'config', 'url.https://example.invalid/.insteadOf', 'unrelated-prefix');
    await assert.rejects(() => verifyKclGitReleaseBoundary(repo, expected), /rewrite/i);
    await git(repo, 'config', '--unset-all', 'url.https://example.invalid/.insteadOf');
    await put(repo, 'stray.txt', 'dirty');
    await assert.rejects(() => verifyKclGitReleaseBoundary(repo, expected), /worktree/i);
    await rm(join(repo, 'stray.txt'));
    await put(repo, 'README.md', 'next');
    await git(repo, 'add', '--', 'README.md');
    await git(repo, 'commit', '-m', 'outbound fixture');
    const outboundHead = (await git(repo, 'rev-parse', 'HEAD')).stdout.trim();
    await assert.rejects(() => verifyKclGitReleaseBoundary(repo, { ...expected, head: outboundHead }), /outbound|remote tip/i);
  } finally { await rm(repo, { recursive: true, force: true }); await rm(bare, { recursive: true, force: true }); await rm(otherBare, { recursive: true, force: true }); }
});

test('isolated fixture stages exact candidate files, pushes separately, and rolls back with a new commit', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'kcl01-release-fixture-'));
  const bare = await mkdtemp(join(tmpdir(), 'kcl01-release-bare-'));
  try {
    await git(bare, 'init', '--bare');
    await git(repo, 'init', '-b', 'main');
    await git(repo, 'config', 'user.name', 'KCL Fixture');
    await git(repo, 'config', 'user.email', 'kcl-fixture@example.invalid');
    await put(repo, 'README.md', 'unchanged');
    await put(repo, 'data/content/kaori/catalog.json', 'old');
    await git(repo, 'add', '--', 'README.md', 'data/content/kaori/catalog.json');
    await git(repo, 'commit', '-m', 'fixture base');
    await git(repo, 'remote', 'add', 'origin', bare);
    await git(repo, 'push', '-u', 'origin', 'main');
    const head = (await git(repo, 'rev-parse', 'HEAD')).stdout.trim();
    const nextBytes = Buffer.from('new');
    const projection = { module: 'kaori', acceptedSha: sha('accepted'), readyForRelease: true,
      files: [{ path: 'data/content/kaori/catalog.json', bytes: nextBytes, sha256: sha(nextBytes) }] };
    const frozen = await freezeKclCandidate(repo, [projection]);
    await verifyKclGitReleaseBoundary(repo, { branch: 'main', head, remoteUrl: bare });
    await verifyKclCandidate(repo, frozen, [projection]);
    assert.deepEqual(frozen.files.map(file => file.path), ['data/content/kaori/catalog.json']);
    await put(repo, frozen.files[0].path, nextBytes);
    await git(repo, 'add', '--', frozen.files[0].path);
    const staged = (await git(repo, 'diff', '--cached', '--name-only')).stdout.trim().split(/\r?\n/);
    assert.deepEqual(staged, frozen.files.map(file => file.path));
    await git(repo, 'commit', '-m', `KCL fixture release ${frozen.candidateSha.slice(0, 12)}`);
    const releaseHead = (await git(repo, 'rev-parse', 'HEAD')).stdout.trim();
    assert.notEqual(releaseHead, head);
    assert.equal((await git(bare, 'rev-parse', 'refs/heads/main')).stdout.trim(), head, 'commit alone must not push');
    await git(repo, 'push', 'origin', 'HEAD:refs/heads/main');
    assert.equal((await git(bare, 'rev-parse', 'refs/heads/main')).stdout.trim(), releaseHead);
    await git(repo, 'revert', '--no-edit', releaseHead);
    assert.equal(await readFile(join(repo, 'data/content/kaori/catalog.json'), 'utf8'), 'old');
    assert.equal((await git(bare, 'rev-parse', 'refs/heads/main')).stdout.trim(), releaseHead, 'rollback commit alone must not push');
    await git(repo, 'push', 'origin', 'HEAD:refs/heads/main');
    assert.equal((await git(repo, 'show', 'HEAD:README.md')).stdout.trim(), 'unchanged');
    assert.equal((await git(bare, 'rev-parse', 'refs/heads/main')).stdout.trim(), (await git(repo, 'rev-parse', 'HEAD')).stdout.trim());
  } finally { await rm(repo, { recursive: true, force: true }); await rm(bare, { recursive: true, force: true }); }
});

test('isolated rejected push leaves the local release commit intact', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'kcl01-push-fail-'));
  const bare = await mkdtemp(join(tmpdir(), 'kcl01-push-fail-bare-'));
  const competitor = await mkdtemp(join(tmpdir(), 'kcl01-push-fail-other-'));
  try {
    await git(bare, 'init', '--bare');
    await git(repo, 'init', '-b', 'main');
    await git(repo, 'config', 'user.name', 'KCL Fixture');
    await git(repo, 'config', 'user.email', 'kcl-fixture@example.invalid');
    await put(repo, 'README.md', 'base');
    await git(repo, 'add', '--', 'README.md'); await git(repo, 'commit', '-m', 'base');
    await git(repo, 'remote', 'add', 'origin', bare); await git(repo, 'push', '-u', 'origin', 'main');
    await run('git', ['clone', '-b', 'main', bare, competitor]);
    await git(competitor, 'config', 'user.name', 'Other Fixture');
    await git(competitor, 'config', 'user.email', 'other@example.invalid');
    await put(competitor, 'OTHER.md', 'other');
    await git(competitor, 'add', '--', 'OTHER.md'); await git(competitor, 'commit', '-m', 'other release');
    await git(competitor, 'push', 'origin', 'main');
    await put(repo, 'data/content/kaori/catalog.json', 'local release');
    await git(repo, 'add', '--', 'data/content/kaori/catalog.json');
    await git(repo, 'commit', '-m', 'local fixture release');
    const localHead = (await git(repo, 'rev-parse', 'HEAD')).stdout.trim();
    await assert.rejects(() => git(repo, 'push', 'origin', 'HEAD:refs/heads/main'));
    assert.equal((await git(repo, 'rev-parse', 'HEAD')).stdout.trim(), localHead);
    assert.equal(await readFile(join(repo, 'data/content/kaori/catalog.json'), 'utf8'), 'local release');
    assert.equal((await git(repo, 'status', '--porcelain')).stdout.trim(), '');
  } finally { await rm(repo, { recursive: true, force: true }); await rm(bare, { recursive: true, force: true }); await rm(competitor, { recursive: true, force: true }); }
});
