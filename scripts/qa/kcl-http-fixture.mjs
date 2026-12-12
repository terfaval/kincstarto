// Test-only, loopback HTTP server lifecycle. No application or release-mode overrides.
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:net';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const run = promisify(execFile);
const host = '127.0.0.1';
const windows = process.platform === 'win32';

async function bindPort(port) {
  const server = createServer();
  const address = await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen({ host, port, exclusive: true }, () => resolve(server.address()));
  });
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return address.port;
}

export async function assertFixturePortFree(port, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  do {
    try { await bindPort(port); return; }
    catch (error) { if (error.code !== 'EADDRINUSE') throw error; }
    await delay(100);
  } while (Date.now() < deadline);
  throw new Error(`Fixture port ${port} is still occupied after teardown`);
}

// Preserve only OS/runtime essentials, not inherited app credentials or NODE_OPTIONS.
// Next may load dotenv files in its cwd: shadow all declared keys without reading their values into logs.
export async function fixtureEnvironment(cwd, mode, overrides) {
  if (!['development', 'production'].includes(mode)) throw new Error('Invalid fixture mode');
  const essentials = /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|SYSTEMDRIVE|TEMP|TMP|TMPDIR|USERPROFILE|HOME|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|LANG|LC_ALL|TZ|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE)$/i;
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => essentials.test(key)));
  for (const name of ['.env', '.env.local', `.env.${mode}`, `.env.${mode}.local`]) {
    const source = await readFile(join(cwd, name), 'utf8').catch(error => {
      if (error.code === 'ENOENT') return ''; throw error;
    });
    // Match dotenv's key syntax, including optional export and dotted/hyphenated keys.
    for (const line of source.split(/\r?\n/)) {
      const match = /^\s*(?:export\s+)?([\w.-]+)\s*(?:=|:\s)/.exec(line);
      if (match && !essentials.test(match[1])) env[match[1]] = '';
    }
  }
  return { ...env, NODE_ENV: mode, NEXT_TELEMETRY_DISABLED: '1', CI: '1', ...overrides };
}

export async function startFixtureServer({ args, cwd, env, readyPath = '/manifest.webmanifest',
  startupMs = 60000, requestMs = 60000, stopMs = 15000 }) {
  const port = await bindPort(0);
  const base = `http://${host}:${port}`;
  const child = spawn(process.execPath, args(port), { cwd, env, stdio: 'ignore', windowsHide: true, detached: !windows });
  let outcome;
  const closed = new Promise(resolve => {
    child.once('error', error => { outcome = { error }; resolve(outcome); });
    child.once('exit', (code, signal) => { outcome ??= { code, signal }; resolve(outcome); });
    child.once('close', (code, signal) => { outcome ??= { code, signal }; resolve(outcome); });
  });
  let stopping;
  async function stop() {
    if (stopping) return stopping;
    stopping = (async () => {
      let killError;
      if (child.pid) {
        if (windows) {
          // Killing the launcher alone leaves the Next worker alive. Never kill by port/name.
          if (child.exitCode === null && child.signalCode === null) {
            try { await run(join(process.env.SystemRoot || process.env.SYSTEMROOT || 'C:\\Windows', 'System32', 'taskkill.exe'),
              ['/PID', String(child.pid), '/T', '/F'], { timeout: stopMs, windowsHide: true }); }
            catch (error) { killError = error; }
          }
        } else {
          // The detached child is the leader of its own process group.
          try { process.kill(-child.pid, 'SIGKILL'); }
          catch (error) { if (error.code !== 'ESRCH') killError = error; }
        }
      }
      if (killError) {
        child.kill('SIGKILL');
        throw new Error(`Fixture process-tree termination failed: ${killError.message}`);
      }
      const signal = AbortSignal.timeout(stopMs);
      await new Promise((resolve, reject) => {
        const abort = () => reject(new Error('Fixture launcher did not close after tree termination'));
        signal.addEventListener('abort', abort, { once: true });
        closed.then(() => { signal.removeEventListener('abort', abort); resolve(); });
      });
      await assertFixturePortFree(port, stopMs);
      if (killError) throw new Error('Fixture process-tree termination failed', { cause: killError });
    })();
    return stopping;
  }
  async function request(path, options = {}, timeoutMs = requestMs) {
    if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) throw new Error('Only fixture-relative HTTP paths are allowed');
    const url = new URL(path, base);
    if (url.origin !== base) throw new Error('Fixture request escaped loopback');
    // No implicit redirects to another origin; timeout also covers body consumption.
    const signal = AbortSignal.timeout(timeoutMs);
    const response = await fetch(url, { ...options, redirect: 'manual', signal });
    return { status: response.status, headers: response.headers, body: Buffer.from(await response.arrayBuffer()) };
  }
  try {
    const deadline = Date.now() + startupMs;
    while (Date.now() < deadline) {
      if (outcome || child.exitCode !== null || child.signalCode !== null) throw new Error('Fixture launcher exited before readiness');
      try {
        const response = await request(readyPath, {}, Math.max(1, Math.min(1500, deadline - Date.now())));
        if (response.status === 200 && !outcome && child.exitCode === null && child.signalCode === null) return { port, base, request, stop };
      } catch { /* bounded startup polling */ }
      await delay(200);
    }
    throw new Error('Fixture server readiness timed out');
  } catch (error) {
    try { await stop(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Fixture startup and teardown failed'); }
    throw error;
  }
}

export function startNextFixture({ cwd, env, mode, ...options }) {
  if (!['start', 'dev'].includes(mode)) throw new Error('Invalid Next fixture mode');
  return startFixtureServer({ cwd, env, ...options,
    args: port => ['node_modules/next/dist/bin/next', mode, '-H', host, '-p', String(port)] });
}
