import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createAdminSession } from '../../src/lib/adminSession.ts';
import { fixtureEnvironment, startNextFixture } from './kcl-http-fixture.mjs';

const run = promisify(execFile);
const cwd = process.cwd();
const probe = resolve('scripts/qa/kcl-blob-fetch-probe.cjs');
const fake = id => `vercel_blob_rw_${id}_12345678`;
const count = text => (text.match(/^blob-call$/gm) ?? []).length;
function assertNoExternal(calls) {
  assert.doesNotMatch(calls, /^external-call$/m, 'fixture attempted non-Blob external fetch');
}
async function modeEnvironment(mode, log, overrides) {
  return fixtureEnvironment(cwd, mode, {
    ADMIN_KEY: 'kcl-http-fixture-admin', ADMIN_PASSWORD: '', KCL_BLOB_PROBE_FILE: log,
    NODE_OPTIONS: `--require="${probe.replaceAll('\\', '/')}"`,
    KCL_LOCAL_MODE: '', KCL_WORKSPACE_DIR: '', KCL_SHIORI_REPO_READ: '', KCL_KAORI_REPO_READ: '',
    KCL_YASURAGI_REPO_READ: '', KCL_YASURAGI_GRADUAL_READ: '', KCL_RELEASE_GIT_ENABLED: '',
    VERCEL_BLOB_API_URL: 'https://blob.vercel-storage.com/api/blob', VERCEL_BLOB_RETRIES: '0',
    BLOB_READ_WRITE_TOKEN: fake('publicfixture'), SHIORI_PRIVATE_BLOB_READ_WRITE_TOKEN: fake('shiorifixture'),
    KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN: fake('kaorifixture'), YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN: fake('yasuragifixture'),
    YASURAGI_PUBLICATION_BLOB_TOKEN: fake('publicationfixture'), OPENAI_API_KEY: '', ...overrides,
  });
}
const admin = env => ({ headers: { Cookie: `kinc_admin_session=${createAdminSession(env.ADMIN_KEY, false)}` } });

test('repo HTTP reads have instrumented zero Vercel Blob IO with configured dummy tokens', { timeout: 360000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kcl-blob-probe-'));
  const log = join(dir, 'calls.log');
  let server;
  try {
    const env = await modeEnvironment('production', log, {
      KCL_SHIORI_REPO_READ: '1', KCL_KAORI_REPO_READ: '1', KCL_YASURAGI_REPO_READ: '1',
    });
    // Positive control: the actual @vercel/blob SDK must pass through the probe.
    const controlEnv = { ...env };
    delete controlEnv.VERCEL_BLOB_API_URL; // The SDK's unmodified default endpoint, blocked by the preload.
    await run(process.execPath, ['-e',
      "require('@vercel/blob').get('fixture/test.json',{access:'private',token:'vercel_blob_rw_fixture_12345678',useCache:false}).catch(()=>{})"],
    { cwd, env: controlEnv, timeout: 15000 });
    assert.equal(count(await readFile(log, 'utf8')), 1);
    server = await startNextFixture({ cwd, env, mode: 'start', requestMs: 30000 });
    for (const path of ['/api/kaori', '/shiori', '/yasuragi', '/yasuragi/missing-fixture', '/yasuragi/asanas']) {
      const response = await server.request(path);
      assert.ok((path === '/yasuragi' ? [200, 500, 503] : [404, 500, 503]).includes(response.status),
        `${path} returned an unexpected status: ${response.status}`);
    }
    assert.equal((await server.request('/yasuragi', admin(env))).status, 200);
    const calls = await readFile(log, 'utf8');
    assert.ok((calls.match(/^probe-ready$/gm) ?? []).length >= 2, 'HTTP server did not load network probe');
    assert.equal(count(calls), 1, 'no additional Vercel Blob SDK fetch may occur in repo mode');
    assertNoExternal(calls);
  } finally {
    await server?.stop();
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('local HTTP admin and logged-out boundaries avoid Blob with configured dummy tokens', { timeout: 360000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kcl-local-blob-probe-'));
  const log = join(dir, 'calls.log');
  const root = join(dir, 'workspace');
  let server;
  try {
    await mkdir(root);
    const env = await modeEnvironment('development', log, { KCL_LOCAL_MODE: '1', KCL_WORKSPACE_DIR: root });
    const deadline = Date.now() + 280000;
    server = await startNextFixture({ cwd, env, mode: 'dev', startupMs: 120000, requestMs: 90000 });
    const request = (path, options) => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error('Local HTTP fixture request budget exhausted');
      return server.request(path, options, Math.min(90000, remaining));
    };
    assert.equal((await request('/api/admin/kcl/yasuragi/accepted')).status, 401);
    let acceptedStatus = 404;
    for (let attempt = 0; attempt < 10 && acceptedStatus === 404; attempt++) {
      acceptedStatus = (await request('/api/admin/kcl/yasuragi/accepted', admin(env))).status;
      if (acceptedStatus === 404) await delay(500);
    }
    assert.equal(acceptedStatus, 200);
    assert.equal((await request('/api/kaori')).status, 401);
    assert.equal((await request('/shiori')).status, 307);
    assert.equal((await request('/kaori')).status, 307);
    assert.equal((await request('/yasuragi/asanas')).status, 404);
    const calls = await readFile(log, 'utf8');
    assert.ok((calls.match(/^probe-ready$/gm) ?? []).length >= 2);
    assert.equal(count(calls), 0);
    assertNoExternal(calls);
  } finally {
    await server?.stop();
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('gradual source reaches the explicit legacy Blob read under a blocked network probe', { timeout: 240000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kcl-gradual-blob-probe-'));
  const log = join(dir, 'calls.log');
  let mockCalls = 0;
  const mock = createHttpServer((request, response) => {
    if (!request.url?.startsWith('/api/blob?')) { response.writeHead(404).end(); return; }
    mockCalls++;
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ blobs: [], cursor: null, hasMore: false }));
  });
  let server;
  try {
    await new Promise((resolve, reject) => {
      mock.once('error', reject); mock.listen(0, '127.0.0.1', resolve);
    });
    const mockPort = mock.address().port;
    const env = await modeEnvironment('production', log, {
      VERCEL_BLOB_API_URL: `http://127.0.0.1:${mockPort}/api/blob`, KCL_YASURAGI_GRADUAL_READ: '1',
    });
    server = await startNextFixture({ cwd, env, mode: 'start', requestMs: 30000 });
    assert.equal((await server.request('/yasuragi')).status, 200);
    assert.equal((await server.request('/yasuragi', admin(env))).status, 200);
    const calls = await readFile(log, 'utf8');
    assert.ok(mockCalls > 0, 'gradual reader did not reach local legacy Blob fixture');
    assert.ok((calls.match(/^probe-ready$/gm) ?? []).length >= 1, 'HTTP server did not load network probe');
    assert.equal(count(calls), 0, 'gradual fixture must not call an external Blob origin');
    assertNoExternal(calls);
  } finally {
    try { await server?.stop(); }
    finally {
      mock.closeAllConnections();
      if (mock.listening) await new Promise((resolve, reject) => mock.close(error => error ? reject(error) : resolve()));
    }
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
