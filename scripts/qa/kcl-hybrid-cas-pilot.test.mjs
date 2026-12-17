import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { BlobError, BlobPreconditionFailedError, BlobAccessError } from '@vercel/blob';
import { runPilot, previewCleanup, executeCleanup, pilotPlan } from '../dev/kcl-hybrid-cas-pilot-core.mjs';

const classes = { BlobError, BlobPreconditionFailedError };
function fake(fault = null) {
  const objects = new Map(), calls = []; let serial = 0;
  return {
    objects, calls,
    async get(pathname, options) {
      assert.deepEqual(options, { access: 'private', useCache: false });
      calls.push(['get', pathname]);
      const current = objects.get(pathname);
      return current ? { pathname, bytes: Buffer.from(current.bytes), etag: current.etag } : null;
    },
    async put(pathname, bytes, options) {
      assert.equal(options.access, 'private');
      calls.push(['put', pathname, options]);
      const current = objects.get(pathname);
      if (current && !options.allowOverwrite) {
        if (fault === 'networkDuplicate') throw new Error('network');
        if (fault === 'authDuplicate') throw new BlobAccessError();
        throw new BlobError('Blob already exists');
      }
      if (options.allowOverwrite && (!current || current.etag !== options.ifMatch)) {
        if (fault === 'parallelAuth' && options.ifMatch === 'etag-3') throw new BlobAccessError();
        throw new BlobPreconditionFailedError();
      }
      const etag = `etag-${++serial}`;
      objects.set(pathname, { bytes: fault === 'winnerMismatch' && options.ifMatch === 'etag-3' ? Buffer.from('corrupt') : Buffer.from(bytes), etag });
      return { pathname, etag };
    },
    async del(pathname, options) {
      assert.ok(options.ifMatch);
      calls.push(['del', pathname, options]);
      const current = objects.get(pathname);
      if (!current || current.etag !== options.ifMatch) throw new BlobPreconditionFailedError();
      if (fault === 'uncertainCleanup' && pathname.endsWith('/0.json')) return;
      objects.delete(pathname);
    },
  };
}
async function fixture(fn) {
  const root = await mkdtemp(join(tmpdir(), 'kcl-hyb-pilot-test-'));
  const runId = randomUUID(), ledgerPath = join(root, `ledger-${runId}.json`);
  try { return await fn({ runId, ledgerPath }); }
  finally {
    const target = resolve(root), parent = resolve(tmpdir());
    if (!target.startsWith(parent + sep) || !target.split(sep).at(-1).startsWith('kcl-hyb-pilot-test-'))
      throw new Error('Unsafe pilot test cleanup');
    await rm(target, { recursive: true, force: true });
  }
}

test('pilot proves exact SDK preconditions, one CAS winner, ABA and stale delete; cleanup is exact', () => fixture(async ({ runId, ledgerPath }) => {
  const io = fake(), plan = pilotPlan(runId);
  await runPilot({ runId, gateway: io, classes, ledgerPath });
  const ledger = JSON.parse(await readFile(ledgerPath, 'utf8'));
  assert.equal(ledger.complete, true);
  assert.equal(ledger.objects[2].deleted, true);
  assert.ok(ledger.events.some(row => row.step === 'parallel-cas' && row.outcome === 'verified'));
  assert.ok(ledger.events.some(row => row.step === 'stale-delete' && row.outcome === 'verified-rejection'));
  assert.ok(ledger.events.some(row => row.step === 'aba-raw-etag' && row.outcome === 'verified'));
  assert.ok(ledger.events.some(row => row.step === 'aba-hyb-mutation-id' && row.outcome === 'verified'));
  assert.ok(io.calls.every(call => call[1].startsWith(plan.prefix)));
  const dry = await previewCleanup({ runId, gateway: io, ledgerPath });
  assert.deepEqual(dry.rows.map(row => row.state), ['verified', 'verified', 'missing']);
  await assert.rejects(executeCleanup({ runId, gateway: io, ledgerPath, approved: 'wrong' }), /approval/);
  assert.equal((await executeCleanup({ runId, gateway: io, ledgerPath, approved: runId })).deleted, 2);
  assert.equal(io.objects.size, 0);
  assert.ok(io.calls.filter(call => call[0] === 'del').every(call => typeof call[1] === 'string' && call[2].ifMatch));
}));

for (const [fault, pattern] of [
  ['networkDuplicate', /infrastructure/], ['authDuplicate', /infrastructure/],
  ['parallelAuth', /Parallel CAS/], ['winnerMismatch', /winner readback/],
]) test(`${fault} cannot count as pilot PASS`, () => fixture(async ({ runId, ledgerPath }) => {
  const io = fake(fault);
  await assert.rejects(runPilot({ runId, gateway: io, classes, ledgerPath }), pattern);
  const ledger = JSON.parse(await readFile(ledgerPath, 'utf8'));
  assert.equal(ledger.complete, false);
  assert.ok(ledger.events.some(row => row.step === 'pilot' && row.outcome === 'failed'));
}));

test('cleanup retains ledger on uncertain delete and blocks a forged pathname', () => fixture(async ({ runId, ledgerPath }) => {
  const io = fake('uncertainCleanup');
  await runPilot({ runId, gateway: io, classes, ledgerPath });
  await assert.rejects(executeCleanup({ runId, gateway: io, ledgerPath, approved: runId }), /uncertain/);
  assert.ok((await readFile(ledgerPath, 'utf8')).includes('"uncertain"'));
  const ledger = JSON.parse(await readFile(ledgerPath, 'utf8'));
  ledger.objects[0].pathname = 'hybrid/v1/heads/forged.json';
  await writeFile(ledgerPath, JSON.stringify(ledger));
  await assert.rejects(previewCleanup({ runId, gateway: io, ledgerPath }), /Invalid pilot ledger object/);
}));

test('cleanup blocks same pilot pathname with unknown bytes', () => fixture(async ({ runId, ledgerPath }) => {
  const io = fake(), plan = pilotPlan(runId);
  await runPilot({ runId, gateway: io, classes, ledgerPath });
  io.objects.get(plan.paths[0]).bytes = Buffer.from('corrupt');
  const dry = await previewCleanup({ runId, gateway: io, ledgerPath });
  assert.equal(dry.blocked, true);
  await assert.rejects(executeCleanup({ runId, gateway: io, ledgerPath, approved: runId }), /blocked/);
  assert.equal(io.objects.has(plan.paths[0]), true);
}));
