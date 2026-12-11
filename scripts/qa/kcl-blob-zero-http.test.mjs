import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createAdminSession } from '../../src/lib/adminSession.ts';

const run = promisify(execFile);
async function unusedPort() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
const count = text => (text.match(/^blob-call$/gm) ?? []).length;

test('repo HTTP reads have instrumented zero Vercel Blob IO with configured dummy tokens', { timeout: 90000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kcl-blob-probe-'));
  const log = join(dir, 'calls.log');
  const probe = resolve('scripts/qa/kcl-blob-fetch-probe.cjs');
  const fake = id => `vercel_blob_rw_${id}_12345678`;
  let child;
  try {
    // Positive control: the actual @vercel/blob SDK must pass through the probe.
    await run(process.execPath, ['-r', probe, '-e',
      "require('@vercel/blob').get('fixture/test.json',{access:'private',token:'vercel_blob_rw_fixture_12345678',useCache:false}).catch(()=>{})"],
    { cwd: process.cwd(), env: { ...process.env, KCL_BLOB_PROBE_FILE: log }, timeout: 15000 });
    assert.equal(count(await readFile(log, 'utf8')), 1);
    const port = await unusedPort();
    const env = { ...process.env };
    const localEnv = await readFile('.env.local', 'utf8').catch(() => '');
    for (const line of localEnv.split(/\r?\n/)) {
      const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
      if (match) env[match[1]] = '';
    }
    Object.assign(env, { NODE_ENV: 'production', ADMIN_KEY: 'kcl-repo-blob-fixture', ADMIN_PASSWORD: '', KCL_BLOB_PROBE_FILE: log,
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require=${probe}`.trim(),
      KCL_LOCAL_MODE: '', KCL_WORKSPACE_DIR: '', KCL_SHIORI_REPO_READ: '1',
      KCL_KAORI_REPO_READ: '1', KCL_YASURAGI_REPO_READ: '1', KCL_YASURAGI_GRADUAL_READ: '',
      BLOB_READ_WRITE_TOKEN: fake('publicfixture'), SHIORI_PRIVATE_BLOB_READ_WRITE_TOKEN: fake('shiorifixture'),
      KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN: fake('kaorifixture'),
      YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN: fake('yasuragifixture'),
      YASURAGI_PUBLICATION_BLOB_TOKEN: fake('publicationfixture'),
      OPENAI_API_KEY: '', KCL_RELEASE_GIT_ENABLED: '' });
    child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port)],
      { cwd: process.cwd(), env, stdio: 'ignore', windowsHide: true });
    const base = `http://127.0.0.1:${port}`;
    let up = false;
    for (let attempt = 0; attempt < 75; attempt++) {
      try { await fetch(`${base}/api/kaori`); up = true; break; }
      catch { await delay(500); }
    }
    assert.ok(up, 'isolated Next production server did not start');
    for (const path of ['/api/kaori', '/shiori', '/yasuragi', '/yasuragi/missing-fixture']) {
      const response = await fetch(`${base}${path}`);
      assert.ok((path === '/yasuragi' ? [200, 500, 503] : [404, 500, 503]).includes(response.status),
        `${path} returned an unexpected status: ${response.status}`);
      await response.arrayBuffer();
    }
    const cookie = `kinc_admin_session=${createAdminSession(env.ADMIN_KEY, false)}`;
    assert.equal((await fetch(`${base}/yasuragi`, { headers: { Cookie: cookie } })).status, 200);
    const calls = await readFile(log, 'utf8');
    assert.ok((calls.match(/^probe-ready$/gm) ?? []).length >= 2, 'HTTP server did not load network probe');
    assert.equal(count(calls), 1, 'no additional Vercel Blob SDK fetch may occur in repo mode');
  } finally {
    child?.kill();
    await rm(dir, { recursive: true, force: true });
  }
});
test('local HTTP admin and logged-out boundaries avoid Blob with configured dummy tokens', { timeout: 90000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kcl-local-blob-probe-'));
  const log = join(dir, 'calls.log');
  const root = join(dir, 'workspace');
  const probe = resolve('scripts/qa/kcl-blob-fetch-probe.cjs');
  const port = await unusedPort();
  const base = `http://127.0.0.1:${port}`;
  const env = { ...process.env };
  const localEnv = await readFile('.env.local', 'utf8').catch(() => '');
  for (const line of localEnv.split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
    if (match) env[match[1]] = '';
  }
  Object.assign(env, { NODE_ENV: 'development', ADMIN_KEY: 'kcl-local-blob-fixture', ADMIN_PASSWORD: '',
    KCL_BLOB_PROBE_FILE: log, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require=${probe}`.trim(),
    KCL_LOCAL_MODE: '1', KCL_WORKSPACE_DIR: root, KCL_SHIORI_REPO_READ: '', KCL_KAORI_REPO_READ: '',
    KCL_YASURAGI_REPO_READ: '', KCL_YASURAGI_GRADUAL_READ: '', KCL_RELEASE_GIT_ENABLED: '',
    BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_publicfixture_12345678',
    SHIORI_PRIVATE_BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_shiorifixture_12345678',
    KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_kaorifixture_12345678',
    YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_yasuragifixture_12345678',
    YASURAGI_PUBLICATION_BLOB_TOKEN: 'vercel_blob_rw_publicationfixture_12345678', OPENAI_API_KEY: '' });
  let child;
  try {
    await mkdir(root);
    child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', String(port)],
      { cwd: process.cwd(), env, stdio: 'ignore', windowsHide: true });
    let up = false;
    for (let attempt = 0; attempt < 75; attempt++) {
      try { await fetch(`${base}/api/admin/kcl/yasuragi/accepted`); up = true; break; }
      catch { await delay(500); }
    }
    assert.ok(up, 'local Next fixture did not start');
    const cookie = `kinc_admin_session=${createAdminSession(env.ADMIN_KEY, false)}`;
    assert.equal((await fetch(`${base}/api/admin/kcl/yasuragi/accepted`)).status, 401);
    let acceptedStatus = 404;
    for (let attempt = 0; attempt < 10 && acceptedStatus === 404; attempt++) {
      acceptedStatus = (await fetch(`${base}/api/admin/kcl/yasuragi/accepted`, { headers: { Cookie: cookie } })).status;
      if (acceptedStatus === 404) await delay(500);
    }
    assert.equal(acceptedStatus, 200);
    assert.equal((await fetch(`${base}/api/kaori`)).status, 401);
    assert.equal((await fetch(`${base}/shiori`, { redirect: 'manual' })).status, 307);
    assert.equal((await fetch(`${base}/kaori`, { redirect: 'manual' })).status, 307);
    const calls = await readFile(log, 'utf8');
    assert.ok((calls.match(/^probe-ready$/gm) ?? []).length >= 2);
    assert.equal(count(calls), 0);
  } finally {
    child?.kill();
    await rm(dir, { recursive: true, force: true });
  }
});

test('gradual source reaches the explicit legacy Blob read under a blocked network probe', { timeout: 30000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kcl-gradual-blob-probe-'));
  const log = join(dir, 'calls.log');
  const probe = resolve('scripts/qa/kcl-blob-fetch-probe.cjs');
  const port = await unusedPort();
  let mockCalls = 0;
  const mock = createHttpServer((request, response) => {
    if (!request.url?.startsWith('/api/blob?')) { response.writeHead(404).end(); return; }
    mockCalls++;
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ blobs: [], cursor: null, hasMore: false }));
  });
  await new Promise(resolve => mock.listen(0, '127.0.0.1', resolve));
  const mockPort = mock.address().port;
  const env = { ...process.env };
  const localEnv = await readFile('.env.local', 'utf8').catch(() => '');
  for (const line of localEnv.split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
    if (match) env[match[1]] = '';
  }
  Object.assign(env, { NODE_ENV: 'production', ADMIN_KEY: 'kcl-gradual-blob-fixture', ADMIN_PASSWORD: '', KCL_BLOB_PROBE_FILE: log,
    VERCEL_BLOB_API_URL: `http://127.0.0.1:${mockPort}/api/blob`, VERCEL_BLOB_RETRIES: '0',
    NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require=${probe}`.trim(),
    KCL_LOCAL_MODE: '', KCL_WORKSPACE_DIR: '', KCL_SHIORI_REPO_READ: '', KCL_KAORI_REPO_READ: '',
    KCL_YASURAGI_REPO_READ: '', KCL_YASURAGI_GRADUAL_READ: '1',
    BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_publicfixture_12345678',
    YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_yasuragifixture_12345678',
    YASURAGI_PUBLICATION_BLOB_TOKEN: 'vercel_blob_rw_publicationfixture_12345678', OPENAI_API_KEY: '' });
  let child;
  try {
    child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port)],
      { cwd: process.cwd(), env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let serverOutput = '';
    child.stdout.on('data', chunk => { serverOutput = `${serverOutput}${chunk}`.slice(-1000); });
    child.stderr.on('data', chunk => { serverOutput = `${serverOutput}${chunk}`.slice(-1000); });
    const base = `http://127.0.0.1:${port}`;
    let ready = false;
    for (let attempt = 0; attempt < 30; attempt++) {
      try { const heartbeat = await fetch(`${base}/manifest.webmanifest`, { signal: AbortSignal.timeout(1000) });
        ready = heartbeat.status === 200; if (ready) break; }
      catch { /* wait for Next */ }
      await delay(250);
    }
    assert.ok(ready, `gradual server did not start: ${serverOutput}`);
    const response = await fetch(`${base}/yasuragi`, { signal: AbortSignal.timeout(8000) });
    assert.equal(response.status, 200);
    await response.arrayBuffer();
    const cookie = `kinc_admin_session=${createAdminSession(env.ADMIN_KEY, false)}`;
    assert.equal((await fetch(`${base}/yasuragi`, { headers: { Cookie: cookie }, signal: AbortSignal.timeout(8000) })).status, 200);
    const calls = await readFile(log, 'utf8');
    assert.ok(mockCalls > 0, `gradual reader did not reach local legacy Blob fixture: ${serverOutput}`);
    assert.equal(count(calls), 0, 'gradual fixture must not call an external Blob origin');
  } finally {
    child?.kill(); child?.stdout?.destroy(); child?.stderr?.destroy(); child?.unref();
    mock.closeAllConnections();
    await new Promise(resolve => mock.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});
