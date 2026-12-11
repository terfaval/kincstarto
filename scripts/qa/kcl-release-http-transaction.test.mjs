import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createAdminSession } from '../../src/lib/adminSession.ts';
import { persistKclReleaseJournal, readKclReleaseJournal } from '../../src/lib/kclReleaseJournal.ts';
import { commitKclRelease, pushKclRelease } from '../../src/lib/kclReleaseTransaction.ts';

const run = promisify(execFile);
const git = (repo, ...args) => run('git', ['-C', repo, ...args]);
const sha = value => createHash('sha256').update(value).digest('hex');
async function put(repo, path, value) {
  const file = join(repo, ...path.split('/'));
  await mkdir(dirname(file), { recursive: true }); await writeFile(file, value);
}
async function unusedPort() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

test('authenticated HTTP forward rollback commits and pushes only to an isolated fixture remote', { timeout: 120000 }, async () => {
  const repo = await mkdtemp(join(process.cwd(), '.kcl-http-repo-'));
  const bare = await mkdtemp(join(process.cwd(), '.kcl-http-bare-'));
  const root = await mkdtemp(join(process.cwd(), '.kcl-http-workspace-'));
  let child;
  try {
    const projectDir = process.cwd();
    await cp(join(projectDir, 'src', 'features', 'shiori', 'covers', 'resources'),
      join(repo, 'src', 'features', 'shiori', 'covers', 'resources'), { recursive: true });
    await mkdir(join(repo, 'public', 'symbols'), { recursive: true });
    for (const name of ['mon-shiori-ink.svg', 'hanko-shiori.svg'])
      await cp(join(projectDir, 'public', 'symbols', name), join(repo, 'public', 'symbols', name));
    await git(bare, 'init', '--bare'); await git(repo, 'init', '-b', 'main');
    await git(repo, 'config', 'user.name', 'KCL Fixture');
    await git(repo, 'config', 'user.email', 'kcl-fixture@example.invalid');
    await put(repo, 'data/content/kaori/catalog.json', 'before');
    await git(repo, 'add', '--', 'data/content/kaori/catalog.json', 'src/features/shiori/covers/resources', 'public/symbols');
    await git(repo, 'commit', '-m', 'fixture base');
    await git(repo, 'remote', 'add', 'origin', bare);
    await git(repo, 'push', '-u', 'origin', 'main');
    const projection = [{ module: 'kaori', readyForRelease: true, acceptedSha: sha('fixture-accepted'),
      files: [{ path: 'data/content/kaori/catalog.json', bytes: Buffer.from('after'), sha256: sha('after') }] }];
    const source = await persistKclReleaseJournal(root, repo, projection, { remoteUrl: bare });
    await commitKclRelease(root, repo, source.candidate.candidateSha, bare, async () => projection, true);
    await pushKclRelease(root, repo, source.candidate.candidateSha, true);
    const committed = await readKclReleaseJournal(root, source.candidate.candidateSha, repo);
    assert.equal(committed.state, 'pushed');
    const port = await unusedPort();
    const base = `http://127.0.0.1:${port}`;
    const origin = `http://localhost:${port}`;
    const env = { ...process.env };
    const localEnv = await readFile('.env.local', 'utf8').catch(() => '');
    for (const line of localEnv.split(/\r?\n/)) {
      const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
      if (match) env[match[1]] = '';
    }
    for (const key of ['BLOB_READ_WRITE_TOKEN', 'VERCEL_BLOB_READ_WRITE_TOKEN', 'AWS_ACCESS_KEY_ID',
      'AWS_SECRET_ACCESS_KEY', 'KCL_SHIORI_REPO_READ', 'KCL_KAORI_REPO_READ', 'KCL_YASURAGI_REPO_READ',
      'KCL_YASURAGI_GRADUAL_READ']) env[key] = '';
    Object.assign(env, { ADMIN_KEY: 'kcl-fixture-http-transaction', ADMIN_PASSWORD: '', NODE_ENV: 'development',
      KCL_LOCAL_MODE: '1', KCL_WORKSPACE_DIR: root, KCL_RELEASE_GIT_ENABLED: '1',
      KCL_RELEASE_APPROVED_REMOTE: bare, KCL_RELEASE_APPROVED_BRANCH: 'main' });
    child = spawn(process.execPath, [join(projectDir, 'node_modules', 'next', 'dist', 'bin', 'next'),
      'dev', projectDir, '-p', String(port)], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let serverOutput = '';
    child.stdout.on('data', chunk => { serverOutput = `${serverOutput}${chunk}`.slice(-3000); });
    child.stderr.on('data', chunk => { serverOutput = `${serverOutput}${chunk}`.slice(-3000); });
    let up = false;
    for (let attempt = 0; attempt < 75; attempt++) {
      try { await fetch(`${base}/api/admin/kcl/release?candidateSha=${source.candidate.candidateSha}`); up = true; break; }
      catch { await delay(500); }
    }
    assert.ok(up, `isolated Next dev server did not start: ${serverOutput}`);
    const cookie = `kinc_admin_session=${createAdminSession(env.ADMIN_KEY, false)}`;
    const get = await fetch(`${base}/api/admin/kcl/release?candidateSha=${source.candidate.candidateSha}`, { headers: { Cookie: cookie } });
    if (get.status !== 200) assert.fail(`Next did not use fixture repo: ${get.status} ${await get.text()} ${serverOutput}`);
    assert.equal((await get.json()).state, 'pushed');
    const post = (action, candidateSha, expectedCommit, modules) => fetch(`${base}/api/admin/kcl/release/transaction`, {
      method: 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json',
        'X-KCL-Release-Confirmed': action }, body: JSON.stringify({ action, candidateSha,
        ...(expectedCommit ? { expectedCommit } : {}), ...(modules ? { modules } : {}) }) });
    const prepared = await post('prepare-rollback', source.candidate.candidateSha, committed.commit, ['kaori']);
    if (prepared.status !== 201) assert.fail(`prepare-rollback: ${prepared.status} ${(await prepared.text()).slice(0, 200)} ${serverOutput}`);
    const rollback = await prepared.json();
    assert.equal(rollback.state, 'frozen');
    const committedRollback = await post('commit', rollback.candidateSha, committed.commit);
    if (committedRollback.status !== 200) assert.fail(`commit: ${committedRollback.status} ${await committedRollback.text()}`);
    const rollbackCommit = await committedRollback.json();
    assert.equal(rollbackCommit.state, 'local-committed');
    assert.equal(await readFile(join(repo, 'data/content/kaori/catalog.json'), 'utf8'), 'before');
    assert.equal((await git(bare, 'rev-parse', 'refs/heads/main')).stdout.trim(), committed.commit);
    const pushed = await post('push', rollback.candidateSha, rollbackCommit.commit);
    if (pushed.status !== 200) assert.fail(`push: ${pushed.status} ${await pushed.text()}`);
    assert.equal((await pushed.json()).state, 'pushed');
    assert.equal((await git(bare, 'rev-parse', 'refs/heads/main')).stdout.trim(), rollbackCommit.commit);
  } finally {
    if (child && child.exitCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve));
      if (process.platform === 'win32') await run('taskkill', ['/PID', String(child.pid), '/T', '/F']).catch(() => {});
      else child.kill();
      await Promise.race([exited, delay(3000)]);
    }
    child?.stdout?.destroy(); child?.stderr?.destroy(); child?.unref();
    await rm(repo, { recursive: true, force: true, maxRetries: 2, retryDelay: 200 }).catch(() => {});
    await rm(bare, { recursive: true, force: true, maxRetries: 2, retryDelay: 200 }).catch(() => {});
    await rm(root, { recursive: true, force: true, maxRetries: 2, retryDelay: 200 }).catch(() => {});
  }
});
