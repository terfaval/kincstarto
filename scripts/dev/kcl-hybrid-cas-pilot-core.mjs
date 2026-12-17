import { createHash, randomUUID } from 'node:crypto';
import { open, readFile, rename, writeFile } from 'node:fs/promises';

const SHA = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const bytes = value => Buffer.from(JSON.stringify(value), 'utf8');
const failureName = error => /^[A-Za-z]+Error$/.test(error?.name ?? '') ? error.name : 'UnknownError';
export const PILOT_MAX_OBJECTS = 3;
export const PILOT_MAX_OBJECT_BYTES = 4096;
export const PILOT_MAX_WRITTEN_BYTES = 4096;

export function pilotPlan(runId) {
  if (!UUID.test(runId)) throw new Error('Invalid pilot UUID');
  const prefix = `hybrid-cas-pilot/v1/${runId}/`;
  return { runId, prefix, paths: [0, 1, 2].map(n => `${prefix}${n}.json`),
    maxObjects: PILOT_MAX_OBJECTS, maxObjectBytes: PILOT_MAX_OBJECT_BYTES,
    maxWrittenBytes: PILOT_MAX_WRITTEN_BYTES };
}
const cleanObject = (pathname, kind) => ({ pathname, kind, allowedSha256: [], verifiedSha256: null,
  verifiedEtag: null, deleted: false });
const objectShape = value => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).sort().join('|') === 'allowedSha256|deleted|kind|pathname|verifiedEtag|verifiedSha256' &&
  Array.isArray(value.allowedSha256) && value.allowedSha256.length <= 8 &&
  value.allowedSha256.every(item => SHA.test(item)) && new Set(value.allowedSha256).size === value.allowedSha256.length &&
  (value.verifiedSha256 === null || SHA.test(value.verifiedSha256)) &&
  (value.verifiedEtag === null || typeof value.verifiedEtag === 'string' && value.verifiedEtag.length < 256) &&
  typeof value.deleted === 'boolean';
