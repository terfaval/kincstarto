import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { persistKclReleaseJournal, readKclReleaseJournal, advanceKclReleaseJournal } from '../../src/lib/kclReleaseJournal.ts';
import { commitKclRelease, recoverKclRelease, pushKclRelease, reconcileKclPush } from '../../src/lib/kclReleaseTransaction.ts';
import { prepareKclRollback, readKclRollbackProjections } from '../../src/lib/kclReleaseRollback.ts';

const run = promisify(execFile);
const git = (repo, ...args) => run('git', ['-C', repo, ...args]);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function put(repo, path, bytes) { const target = join(repo, ...path.split('/')); await mkdir(dirname(target), { recursive: true }); await writeFile(target, bytes); }

test('isolated frozen journal commits exactly selected content once and leaves remote and third module unchanged', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'kcl-release-commit-repo-'));
  const bare = await mkdtemp(join(tmpdir(), 'kcl-release-commit-bare-'));
  const root = await mkdtemp(join(tmpdir(), 'kcl-release-commit-workspace-'));
  try {
    await git(bare, 'init', '--bare'); await git(repo, 'init', '-b', 'main');
    await git(repo, 'config', 'user.name', 'KCL Fixture'); await git(repo, 'config', 'user.email', 'kcl-fixture@example.invalid');
    await put(repo, 'data/content/shiori/library.json', 'old-shiori');
    await put(repo, 'data/content/kaori/catalog.json', 'old-kaori');
    await put(repo, 'data/content/yasuragi/catalog.json', 'untouched');
    await git(repo, 'add', '--', 'data/content/shiori/library.json', 'data/content/kaori/catalog.json', 'data/content/yasuragi/catalog.json');
    await git(repo, 'commit', '-m', 'fixture base'); await git(repo, 'remote', 'add', 'origin', bare); await git(repo, 'push', '-u', 'origin', 'main');
    const base = (await git(repo, 'rev-parse', 'HEAD')).stdout.trim();
    const make = (module, path, value) => ({ module, readyForRelease: true, acceptedSha: sha(`accepted-${module}`),
      files: [{ path, bytes: Buffer.from(value), sha256: sha(value) }] });
    const projected = [make('shiori', 'data/content/shiori/library.json', 'new-shiori'),
      make('kaori', 'data/content/kaori/catalog.json', 'new-kaori')];
    // Shiori's complete projection also requires its covers manifest.
    projected[0].files.push({ path: 'data/content/shiori/covers.json', bytes: Buffer.from('{}'), sha256: sha('{}') });
    const frozen = await persistKclReleaseJournal(root, repo, projected, { remoteUrl: bare });
    await assert.rejects(() => commitKclRelease(root, repo, frozen.candidate.candidateSha, bare, async () => projected, false), /confirmation/i);
    await assert.rejects(() => commitKclRelease(root, repo, frozen.candidate.candidateSha, `${bare}-wrong`, async () => projected, true), /remote/i);
    await put(repo, 'foreign.txt', 'dirty');
    await assert.rejects(() => commitKclRelease(root, repo, frozen.candidate.candidateSha, bare, async () => projected, true), /worktree|clean/i);
    await rm(join(repo, 'foreign.txt'));
    await assert.rejects(() => commitKclRelease(root, repo, frozen.candidate.candidateSha, bare,
      async () => [{ ...projected[0], acceptedSha: sha('changed-source') }, projected[1]], true), /stale/i);
    assert.equal((await readKclReleaseJournal(root, frozen.candidate.candidateSha, repo)).state, 'frozen');
    const result = await commitKclRelease(root, repo, frozen.candidate.candidateSha, bare, async () => projected, true);
    assert.equal(result.state, 'local-committed'); assert.equal(result.parent, base);
    assert.notEqual(result.commit, base);
    assert.equal((await git(repo, 'rev-parse', 'HEAD^')).stdout.trim(), base);
    assert.equal((await git(bare, 'rev-parse', 'refs/heads/main')).stdout.trim(), base);
    assert.equal(await readFile(join(repo, 'data/content/yasuragi/catalog.json'), 'utf8'), 'untouched');
    assert.deepEqual((await git(repo, 'diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD')).stdout.trim().split(/\r?\n/).sort(),
      ['data/content/kaori/catalog.json', 'data/content/shiori/covers.json', 'data/content/shiori/library.json']);
    const repeated = await commitKclRelease(root, repo, frozen.candidate.candidateSha, bare, async () => projected, true);
    assert.equal(repeated.commit, result.commit);
    assert.equal((await git(repo, 'rev-parse', 'HEAD')).stdout.trim(), result.commit);
    assert.equal((await git(repo, 'status', '--porcelain')).stdout.trim(), '');
    assert.equal((await readKclReleaseJournal(root, frozen.candidate.candidateSha, repo)).state, 'local-committed');
    await assert.rejects(() => prepareKclRollback(root, repo, frozen.candidate.candidateSha, ['kaori']), /pushed/i);
    await assert.rejects(() => pushKclRelease(root, repo, frozen.candidate.candidateSha, false), /confirmation/i);
    await git(repo, 'remote', 'set-url', '--push', 'origin', `${bare}-unexpected`);
    await assert.rejects(() => pushKclRelease(root, repo, frozen.candidate.candidateSha, true), /remote/i);
    await git(repo, 'config', '--unset-all', 'remote.origin.pushurl');
    const tree = (await git(bare, 'rev-parse', `${base}^{tree}`)).stdout.trim();
    const concurrent = (await git(bare, 'commit-tree', tree, '-p', base, '-m', 'concurrent fixture')).stdout.trim();
    await git(bare, 'update-ref', 'refs/heads/main', concurrent);
    await assert.rejects(() => pushKclRelease(root, repo, frozen.candidate.candidateSha, true), /tip/i);
    await git(bare, 'update-ref', 'refs/heads/main', base);
    const pushed = await pushKclRelease(root, repo, frozen.candidate.candidateSha, true);
    assert.equal(pushed.state, 'pushed'); assert.equal(pushed.commit, result.commit);
    assert.equal((await git(bare, 'rev-parse', 'refs/heads/main')).stdout.trim(), result.commit);
    assert.equal((await readKclReleaseJournal(root, frozen.candidate.candidateSha, repo)).state, 'pushed');
    await assert.rejects(() => prepareKclRollback(root, repo, frozen.candidate.candidateSha, ['kaori', 'kaori']), /selection/i);
    await assert.rejects(() => prepareKclRollback(root, repo, frozen.candidate.candidateSha, ['yasuragi']), /selected modules/i);
    await mkdir(join(root, 'yasuragi', 'practice-v2-drafts'), { recursive: true });
    await writeFile(join(root, 'yasuragi', 'practice-v2-drafts', 'new-draft.json'), 'editorial untouched');
    const rollback = await prepareKclRollback(root, repo, frozen.candidate.candidateSha, ['kaori']);
    assert.deepEqual(rollback.journal.candidate.modules, ['kaori']);
    assert.deepEqual(await readKclRollbackProjections(root, repo, frozen.candidate.candidateSha, ['kaori']), rollback.projections);
    const rollbackCommit = await commitKclRelease(root, repo, rollback.journal.candidate.candidateSha, bare,
      async () => rollback.projections, true);
    assert.notEqual(rollbackCommit.commit, result.commit);
    assert.equal(await readFile(join(repo, 'data/content/kaori/catalog.json'), 'utf8'), 'old-kaori');
    assert.equal(await readFile(join(repo, 'data/content/shiori/library.json'), 'utf8'), 'new-shiori');
    assert.equal(await readFile(join(root, 'yasuragi', 'practice-v2-drafts', 'new-draft.json'), 'utf8'), 'editorial untouched');
    assert.equal((await git(bare, 'rev-parse', 'refs/heads/main')).stdout.trim(), result.commit);
    await pushKclRelease(root, repo, rollback.journal.candidate.candidateSha, true);
    assert.equal((await git(bare, 'rev-parse', 'refs/heads/main')).stdout.trim(), rollbackCommit.commit);
  } finally { await rm(repo, { recursive: true, force: true }); await rm(bare, { recursive: true, force: true }); await rm(root, { recursive: true, force: true }); }
});

