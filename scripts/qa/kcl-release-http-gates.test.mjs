import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createAdminSession } from '../../src/lib/adminSession.ts';

async function unusedPort() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

test('release HTTP gates deny unauthenticated, foreign-origin and disabled Git operations', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl-release-http-'));
  const port = await unusedPort();
  const base = `http://127.0.0.1:${port}`;
  const env = { ...process.env };
  const localEnv = await readFile('.env.local', 'utf8').catch(() => '');
  for (const line of localEnv.split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
    if (match) env[match[1]] = '';
  }
  for (const key of ['BLOB_READ_WRITE_TOKEN', 'VERCEL_BLOB_READ_WRITE_TOKEN', 'AWS_ACCESS_KEY_ID',
    'AWS_SECRET_ACCESS_KEY', 'KCL_SHIORI_REPO_READ', 'KCL_KAORI_REPO_READ', 'KCL_YASURAGI_REPO_READ',
    'KCL_YASURAGI_GRADUAL_READ', 'KCL_RELEASE_GIT_ENABLED']) env[key] = '';
  Object.assign(env, { ADMIN_KEY: 'kcl-fixture-http-secret', ADMIN_PASSWORD: '', KCL_LOCAL_MODE: '1',
    KCL_WORKSPACE_DIR: root, NODE_ENV: 'development' });
  const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', String(port)],
    { cwd: process.cwd(), env, stdio: 'ignore', windowsHide: true });
  try {
    let up = false;
    for (let attempt = 0; attempt < 75; attempt++) {
      try { await fetch(`${base}/api/admin/kcl/release?candidateSha=${'a'.repeat(64)}`); up = true; break; }
      catch { await delay(500); }
    }
    assert.ok(up, 'isolated Next dev server did not start');
    const cookie = `kinc_admin_session=${createAdminSession(env.ADMIN_KEY, false)}`;
    const post = (headers = {}) => fetch(`${base}/api/admin/kcl/release/transaction`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-KCL-Release-Confirmed': 'push', ...headers },
      body: JSON.stringify({ action: 'push', candidateSha: 'a'.repeat(64), expectedCommit: 'b'.repeat(40) }) });
    assert.equal((await fetch(`${base}/api/admin/kcl/release?candidateSha=${'a'.repeat(64)}`)).status, 401);
    assert.equal((await post({ Origin: base })).status, 401);
    assert.equal((await post({ Cookie: cookie })).status, 403);
    assert.equal((await post({ Cookie: cookie, Origin: 'http://example.invalid' })).status, 403);
    assert.equal((await post({ Cookie: cookie, Origin: base })).status, 403);
    assert.equal((await fetch(`${base}/api/admin/kcl/release?candidateSha=bad`, { headers: { Cookie: cookie } })).status, 400);
  } finally {
    child.kill();
    await rm(root, { recursive: true, force: true });
  }
});
