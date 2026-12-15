import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';
import { buildTransferPackage } from '../../src/features/yasuragi/lib/kcl02-transfer-core.ts';
import { archiveCloudTransfer, listLocalCloudTransfers, readArchivedCleanupProof } from '../../src/features/yasuragi/lib/kcl02-cleanup-local.ts';
import { makeCleanupProof, parseCleanupProof, parseCleanupRequest } from '../../src/features/yasuragi/lib/kcl02-cleanup-core.ts';
import { cloudPilotLimits, readCloudPilotInventory, cloudInventoryPage, assertCloudPilotCapacity } from '../../src/features/yasuragi/lib/kcl02-cloud-inventory.ts';
import { previewCloudCleanup, commitCloudCleanup } from '../../src/features/yasuragi/lib/kcl02-cleanup-cloud.ts';
import { CLOUD_PREFIX, savePracticeV2Draft } from '../../src/features/yasuragi/lib/practice-v2-draft-store.ts';
import { objects, calls, setDeleteBehavior } from './fixtures/kcl02-blob.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
const id = n => `179713000000${n}-12345678-1234-4234-8234-123456789abc.json`;
const script = { format: 'yasuragi.practice.v2', status: 'draft', version: '1.0', practiceId: 'cleanup_fixture', title: 'Archív próba', locale: 'hu-HU',
  catalogue: { summaryShort: 'Izolált próba.', intensity: 'gentle', primaryTimeOfDay: 'evening' },
  entry: { type: 'direct', nextNodeId: 'begin' }, endNodeId: 'END',
  nodes: [{ id: 'begin', type: 'hold', name: 'Érkezés', poseId: 'pose_downward_facing_dog', timing: { mode: 'fixed', durationSec: 60 },
    guidance: { t: { full: 'Lassú mozdulat.', mini: 'Lassú.' }, cues: [] }, nextNodeId: 'END' }] };
function fixture(n, localDifferent = false) {
  const draft = { draftId: id(n), createdAt: '2026-12-15T00:00:00.000Z', sha256: sha(JSON.stringify(script)), script };
  const source = Buffer.from(`${JSON.stringify(draft, null, 2)}\n`);
  const local = localDifferent ? Buffer.from(JSON.stringify(draft)) : source;
  const pack = buildTransferPackage([{ bytes: source, draft }], null, null);
  const receipt = { format: 'kcl.cloud-transfer-receipt.v1', status: 'adopted', receivedAt: '2026-12-15T00:00:00.000Z',
    packageSha256: pack.manifestSha256, exportId: pack.exportId, sourcePath: `${CLOUD_PREFIX}${id(n)}`,
    sourceDraftId: id(n), sourceRawSha256: sha(source), scriptSha256: draft.sha256,
    localDraftId: id(n), localReadbackSha256: sha(local) };
  return { draft, source, local, pack, receipt };
}
const ENV = ['KCL_LOCAL_MODE', 'KCL_WORKSPACE_DIR', 'KCL_YASURAGI_REPO_READ', 'KCL02_YASURAGI_CLOUD_DRAFTS',
  'YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN', 'KCL02_YASURAGI_ARCHIVE_DIR', 'KCL02_YASURAGI_MAX_BYTES', 'KCL02_YASURAGI_MAX_DRAFTS'];
function savedEnv() { return Object.fromEntries(ENV.map(key => [key, process.env[key]])); }
function restoreEnv(before) { for (const key of ENV) if (before[key] === undefined) delete process.env[key]; else process.env[key] = before[key]; }