test('interrupted exact staging recovers only owned bytes; foreign edit stops recovery', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'kcl-release-recover-repo-'));
  const bare = await mkdtemp(join(tmpdir(), 'kcl-release-recover-bare-'));
  const root = await mkdtemp(join(tmpdir(), 'kcl-release-recover-workspace-'));
  try {
    await git(bare, 'init', '--bare'); await git(repo, 'init', '-b', 'main');
    await git(repo, 'config', 'user.name', 'KCL Fixture'); await git(repo, 'config', 'user.email', 'kcl-fixture@example.invalid');
    await put(repo, 'data/content/kaori/catalog.json', 'before');
    await git(repo, 'add', '--', 'data/content/kaori/catalog.json'); await git(repo, 'commit', '-m', 'fixture base');
    await git(repo, 'remote', 'add', 'origin', bare); await git(repo, 'push', '-u', 'origin', 'main');
    const base = (await git(repo, 'rev-parse', 'HEAD')).stdout.trim();
    const bytes = Buffer.from('after');
    const projected = [{ module: 'kaori', readyForRelease: true, acceptedSha: sha('accepted'),
      files: [{ path: 'data/content/kaori/catalog.json', bytes, sha256: sha(bytes) }] }];
    const frozen = await persistKclReleaseJournal(root, repo, projected, { remoteUrl: bare });
    await assert.rejects(() => commitKclRelease(root, repo, frozen.candidate.candidateSha, bare, async () => projected, true,
      { beforeGitCommit: async () => { throw new Error('injected interruption'); } }), /injected interruption/);
    assert.equal((await readKclReleaseJournal(root, frozen.candidate.candidateSha, repo)).state, 'recovery-required');
    await put(repo, 'data/content/kaori/catalog.json', 'foreign change');
    await assert.rejects(() => recoverKclRelease(root, repo, frozen.candidate.candidateSha, true), /foreign|unexpected/i);
    assert.equal(await readFile(join(repo, 'data/content/kaori/catalog.json'), 'utf8'), 'foreign change');
    await put(repo, 'data/content/kaori/catalog.json', bytes);
    const recovered = await recoverKclRelease(root, repo, frozen.candidate.candidateSha, true);
    assert.equal(recovered.state, 'recovered');
    assert.equal(await readFile(join(repo, 'data/content/kaori/catalog.json'), 'utf8'), 'before');
    assert.equal((await git(repo, 'status', '--porcelain')).stdout.trim(), '');
    assert.equal((await git(repo, 'rev-parse', 'HEAD')).stdout.trim(), base);
    assert.equal((await git(bare, 'rev-parse', 'refs/heads/main')).stdout.trim(), base);
  } finally { await rm(repo, { recursive: true, force: true }); await rm(bare, { recursive: true, force: true }); await rm(root, { recursive: true, force: true }); }
});