function validateLedger(ledger, runId) {
  const plan = pilotPlan(runId);
  if (!ledger || typeof ledger !== 'object' || Array.isArray(ledger) ||
    Object.keys(ledger).sort().join('|') !== 'complete|events|objects|prefix|runId|schema|writtenBytes' ||
    ledger.schema !== 'kcl.hybrid-cas-pilot.v2' || ledger.runId !== runId || ledger.prefix !== plan.prefix ||
    typeof ledger.complete !== 'boolean' || !Number.isSafeInteger(ledger.writtenBytes) ||
    ledger.writtenBytes < 0 || ledger.writtenBytes > PILOT_MAX_WRITTEN_BYTES ||
    !Array.isArray(ledger.events) || ledger.events.length > 100 ||
    !Array.isArray(ledger.objects) || ledger.objects.length !== PILOT_MAX_OBJECTS)
    throw new Error('Invalid pilot ledger');
  for (let i = 0; i < PILOT_MAX_OBJECTS; i++) {
    const item = ledger.objects[i];
    if (!objectShape(item) || item.pathname !== plan.paths[i] ||
      item.kind !== ['head', 'immutable', 'disposable'][i] ||
      item.verifiedSha256 && !item.allowedSha256.includes(item.verifiedSha256))
      throw new Error('Invalid pilot ledger object');
  }
  return ledger;
}
async function save(ledgerPath, ledger) {
  validateLedger(ledger, ledger.runId);
  const temporary = `${ledgerPath}.${randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify(ledger, null, 2), { encoding: 'utf8', flag: 'wx' });
  await rename(temporary, ledgerPath);
}
async function load(ledgerPath, runId) {
  const raw = await readFile(ledgerPath, 'utf8');
  if (Buffer.byteLength(raw, 'utf8') > 40_000) throw new Error('Pilot ledger too large');
  return validateLedger(JSON.parse(raw), runId);
}
async function event(ledgerPath, ledger, step, outcome, pathname = null, error = null) {
  ledger.events.push({ step, outcome, pathname, ...(error ? { error: failureName(error) } : {}) });
  await save(ledgerPath, ledger);
}
function knownObject(data, kind, runId) {
  let value;
  try { value = JSON.parse(Buffer.from(data).toString('utf8')); } catch { return false; }
  if (kind === 'head') return value?.schema === 'kcl.hybrid-head.v1' &&
    value?.identity?.module === 'yasuragi' && value?.identity?.contentType === 'practice-v2' &&
    value?.identity?.contentId === `pilot_${runId}` && SHA.test(value.revisionId) && UUID.test(value.mutationId);
  return value?.pilot === runId && value?.kind === kind &&
    (kind !== 'disposable' || UUID.test(value.mutationId));
}
async function fresh(gateway, pathname) {
  const got = await gateway.get(pathname, { access: 'private', useCache: false });
  if (!got) return null;
  if (got.pathname !== pathname || typeof got.etag !== 'string' || !got.etag ||
    !(got.bytes instanceof Uint8Array) || got.bytes.length < 1 || got.bytes.length > PILOT_MAX_OBJECT_BYTES)
    throw new Error('Pilot fresh read identity uncertain');
  return { bytes: got.bytes, sha256: sha(got.bytes), etag: got.etag };
}
function isPrecondition(error, classes) { return error instanceof classes.BlobPreconditionFailedError; }
function isImmutableCollision(error, classes) {
  return isPrecondition(error, classes) ||
    error?.constructor === classes.BlobError && /already exists|already exist|pathname.*exists/i.test(error.message ?? '');
}
async function expectedReject(action, expected, classes, gateway, pathname, before, ledgerPath, ledger, step) {
  let rejected = null;
  try { await action(); } catch (error) { rejected = error; }
  if (!rejected || !(expected === 'precondition' ? isPrecondition(rejected, classes) : isImmutableCollision(rejected, classes))) {
    await event(ledgerPath, ledger, step, 'failed', pathname, rejected);
    throw new Error(`${step}: expected SDK collision/precondition; got success or infrastructure error`);
  }
  const after = await fresh(gateway, pathname);
  if (!after || after.sha256 !== before.sha256 || after.etag !== before.etag) {
    await event(ledgerPath, ledger, step, 'uncertain', pathname);
    throw new Error(`${step}: rejected write changed the object`);
  }
  await event(ledgerPath, ledger, step, 'verified-rejection', pathname);
}
async function plannedPut(gateway, ledgerPath, ledger, index, body, options, step) {
  const item = ledger.objects[index], digest = sha(body);
  if (body.length > (item.kind === 'head' ? 512 : 256) || !knownObject(body, item.kind, ledger.runId)) throw new Error('Invalid pilot write body');
  if (ledger.writtenBytes + body.length > PILOT_MAX_WRITTEN_BYTES) throw new Error('Pilot write byte limit');
  if (!item.allowedSha256.includes(digest)) item.allowedSha256.push(digest);
  ledger.writtenBytes += body.length;
  await event(ledgerPath, ledger, step, 'before-write', item.pathname);
  let response;
  try { response = await gateway.put(item.pathname, body, { access: 'private', ...options }); }
  catch (error) {
    await event(ledgerPath, ledger, step, 'uncertain', item.pathname, error);
    throw error;
  }
  const after = await fresh(gateway, item.pathname);
  if (response.pathname !== item.pathname || !after || after.sha256 !== digest || after.etag !== response.etag) {
    await event(ledgerPath, ledger, step, 'uncertain', item.pathname);
    throw new Error(`${step}: exact readback uncertain`);
  }
  item.verifiedSha256 = digest; item.verifiedEtag = after.etag; item.deleted = false;
  await event(ledgerPath, ledger, step, 'verified', item.pathname);
  return after;
}
const head = (runId, revisionId) => bytes({ schema: 'kcl.hybrid-head.v1',
  identity: { module: 'yasuragi', contentType: 'practice-v2', contentId: `pilot_${runId}` },
  revisionId, mutationId: randomUUID() });
const rev = label => sha(Buffer.from(`hybrid-pilot-revision-${label}`));

/** Real SDK is injected by the CLI; tests use an isolated fake. No prefix list is used. */
export async function runPilot({ runId, gateway, classes, ledgerPath }) {
  const plan = pilotPlan(runId);
  const handle = await open(ledgerPath, 'wx');
  await handle.close();
  const ledger = { schema: 'kcl.hybrid-cas-pilot.v2', runId, prefix: plan.prefix,
    objects: plan.paths.map((path, i) => cleanObject(path, ['head', 'immutable', 'disposable'][i])),
    events: [], writtenBytes: 0, complete: false };
  await save(ledgerPath, ledger);
  try {
    const immutable = bytes({ pilot: runId, kind: 'immutable' });
    const savedImmutable = await plannedPut(gateway, ledgerPath, ledger, 1, immutable, { allowOverwrite: false }, 'immutable-create');
    await expectedReject(() => gateway.put(plan.paths[1], immutable, { access: 'private', allowOverwrite: false }),
      'immutable', classes, gateway, plan.paths[1], savedImmutable, ledgerPath, ledger, 'immutable-repeat');
    const firstBytes = head(runId, rev('A'));
    const first = await plannedPut(gateway, ledgerPath, ledger, 0, firstBytes, { allowOverwrite: false }, 'head-create');
    const secondBytes = head(runId, rev('B'));
    const second = await plannedPut(gateway, ledgerPath, ledger, 0, secondBytes,
      { allowOverwrite: true, ifMatch: first.etag }, 'head-update');
    await expectedReject(() => gateway.put(plan.paths[0], head(runId, rev('stale')),
      { access: 'private', allowOverwrite: true, ifMatch: first.etag }),
      'precondition', classes, gateway, plan.paths[0], second, ledgerPath, ledger, 'stale-etag');
    const rivals = [head(runId, rev('C')), head(runId, rev('D'))];
    for (const candidate of rivals) ledger.objects[0].allowedSha256.push(sha(candidate));
    ledger.writtenBytes += rivals[0].length + rivals[1].length;
    if (ledger.writtenBytes > PILOT_MAX_WRITTEN_BYTES) throw new Error('Pilot write byte limit');
    await event(ledgerPath, ledger, 'parallel-cas', 'before-write', plan.paths[0]);
    const parallel = await Promise.allSettled(rivals.map(candidate => gateway.put(plan.paths[0], candidate,
      { access: 'private', allowOverwrite: true, ifMatch: second.etag })));
    const winners = parallel.flatMap((result, index) => result.status === 'fulfilled' ? [{ index, value: result.value }] : []);
    const losers = parallel.filter(result => result.status === 'rejected');
    if (winners.length !== 1 || losers.length !== 1 || !isPrecondition(losers[0].reason, classes)) {
      await event(ledgerPath, ledger, 'parallel-cas', 'failed', plan.paths[0], losers[0]?.reason);
      throw new Error('Parallel CAS did not produce one verified winner and one SDK precondition failure');
    }
    const winner = winners[0], afterParallel = await fresh(gateway, plan.paths[0]);
    if (winner.value.pathname !== plan.paths[0] || !afterParallel ||
      afterParallel.sha256 !== sha(rivals[winner.index]) || afterParallel.etag !== winner.value.etag)
      throw new Error('Parallel CAS winner readback uncertain');
    ledger.objects[0].verifiedSha256 = afterParallel.sha256; ledger.objects[0].verifiedEtag = afterParallel.etag;
    await event(ledgerPath, ledger, 'parallel-cas', 'verified', plan.paths[0]);
    const abaBytes = head(runId, rev('A'));
    const aba = await plannedPut(gateway, ledgerPath, ledger, 0, abaBytes,
      { allowOverwrite: true, ifMatch: afterParallel.etag }, 'aba-return');
    if (aba.etag === first.etag || sha(abaBytes) === sha(firstBytes)) throw new Error('Raw ETag or HYB mutation identity reused after ABA');
    await expectedReject(() => gateway.put(plan.paths[0], head(runId, rev('stale-aba')),
      { access: 'private', allowOverwrite: true, ifMatch: first.etag }),
      'precondition', classes, gateway, plan.paths[0], aba, ledgerPath, ledger, 'aba-stale-etag');
    await event(ledgerPath, ledger, 'aba-raw-etag', 'verified', plan.paths[0]);
    await event(ledgerPath, ledger, 'aba-hyb-mutation-id', 'verified', plan.paths[0]);
    const disposable = bytes({ pilot: runId, kind: 'disposable', mutationId: randomUUID() });
    const disposableItem = ledger.objects[2];
    disposableItem.allowedSha256.push(sha(disposable));
    ledger.writtenBytes += disposable.length;
    if (ledger.writtenBytes > PILOT_MAX_WRITTEN_BYTES) throw new Error('Pilot write byte limit');
    await event(ledgerPath, ledger, 'discarded-response-simulation', 'before-write', plan.paths[2]);
    try { await gateway.put(plan.paths[2], disposable, { access: 'private', allowOverwrite: false }); }
    catch (error) { await event(ledgerPath, ledger, 'discarded-response-simulation', 'uncertain', plan.paths[2], error); throw error; }
    // Deliberately discard the SDK response. This proves only local reconciliation, not network interruption.
    const discarded = await fresh(gateway, plan.paths[2]);
    if (!discarded || discarded.sha256 !== sha(disposable)) throw new Error('Discarded response reconciliation uncertain');
    disposableItem.verifiedSha256 = discarded.sha256; disposableItem.verifiedEtag = discarded.etag;
    await event(ledgerPath, ledger, 'discarded-response-simulation', 'local-response-discard-only', plan.paths[2]);
    const newerDisposable = bytes({ pilot: runId, kind: 'disposable', mutationId: randomUUID() });
    const currentDisposable = await plannedPut(gateway, ledgerPath, ledger, 2, newerDisposable,
      { allowOverwrite: true, ifMatch: discarded.etag }, 'delete-target-update');
    await expectedReject(() => gateway.del(plan.paths[2], { ifMatch: discarded.etag }),
      'precondition', classes, gateway, plan.paths[2], currentDisposable, ledgerPath, ledger, 'stale-delete');
    await event(ledgerPath, ledger, 'conditional-delete', 'before-delete', plan.paths[2]);
    try { await gateway.del(plan.paths[2], { ifMatch: currentDisposable.etag }); }
    catch (error) { await event(ledgerPath, ledger, 'conditional-delete', 'uncertain', plan.paths[2], error); throw error; }
    if (await fresh(gateway, plan.paths[2])) throw new Error('Conditional delete readback uncertain');
    ledger.objects[2].deleted = true; ledger.objects[2].verifiedSha256 = null; ledger.objects[2].verifiedEtag = null;
    await event(ledgerPath, ledger, 'conditional-delete', 'verified', plan.paths[2]);
    ledger.complete = true;
    await event(ledgerPath, ledger, 'pilot', 'complete');
    return { ledgerPath, plan, complete: true };
  } catch (error) {
    await event(ledgerPath, ledger, 'pilot', 'failed', null, error);
    throw error;
  }
}

/** Read-only exact reconciliation. A mismatched object blocks every cleanup write. */
export async function previewCleanup({ runId, gateway, ledgerPath }) {
  const ledger = await load(ledgerPath, runId);
  const rows = [];
  for (const item of ledger.objects) {
    const current = await fresh(gateway, item.pathname);
    const state = !current ? 'missing' : item.allowedSha256.includes(current.sha256) &&
      knownObject(current.bytes, item.kind, runId) ? 'verified' : 'blocked';
    rows.push({ pathname: item.pathname, state, sha256: current?.sha256 ?? null,
      etag: current?.etag ?? null, bytes: current?.bytes.length ?? 0 });
  }
  return { runId, ledgerPath, rows, blocked: rows.some(row => row.state === 'blocked') };
}

export async function executeCleanup({ runId, gateway, ledgerPath, approved }) {
  if (approved !== runId) throw new Error('Explicit cleanup approval missing');
  const preview = await previewCleanup({ runId, gateway, ledgerPath });
  if (preview.blocked) throw new Error('Pilot cleanup blocked by object identity mismatch');
  const ledger = await load(ledgerPath, runId);
  for (const row of preview.rows) {
    if (row.state === 'missing') continue;
    const current = await fresh(gateway, row.pathname);
    if (!current || current.sha256 !== row.sha256 || current.etag !== row.etag) {
      await event(ledgerPath, ledger, 'cleanup', 'changed-before-delete', row.pathname);
      throw new Error('Pilot cleanup object changed before delete');
    }
    await event(ledgerPath, ledger, 'cleanup', 'before-delete', row.pathname);
    try { await gateway.del(row.pathname, { ifMatch: current.etag }); }
    catch (error) { await event(ledgerPath, ledger, 'cleanup', 'uncertain', row.pathname, error); throw error; }
    if (await fresh(gateway, row.pathname)) {
      await event(ledgerPath, ledger, 'cleanup', 'uncertain', row.pathname);
      throw new Error('Pilot cleanup delete readback uncertain');
    }
    const item = ledger.objects.find(value => value.pathname === row.pathname);
    item.deleted = true; item.verifiedSha256 = null; item.verifiedEtag = null;
    await event(ledgerPath, ledger, 'cleanup', 'deleted-verified', row.pathname);
  }
  return { ledgerPath, deleted: preview.rows.filter(row => row.state === 'verified').length };
}