test('local archive verifies receipt and draft, keeps original package when local raw bytes differ, and issues a path-free proof', async () => {
  const before = savedEnv(), base = await mkdtemp(join(tmpdir(), 'kcl02-cleanup-'));
  const repo = join(base, 'repo'), root = join(base, 'workspace'), archive = join(base, 'archive');
  try {
    await Promise.all([mkdir(repo), mkdir(root), mkdir(archive)]);
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root; process.env.KCL02_YASURAGI_ARCHIVE_DIR = archive;
    delete process.env.KCL_YASURAGI_REPO_READ;
    const workspace = fileWorkspace(root, repo), item = fixture(0, true);
    await workspace.create(`yasuragi/practice-v2-drafts/${id(0)}`, item.local);
    await workspace.create(`kcl02/yasuragi/transfers/v1/${id(0)}`, Buffer.from(JSON.stringify(item.receipt)));
    assert.equal((await listLocalCloudTransfers(null, repo)).rows[0].state, 'pending');
    await assert.rejects(() => archiveCloudTransfer(id(0), null, repo), /eredeti T02 csomagot/);
    const proof = await archiveCloudTransfer(id(0), JSON.stringify(item.pack), repo);
    assert.equal(proof.sourceRawSha256, sha(item.source));
    assert.equal(proof.localReadbackSha256, sha(item.local));
    assert.notEqual(proof.sourceRawSha256, proof.localReadbackSha256);
    assert.equal(proof.sourcePath, `${CLOUD_PREFIX}${id(0)}`);
    assert.equal(JSON.stringify(proof).includes(root), false);
    assert.equal(JSON.stringify(proof).includes(archive), false);
    assert.deepEqual(await readArchivedCleanupProof(id(0), repo), proof);
    assert.deepEqual(await archiveCloudTransfer(id(0), null, repo), proof);
    assert.equal((await listLocalCloudTransfers(null, repo)).rows[0].state, 'archived');
    const archiveFile = join(archive, 'kcl02/yasuragi/archives/v1', id(0));
    const archived = JSON.parse(await readFile(archiveFile, 'utf8'));
    assert.equal(Buffer.from(archived.sourceBase64, 'base64').toString('utf8'), item.source.toString('utf8'));
    assert.equal(Buffer.from(archived.transferPackageBase64, 'base64').toString('utf8'), JSON.stringify(item.pack));
    await writeFile(archiveFile, '{}');
    await assert.rejects(() => readArchivedCleanupProof(id(0), repo), /Sérült archívum/);
    assert.equal((await listLocalCloudTransfers(null, repo)).rows[0].state, 'blocked');
  } finally { restoreEnv(before); await rm(base, { recursive: true, force: true }); }
});

test('missing local draft and damaged receipt block archival; archive location must be external', async () => {
  const before = savedEnv(), base = await mkdtemp(join(tmpdir(), 'kcl02-cleanup-fail-'));
  const repo = join(base, 'repo'), root = join(base, 'workspace'), archive = join(base, 'archive');
  try {
    await Promise.all([mkdir(repo), mkdir(root), mkdir(archive)]);
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root; process.env.KCL02_YASURAGI_ARCHIVE_DIR = archive;
    delete process.env.KCL_YASURAGI_REPO_READ;
    const workspace = fileWorkspace(root, repo), item = fixture(1);
    await workspace.create(`kcl02/yasuragi/transfers/v1/${id(1)}`, Buffer.from(JSON.stringify(item.receipt)));
    await assert.rejects(() => archiveCloudTransfer(id(1), null, repo), /helyi natív tervezet hiányzik/);
    await workspace.create(`yasuragi/practice-v2-drafts/${id(1)}`, item.local);
    process.env.KCL02_YASURAGI_ARCHIVE_DIR = join(root, 'archives');
    await assert.rejects(() => archiveCloudTransfer(id(1), null, repo), /külön külső könyvtárat/);
    process.env.KCL02_YASURAGI_ARCHIVE_DIR = archive;
    const damaged = fixture(2);
    await workspace.create(`kcl02/yasuragi/transfers/v1/${id(2)}`, Buffer.from(JSON.stringify({ ...damaged.receipt, sourcePath: 'legacy/' + id(2) })));
    await workspace.create(`yasuragi/practice-v2-drafts/${id(2)}`, damaged.local);
    await assert.rejects(() => archiveCloudTransfer(id(2), null, repo), /Hibás átadási igazolás/);
  } finally { restoreEnv(before); await rm(base, { recursive: true, force: true }); }
});