test('restart after commit but before journal CAS identifies the one existing commit', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'kcl-release-after-commit-repo-'));
  const bare = await mkdtemp(join(tmpdir(), 'kcl-release-after-commit-bare-'));
  const root = await mkdtemp(join(tmpdir(), 'kcl-release-after-commit-workspace-'));
  try {
    await git(bare, 'init', '--bare'); await git(repo, 'init', '-b', 'main');
    await git(repo, 'config', 'user.name', 'KCL Fixture'); await git(repo, 'config', 'user.email', 'kcl-fixture@example.invalid');
    await put(repo, 'data/content/kaori/catalog.json', 'before');
    await git(repo, 'add', '--', 'data/content/kaori/catalog.json'); await git(repo, 'commit', '-m', 'fixture base');
    await git(repo, 'remote', 'add', 'origin', bare); await git(repo, 'push', '-u', 'origin', 'main');
    const bytes = Buffer.from('after');
    const projected = [{ module: 'kaori', readyForRelease: true, acceptedSha: sha('accepted'),
      files: [{ path: 'data/content/kaori/catalog.json', bytes, sha256: sha(bytes) }] }];
    const frozen = await persistKclReleaseJournal(root, repo, projected, { remoteUrl: bare });
    await assert.rejects(() => commitKclRelease(root, repo, frozen.candidate.candidateSha, bare, async () => projected, true,
      { afterGitCommit: async () => { throw new Error('injected journal interruption'); } }), /injected journal interruption/);
    const committed = (await git(repo, 'rev-parse', 'HEAD')).stdout.trim();
    assert.equal((await readKclReleaseJournal(root, frozen.candidate.candidateSha, repo)).state, 'recovery-required');
    const recovered = await recoverKclRelease(root, repo, frozen.candidate.candidateSha, true);
    assert.equal(recovered.state, 'local-committed'); assert.equal(recovered.commit, committed);
    assert.equal((await git(repo, 'rev-parse', 'HEAD')).stdout.trim(), committed);
    assert.equal((await git(bare, 'rev-parse', 'refs/heads/main')).stdout.trim(), frozen.candidate.head);
    await assert.rejects(() => pushKclRelease(root, repo, frozen.candidate.candidateSha, true,
      { afterPushBeforeReadback: async () => { throw new Error('injected readback interruption'); } }), /injected readback interruption/);
    assert.equal((await readKclReleaseJournal(root, frozen.candidate.candidateSha, repo)).state, 'push-pending');
    await git(repo, 'remote', 'set-url', '--push', 'origin', `${bare}-unexpected`);
    await assert.rejects(() => reconcileKclPush(root, repo, frozen.candidate.candidateSha), /remote/i);
    await git(repo, 'config', '--unset-all', 'remote.origin.pushurl');
    const reconciled = await reconcileKclPush(root, repo, frozen.candidate.candidateSha);
    assert.equal(reconciled.state, 'pushed'); assert.equal(reconciled.commit, committed);
  } finally { await rm(repo, { recursive: true, force: true }); await rm(bare, { recursive: true, force: true }); await rm(root, { recursive: true, force: true }); }
});


