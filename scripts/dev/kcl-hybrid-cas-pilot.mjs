#!/usr/bin/env node
// Owner-run only. Default mode is offline dry-run; no Blob SDK call is made.
import { get, put, del, BlobError, BlobPreconditionFailedError } from '@vercel/blob';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pilotPlan, runPilot, previewCleanup, executeCleanup, PILOT_MAX_OBJECT_BYTES } from './kcl-hybrid-cas-pilot-core.mjs';

const args = process.argv.slice(2);
const runId = args.find(arg => arg.startsWith('--run-id='))?.slice(9);
if (args.some(arg => !arg.startsWith('--run-id=') && arg !== '--execute' && arg !== '--cleanup') ||
  args.filter(arg => arg.startsWith('--run-id=')).length !== 1 ||
  args.filter(arg => arg === '--execute').length > 1 || args.filter(arg => arg === '--cleanup').length > 1)
  throw new Error('Use exactly --run-id=<UUID> [--cleanup] [--execute]');
const plan = pilotPlan(runId);
const ledgerPath = join(tmpdir(), `kcl-hybrid-cas-pilot-${runId}.json`);
const cleanup = args.includes('--cleanup'), execute = args.includes('--execute');
console.log(JSON.stringify({ mode: cleanup ? execute ? 'cleanup-execute' : 'cleanup-dry-run' : execute ? 'pilot-execute' : 'pilot-dry-run',
  ...plan, ledgerPath, scope: 'exact isolated pilot objects only',
  note: 'Discarded response is a local simulation, not proof of a real network interruption.' }, null, 2));
if (!cleanup && !execute) process.exit(0);
if (execute && process.env[cleanup ? 'KCL_HYBRID_CAS_PILOT_CLEANUP_APPROVAL' : 'KCL_HYBRID_CAS_PILOT_APPROVAL'] !== runId)
  throw new Error('Explicit matching owner approval missing');
const token = process.env.KCL_HYBRID_BLOB_PILOT_TOKEN;
if (!token || token.length < 20) throw new Error('Dedicated private pilot token missing');
const gateway = {
  async get(pathname, options) {
    const result = await get(pathname, { ...options, token });
    if (!result) return null;
    if (result.statusCode !== 200 || !result.stream || result.blob.pathname !== pathname ||
      !Number.isSafeInteger(result.blob.size) || result.blob.size < 1 || result.blob.size > PILOT_MAX_OBJECT_BYTES)
      throw new Error('Pilot SDK fresh read identity uncertain');
    const chunks = []; let length = 0;
    for await (const chunk of result.stream) {
      length += chunk.length;
      if (length > PILOT_MAX_OBJECT_BYTES) throw new Error('Pilot SDK read size limit');
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    if (bytes.length !== result.blob.size) throw new Error('Pilot SDK read length mismatch');
    return { pathname: result.blob.pathname, bytes, etag: result.blob.etag };
  },
  async put(pathname, bytes, options) {
    const result = await put(pathname, Buffer.from(bytes), { ...options, token, addRandomSuffix: false });
    return { pathname: result.pathname, etag: result.etag };
  },
  async del(pathname, options) {
    await del(pathname, { token, ifMatch: options.ifMatch });
  },
};
const classes = { BlobError, BlobPreconditionFailedError };
try {
  if (!cleanup) {
    await runPilot({ runId, gateway, classes, ledgerPath });
    console.log(`Pilot PASS. Exact ledger: ${ledgerPath}`);
  } else if (!execute) {
    const preview = await previewCleanup({ runId, gateway, ledgerPath });
    console.log(JSON.stringify(preview, null, 2));
    if (preview.blocked) process.exitCode = 2;
  } else {
    const result = await executeCleanup({ runId, gateway, ledgerPath,
      approved: process.env.KCL_HYBRID_CAS_PILOT_CLEANUP_APPROVAL });
    console.log(JSON.stringify(result, null, 2));
  }
} catch (error) {
  // Error details from the SDK can include URLs; keep logs and ledger token-free.
  console.error(`${cleanup ? 'Cleanup' : 'Pilot'} FAIL or uncertain (${error?.name ?? 'UnknownError'}). Inspect exact ledger: ${ledgerPath}`);
  process.exitCode = 1;
}