test('online cleanup uses exact fresh bytes and ETag, blocks stale proof, and reports partial and uncertain results', async () => {
  const before = savedEnv();
  try {
    delete process.env.KCL_LOCAL_MODE; delete process.env.KCL_WORKSPACE_DIR;
    process.env.KCL_YASURAGI_REPO_READ = '1'; process.env.KCL02_YASURAGI_CLOUD_DRAFTS = '1';
    process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_private-store-01_fixture';
    objects.clear(); calls.length = 0; setDeleteBehavior();
    const a = fixture(3), b = fixture(4), c = fixture(5), d = fixture(6);
    const proof = item => makeCleanupProof({ draftId: item.draft.draftId, sourcePath: `${CLOUD_PREFIX}${item.draft.draftId}`,
      sourceRawSha256: sha(item.source), scriptSha256: item.draft.sha256, localDraftId: item.draft.draftId,
      localReadbackSha256: sha(item.local), receiptSha256: sha(JSON.stringify(item.receipt)), archiveSha256: 'a'.repeat(64),
      archivedAt: '2026-12-15T00:00:00.000Z' });
    const pa = proof(a), pb = proof(b), pc = proof(c), pd = proof(d);
    objects.set(`${CLOUD_PREFIX}${id(3)}`, a.source);
    objects.set(`${CLOUD_PREFIX}${id(4)}`, b.source);
    objects.set(`${CLOUD_PREFIX}${id(5)}`, c.source);
    objects.set(`yasuragi/practice-v2-drafts/${id(0)}`, a.source);
    const inventory = await readCloudPilotInventory();
    assert.equal(inventory.count, 3); assert.equal(inventory.bytes, a.source.length + b.source.length + c.source.length);
    assert.equal(cloudInventoryPage(inventory, null).items.length, 3);
    const preview = await previewCloudCleanup([pa, pb, pd]);
    assert.deepEqual(preview.rows.map(row => row.state), ['ready', 'ready', 'missing']);
    assert.equal(calls.some(call => call[0] === 'del'), false);
    const committed = await commitCloudCleanup([pa, pb, pd], preview.previewSha);
    assert.deepEqual(committed.results.map(row => row.status), ['deleted_verified', 'deleted_verified', 'already_missing']);
    assert.equal(objects.has(`${CLOUD_PREFIX}${id(3)}`), false);
    assert.ok(calls.filter(call => call[0] === 'del').every(call => !Array.isArray(call[1]) && call[1].startsWith(CLOUD_PREFIX) && call[2].ifMatch));
    await assert.rejects(() => commitCloudCleanup([pa], preview.previewSha), /megváltozott/);
    const changed = await previewCloudCleanup([pc]);
    objects.set(`${CLOUD_PREFIX}${id(5)}`, Buffer.concat([c.source, Buffer.from(' ')]));
    await assert.rejects(() => commitCloudCleanup([pc], changed.previewSha), /megváltozott/);
    objects.set(`${CLOUD_PREFIX}${id(5)}`, c.source);
    setDeleteBehavior({ mutate: true });
    const race = await previewCloudCleanup([pc]);
    assert.equal((await commitCloudCleanup([pc], race.previewSha)).results[0].status, 'changed_retained');
    setDeleteBehavior({ leave: true });
    objects.set(`${CLOUD_PREFIX}${id(5)}`, c.source);
    const uncertain = await previewCloudCleanup([pc]);
    assert.equal((await commitCloudCleanup([pc], uncertain.previewSha)).results[0].status, 'uncertain');
    assert.equal(objects.has(`${CLOUD_PREFIX}${id(5)}`), true);
    assert.throws(() => parseCleanupProof({ ...pa, sourcePath: `legacy/${id(3)}` }), /Hibás/);
    assert.throws(() => parseCleanupRequest(JSON.stringify({ proofs: [pa, pa] })), /Ismételt/);
  } finally { objects.clear(); calls.length = 0; setDeleteBehavior(); restoreEnv(before); }
});

test('pilot quota validates configuration and stops new measured writes while keeping reads available', async () => {
  const before = savedEnv();
  try {
    delete process.env.KCL_LOCAL_MODE; delete process.env.KCL_WORKSPACE_DIR;
    process.env.KCL_YASURAGI_REPO_READ = '1'; process.env.KCL02_YASURAGI_CLOUD_DRAFTS = '1';
    process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_private-store-01_fixture';
    objects.clear(); objects.set(`${CLOUD_PREFIX}${id(7)}`, fixture(7).source);
    calls.length = 0;
    process.env.KCL02_YASURAGI_MAX_DRAFTS = '1';
    await assert.rejects(() => assertCloudPilotCapacity(100), /CLOUD_PILOT_QUOTA_REACHED/);
    await assert.rejects(() => savePracticeV2Draft(script), /CLOUD_PILOT_QUOTA_REACHED/);
    assert.equal(calls.some(call => call[0] === 'put'), false);
    assert.equal((await readCloudPilotInventory()).count, 1);
    objects.set(`${CLOUD_PREFIX}${id(8)}`, Buffer.alloc(700_001));
    await assert.rejects(() => readCloudPilotInventory(), /bizonytalan objektumot/);
    objects.delete(`${CLOUD_PREFIX}${id(8)}`);
    process.env.KCL02_YASURAGI_MAX_DRAFTS = '64';
    process.env.KCL02_YASURAGI_MAX_BYTES = String(fixture(7).source.length + 99);
    await assert.rejects(() => assertCloudPilotCapacity(100), /CLOUD_PILOT_QUOTA_REACHED/);
    process.env.KCL02_YASURAGI_MAX_BYTES = 'garbage';
    assert.throws(() => cloudPilotLimits(), /Érvénytelen/);
    process.env.KCL02_YASURAGI_CLOUD_DRAFTS = '0';
    await assert.rejects(() => readCloudPilotInventory(), /ki van kapcsolva/);
  } finally { objects.clear(); restoreEnv(before); }
});
