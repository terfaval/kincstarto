import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { startFixtureServer, assertFixturePortFree, fixtureEnvironment } from './kcl-http-fixture.mjs';

// A launcher starts a separate worker; killing only the launcher will not close its port.
const worker = `const http = require('node:http');
http.createServer((req,res)=>{
 if(req.url==='/hang'){res.writeHead(200);res.write('partial');return;}
 if(req.url==='/not-ready'){res.writeHead(503).end();return;}
 res.end('fixture-worker');
}).listen(Number(process.argv[1]),'127.0.0.1');`;
const launcher = `const {spawn}=require('node:child_process');
spawn(process.execPath,['-e',${JSON.stringify(worker)},process.argv[1]],{stdio:'ignore'});
setInterval(()=>{},1000);`;
const options = { cwd: process.cwd(), env: await fixtureEnvironment(process.cwd(), 'production', {}), args: port => ['-e', launcher, String(port)], readyPath: '/', startupMs: 12000 };

test('two consecutive launcher/worker runs release the entire serving port and tolerate repeated stop', { timeout: 90000 }, async () => {
  for (let i = 0; i < 2; i++) {
    const server = await startFixtureServer(options);
    try {
      assert.equal((await server.request('/')).body.toString(), 'fixture-worker');
      await assert.rejects(() => server.request('//example.invalid/'), /relative/);
    } finally { await server.stop(); }
    await server.stop();
    await assertFixturePortFree(server.port);
  }
});
test('response-body timeout is bounded and worker port is released on cleanup', { timeout: 60000 }, async () => {
  const server = await startFixtureServer(options);
  try { await assert.rejects(() => server.request('/hang', {}, 300), /abort|timeout/i); }
  finally { await server.stop(); }
  await assertFixturePortFree(server.port);
});
test('failed readiness also tears down the worker before returning', { timeout: 60000 }, async () => {
  let port;
  await assert.rejects(() => startFixtureServer({ ...options, startupMs: 1500, readyPath: '/not-ready',
    args: value => { port = value; return options.args(value); } }), /readiness timed out/);
  assert.ok(port);
  await assertFixturePortFree(port);
});
test('fixture child environment excludes inherited credentials and shadows dotenv keys', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kcl-fixture-env-'));
  const old = process.env.KCL_TEST_SECRET_SENTINEL;
  try {
    process.env.KCL_TEST_SECRET_SENTINEL = 'private-test-sentinel';
    await writeFile(join(dir, '.env.local'), 'export PRIVATE_KEY=private-test-sentinel\nOTHER.KEY: private-test-sentinel\n');
    await writeFile(join(dir, '.env.production'), 'PRODUCTION_SECRET=private-test-sentinel\n');
    const env = await fixtureEnvironment(dir, 'production', { ADMIN_KEY: 'synthetic-only' });
    assert.equal(env.KCL_TEST_SECRET_SENTINEL, undefined);
    assert.equal(env.PRIVATE_KEY, ''); assert.equal(env['OTHER.KEY'], ''); assert.equal(env.PRODUCTION_SECRET, '');
    assert.equal(env.ADMIN_KEY, 'synthetic-only'); assert.equal(env.NEXT_TELEMETRY_DISABLED, '1');
    assert.ok(!Object.values(env).includes('private-test-sentinel'));
  } finally {
    if (old === undefined) delete process.env.KCL_TEST_SECRET_SENTINEL; else process.env.KCL_TEST_SECRET_SENTINEL = old;
    await rm(dir, { recursive: true, force: true });
  }
});
