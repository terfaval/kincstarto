#!/usr/bin/env node
// Owner-run only. Dry-run is the default; all paths stay outside content namespaces.
import { get, put, del } from '@vercel/blob';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const id = process.argv.find(arg => arg.startsWith('--run-id='))?.slice(9);
const execute = process.argv.includes('--execute');
if (!id || !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))
  throw new Error('Provide --run-id=<UUID>');
const prefix = `hybrid-cas-pilot/v1/${id}/`;
const paths = [0, 1, 2].map(n => `${prefix}${n}.json`);
const ledger = join(tmpdir(), `kcl-hybrid-cas-pilot-${id}.json`);
const report = { schema: 'kcl.hybrid-cas-pilot.v1', runId: id, prefix, paths, events: [], complete: false };
const record = async (event, pathname, detail = '') => {
  report.events.push({ event, pathname, detail });
  await writeFile(ledger, JSON.stringify(report, null, 2), 'utf8');
};
console.log(JSON.stringify({ mode: execute ? 'execute' : 'dry-run', prefix, paths, maxObjects: 3,
  maxTotalBytes: 4096, ledger, checks: ['immutable create/retry', 'fresh get/hash', 'ifMatch update',
    'stale ETag', 'parallel CAS', 'ABA', 'discarded response reconciliation', 'conditional delete'] }, null, 2));
if (!execute) process.exit(0);
if (process.env.KCL_HYBRID_CAS_PILOT_APPROVAL !== id) throw new Error('Explicit pilot approval missing');
const token = process.env.KCL_HYBRID_BLOB_PILOT_TOKEN;
if (!token || token.length < 20) throw new Error('Pilot token missing');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const opts = { access: 'private', addRandomSuffix: false, token };
async function fresh(pathname) {
  const result = await get(pathname, { access: 'private', useCache: false, token });
  if (!result || result.statusCode !== 200 || result.blob.pathname !== pathname || result.blob.size > 4096)
    throw new Error('Fresh read identity uncertain');
  const chunks = []; let size = 0;
  for await (const chunk of result.stream) {
    size += chunk.length; if (size > 4096) throw new Error('Fresh read too large');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (bytes.length !== result.blob.size) throw new Error('Fresh read length mismatch');
  return { bytes, etag: result.blob.etag };
}
async function write(pathname, value, ifMatch) {
  const bytes = Buffer.from(JSON.stringify({ pilot: id, value }));
  if (bytes.length > 256) throw new Error('Pilot byte limit');
  await record('before-put', pathname, value);
  const result = await put(pathname, bytes, { ...opts, allowOverwrite: ifMatch !== undefined,
    ...(ifMatch ? { ifMatch } : {}) });
  if (result.pathname !== pathname) throw new Error('Put pathname mismatch');
  const after = await fresh(pathname);
  if (after.etag !== result.etag || sha(after.bytes) !== sha(bytes)) throw new Error('Put readback mismatch');
  await record('put-verified', pathname, `${value}:${after.etag}:${sha(bytes)}`);
  return after;
}
async function rejected(action, name) {
  try { await action(); } catch { await record('rejected', paths[0], name); return; }
  throw new Error(`${name} unexpectedly succeeded`);
}
await record('begin', prefix);
try {
  const first = await write(paths[0], 'A');
  await rejected(() => put(paths[0], Buffer.from('duplicate'), { ...opts, allowOverwrite: false }), 'immutable duplicate');
  const second = await write(paths[0], 'B', first.etag);
  await rejected(() => put(paths[0], Buffer.from('stale'), { ...opts, allowOverwrite: true, ifMatch: first.etag }), 'stale ETag');
  const parallel = await Promise.allSettled(['C', 'D'].map(value =>
    put(paths[0], Buffer.from(JSON.stringify({ pilot: id, value })), { ...opts, allowOverwrite: true, ifMatch: second.etag })));
  if (parallel.filter(x => x.status === 'fulfilled').length !== 1) throw new Error('Parallel CAS not exclusive');
  await record('parallel-one-winner', paths[0]);
  const third = await fresh(paths[0]);
  const fourth = await write(paths[0], 'A', third.etag);
  if (fourth.etag === first.etag) throw new Error('ABA generation unchanged');
  await rejected(() => put(paths[0], Buffer.from('ABA'), { ...opts, allowOverwrite: true, ifMatch: first.etag }), 'ABA stale ETag');
  await record('before-discarded-response-put', paths[1]);
  await put(paths[1], Buffer.from(JSON.stringify({ pilot: id, value: 'uncertain' })), { ...opts, allowOverwrite: false });
  const recovered = await fresh(paths[1]);
  if (sha(recovered.bytes) !== sha(Buffer.from(JSON.stringify({ pilot: id, value: 'uncertain' }))))
    throw new Error('Uncertain write reconciliation failed');
  await record('uncertain-reconciled', paths[1], recovered.etag);
  const disposable = await write(paths[2], 'delete-me');
  await record('before-conditional-delete', paths[2], disposable.etag);
  await del(paths[2], { token, ifMatch: disposable.etag });
  if (await get(paths[2], { access: 'private', useCache: false, token })) throw new Error('Conditional delete readback failed');
  await record('conditional-delete-verified', paths[2]);
  report.complete = true; await writeFile(ledger, JSON.stringify(report, null, 2), 'utf8');
  console.log(`Pilot PASS. Exact object ledger: ${ledger}`);
} catch (error) {
  await record('failed', prefix, error instanceof Error ? error.message : 'unknown');
  console.error(`Pilot FAILED. Preserve objects; inspect exact ledger: ${ledger}`);
  process.exitCode = 1;
}