test('failed push readback acknowledges only the exact frozen commit, even after a later local code fix', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'kcl-release-readback-repo-'));
  const bare = await mkdtemp(join(tmpdir(), 'kcl-release-readback-bare-'));
  const root = await mkdtemp(join(tmpdir(), 'kcl-release-readback-workspace-'));
  try {
    await git(bare, 'init', '--bare'); await git(repo, 'init', '-b', 'main');
    await git(repo, 'config', 'user.name', 'KCL Fixture'); await git(repo, 'config', 'user.email', 'kcl-fixture@example.invalid');
    await put(repo, 'data/content/kaori/catalog.json', 'before');
    await git(repo, 'add', '--', 'data/content/kaori/catalog.json'); await git(repo, 'commit', '-m', 'fixture base');
    await git(repo, 'remote', 'add', 'origin', bare); await git(repo, 'push', '-u', 'origin', 'main');
    const base = (await git(repo, 'rev-parse', 'HEAD')).stdout.trim();
    const bytes = Buffer.from('after');
    const projected = [{ module: 'kaori', readyForRelease: true, acceptedSha: sha('accepted'),
      files: [{ path: 'data/content/kaori/catalog.json', bytes, sha256: sha(bytes) }] }];
    const frozen = await persistKclReleaseJournal(root, repo, projected, { remoteUrl: bare });
    const id = frozen.candidate.candidateSha;
    const result = await commitKclRelease(root, repo, id, bare, async () => projected, true);
    let journal = await readKclReleaseJournal(root, id, repo);
    journal = await advanceKclReleaseJournal(root, repo, journal, { state: 'push-pending', parent: base, commit: result.commit });
    journal = await advanceKclReleaseJournal(root, repo, journal, { state: 'push-failed', parent: base, commit: result.commit });
    const notSent = await reconcileKclPush(root, repo, id);
    assert.equal(notSent.state, 'push-failed'); assert.equal(notSent.remoteTip, base);
    assert.equal((await readKclReleaseJournal(root, id, repo)).sha, journal.sha);
    const tree = (await git(bare, 'rev-parse', `${base}^{tree}`)).stdout.trim();
    await git(bare, 'config', 'user.name', 'KCL Fixture'); await git(bare, 'config', 'user.email', 'kcl-fixture@example.invalid');
    const divergent = (await git(bare, 'commit-tree', tree, '-p', base, '-m', 'divergent fixture')).stdout.trim();
    await git(bare, 'update-ref', 'refs/heads/main', divergent);
    await assert.rejects(() => reconcileKclPush(root, repo, id), /diverged/i);
    assert.equal((await readKclReleaseJournal(root, id, repo)).sha, journal.sha);
    await git(bare, 'update-ref', 'refs/heads/main', base);
    // Simulate a transfer whose acknowledgement was lost, after the failed state was recorded.
    await git(repo, 'push', 'origin', 'main');
    await put(repo, 'fix.ts', 'later code fix'); await git(repo, 'add', '--', 'fix.ts'); await git(repo, 'commit', '-m', 'later code fix');
    const later = (await git(repo, 'rev-parse', 'HEAD')).stdout.trim();
    // Actual push still requires exactly the frozen HEAD and clean index/worktree.
    await assert.rejects(() => pushKclRelease(root, repo, id, true), /branch|commit|parent/i);
    await git(repo, 'remote', 'set-url', '--push', 'origin', `${bare}-unexpected`);
    await assert.rejects(() => reconcileKclPush(root, repo, id), /remote/i);
    await git(repo, 'config', '--unset-all', 'remote.origin.pushurl');
    // Reconciliation is a local CAS only; even an unrelated uncommitted file is untouched.
    await put(repo, 'working.txt', 'untouched');
    const recovered = await reconcileKclPush(root, repo, id);
    assert.equal(recovered.state, 'pushed'); assert.equal(recovered.commit, result.commit);
    assert.equal((await readKclReleaseJournal(root, id, repo)).state, 'pushed');
    assert.equal((await git(repo, 'rev-parse', 'HEAD')).stdout.trim(), later);
    assert.equal((await git(bare, 'rev-parse', 'refs/heads/main')).stdout.trim(), result.commit);
    assert.equal(await readFile(join(repo, 'working.txt'), 'utf8'), 'untouched');
    assert.equal((await reconcileKclPush(root, repo, id)).state, 'pushed');
  } finally { await rm(repo, { recursive: true, force: true }); await rm(bare, { recursive: true, force: true }); await rm(root, { recursive: true, force: true }); }
});
