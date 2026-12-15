import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { buildTransferPackage, parseTransferPackage, MAX_TRANSFER_BYTES } from '../../src/features/yasuragi/lib/kcl02-transfer-core.ts';
import { inspectLocalCloudTransfer, commitLocalCloudTransfer } from '../../src/features/yasuragi/lib/kcl02-transfer-local.ts';
import { fileWorkspace } from '../../src/lib/kclWorkspace.ts';
import { initializeKclPoseCatalogue, saveKclPoseCatalogue } from '../../src/lib/kclYasuragiCatalogue.ts';
import { readPracticeV2Draft } from '../../src/features/yasuragi/lib/practice-v2-draft-store.ts';
import { CLOUD_PREFIX, listCloudPracticeV2DraftIds, readCloudPracticeV2DraftBytes } from '../../src/features/yasuragi/lib/practice-v2-draft-store.ts';
import { objects } from './fixtures/kcl02-blob.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
const id = '1797130000000-12345678-1234-4234-8234-123456789abc.json';
const poseId = 'pose_downward_facing_dog';
const script = { format: 'yasuragi.practice.v2', status: 'draft', version: '1.0', practiceId: 'transfer_fixture', title: 'Átvételi próba – őű', locale: 'hu-HU',
  catalogue: { summaryShort: 'Izolált gyakorlás.', intensity: 'gentle', primaryTimeOfDay: 'evening' },
  entry: { type: 'direct', nextNodeId: 'begin' }, endNodeId: 'END',
  nodes: [{ id: 'begin', type: 'hold', name: 'Megérkezés', poseId, timing: { mode: 'fixed', durationSec: 60 },
    guidance: { t: { full: 'Lassú, biztonságos mozdulat.', mini: 'Lassú mozdulat.' }, cues: [] }, nextNodeId: 'END' }] };
const saved = { draftId: id, createdAt: '2026-12-15T00:00:00.000Z', sha256: sha(JSON.stringify(script)), script };
const bytes = Buffer.from(`${JSON.stringify(saved, null, 2)}\n`, 'utf8');
const packageText = () => JSON.stringify(buildTransferPackage([{ bytes, draft: saved }], null, null));
const variant = (draftId, practiceId, title = script.title) => {
  const changed = { ...script, practiceId, title };
  const draft = { draftId, createdAt: saved.createdAt, sha256: sha(JSON.stringify(changed)), script: changed };
  return { draft, bytes: Buffer.from(`${JSON.stringify(draft, null, 2)}\n`, 'utf8') };
};
const rehash = value => ({ ...value, manifestSha256: sha(JSON.stringify(Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'manifestSha256')))) });

test('manifest preserves original source bytes and rejects tampering, duplicate identity and size', () => {
  assert.throws(() => parseTransferPackage('{'), SyntaxError);
  const parsed = parseTransferPackage(packageText());
  assert.deepEqual(parsed.items[0].bytes, bytes);
  assert.notEqual(parsed.items[0].item.sourceSha256, parsed.items[0].item.scriptSha256);
  const tampered = JSON.parse(packageText()); tampered.items[0].sourceSha256 = 'f'.repeat(64);
  assert.throws(() => parseTransferPackage(JSON.stringify(tampered)), /manifest/);
  assert.throws(() => parseTransferPackage(JSON.stringify(rehash(tampered))), /bájtjai/);
  const duplicate = JSON.parse(packageText()); duplicate.items.push(duplicate.items[0]);
  assert.throws(() => parseTransferPackage(JSON.stringify(rehash(duplicate))), /ismételt/);
  const wrongPath = JSON.parse(packageText()); wrongPath.items[0].blobPathname = 'yasuragi/practice-v2-drafts/' + id;
  assert.throws(() => parseTransferPackage(JSON.stringify(rehash(wrongPath))), /tétel/);
  assert.throws(() => parseTransferPackage(' '.repeat(MAX_TRANSFER_BYTES + 1)), /Túlméretezett/);
});

test('cloud export pages only the versioned prefix and preserves exact stored UTF-8 bytes', async () => {
  const previous = { repo: process.env.KCL_YASURAGI_REPO_READ, pilot: process.env.KCL02_YASURAGI_CLOUD_DRAFTS,
    token: process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN };
  try {
    delete process.env.KCL_LOCAL_MODE;
    process.env.KCL_YASURAGI_REPO_READ = '1'; process.env.KCL02_YASURAGI_CLOUD_DRAFTS = '1';
    process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_private-store-01_fixture';
    objects.clear();
    objects.set(`yasuragi/practice-v2-drafts/${id}`, bytes);
    const fixtures = [0, 1, 2, 3].map(n => variant(`179713000000${n}-12345678-1234-4234-8234-123456789abc.json`, `export_${n}`));
    for (const source of fixtures) objects.set(`${CLOUD_PREFIX}${source.draft.draftId}`, source.bytes);
    const first = await listCloudPracticeV2DraftIds(null, 3);
    assert.equal(first.ids.length, 3); assert.ok(first.nextCursor);
    const second = await listCloudPracticeV2DraftIds(first.nextCursor, 3);
    assert.equal(second.ids.length, 1); assert.equal(second.nextCursor, null);
    objects.set(`${CLOUD_PREFIX}1797130000005-12345678-1234-4234-8234-123456789abc.json`, bytes);
    await assert.rejects(() => listCloudPracticeV2DraftIds(first.nextCursor, 3), /CLOUD_LIST_CHANGED/);
    const source = await readCloudPracticeV2DraftBytes(first.ids[0]);
    assert.deepEqual(source.bytes, objects.get(`${CLOUD_PREFIX}${first.ids[0]}`));
    const pack = buildTransferPackage([source], null, first.nextCursor);
    assert.deepEqual(parseTransferPackage(JSON.stringify(pack)).items[0].bytes, source.bytes);
  } finally {
    objects.clear();
    for (const [key, value] of [['KCL_YASURAGI_REPO_READ', previous.repo], ['KCL02_YASURAGI_CLOUD_DRAFTS', previous.pilot],
      ['YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN', previous.token]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('local preview, commit, receipt, repeat import and content conflict stay isolated', async () => {
  const base = await mkdtemp(join(tmpdir(), 'kcl02-transfer-'));
  const repo = join(base, 'repo'), root = join(base, 'workspace');
  const previous = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR,
    repo: process.env.KCL_YASURAGI_REPO_READ };
  try {
    await mkdir(join(repo, 'data/content/yasuragi'), { recursive: true });
    await mkdir(join(repo, 'public/yogi-images'), { recursive: true });
    await mkdir(root, { recursive: true });
    await writeFile(join(repo, 'data/content/yasuragi/catalog.json'), JSON.stringify({ format: 'kcl.yasuragi.catalog.v1', practices: [] }));
    const png = await sharp({ create: { width: 4, height: 4, channels: 4, background: '#ffffff' } }).png().toBuffer();
    await writeFile(join(repo, 'public/yogi-images/fixture.png'), png);
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root; delete process.env.KCL_YASURAGI_REPO_READ;
    const poses = JSON.parse(await readFile('data/content/yasuragi/poses.json', 'utf8')).poses;
    const pose = structuredClone(poses.find(row => row.id === poseId));
    assert.ok(pose);
    pose.mannequin_angled = { ...pose.mannequin_angled, asset_ref: '/yogi-images/fixture.png' };
    await initializeKclPoseCatalogue([pose], 'verified-live');
    const raw = packageText();
    const preview = await inspectLocalCloudTransfer(raw, repo);
    assert.equal(preview.rows[0].state, 'new');
    const workspace = fileWorkspace(root);
    assert.equal(await workspace.read(`yasuragi/practice-v2-drafts/${id}`), null);
    assert.equal(await workspace.read(`kcl02/yasuragi/transfers/v1/${id}`), null);
    const committed = await commitLocalCloudTransfer(raw, preview.previewSha, repo);
    assert.equal(committed.results[0].outcome, 'adopted');
    assert.deepEqual((await readPracticeV2Draft(id)).script, script);
    assert.deepEqual((await workspace.read(`yasuragi/practice-v2-drafts/${id}`)).bytes, bytes);
    const receipt = JSON.parse((await workspace.read(`kcl02/yasuragi/transfers/v1/${id}`)).bytes.toString('utf8'));
    assert.equal(receipt.sourceRawSha256, sha(bytes));
    assert.equal(receipt.localReadbackSha256, sha(bytes));
    assert.equal((await inspectLocalCloudTransfer(raw, repo)).rows[0].state, 'already_adopted');
    await assert.rejects(() => commitLocalCloudTransfer(raw, preview.previewSha, repo), /megváltozott/);

    const interrupted = variant('1797130000001-12345678-1234-4234-8234-123456789abc.json', 'interrupted_fixture');
    await workspace.create(`yasuragi/practice-v2-drafts/${interrupted.draft.draftId}`, interrupted.bytes);
    const interruptedRaw = JSON.stringify(buildTransferPackage([interrupted], null, null));
    const resumed = await inspectLocalCloudTransfer(interruptedRaw, repo);
    assert.equal(resumed.rows[0].state, 'identical_local');
    assert.equal((await commitLocalCloudTransfer(interruptedRaw, resumed.previewSha, repo)).results[0].outcome, 'adopted');
    assert.ok(await workspace.read(`kcl02/yasuragi/transfers/v1/${interrupted.draft.draftId}`));

    const conflict = variant('1797130000002-12345678-1234-4234-8234-123456789abc.json', script.practiceId, 'Eltérő változat');
    const fresh = variant('1797130000003-12345678-1234-4234-8234-123456789abc.json', 'fresh_fixture');
    const mixedRaw = JSON.stringify(buildTransferPackage([conflict, fresh], null, null));
    const mixed = await inspectLocalCloudTransfer(mixedRaw, repo);
    assert.deepEqual(mixed.rows.map(row => row.state), ['conflict', 'new']);
    const mixedResult = await commitLocalCloudTransfer(mixedRaw, mixed.previewSha, repo);
    assert.deepEqual(mixedResult.results.map(row => row.outcome), ['skipped', 'adopted']);
    assert.equal(await workspace.read(`yasuragi/practice-v2-drafts/${conflict.draft.draftId}`), null);

    const sameA = variant('1797130000006-12345678-1234-4234-8234-123456789abc.json', 'same_package', 'Első');
    const sameB = variant('1797130000007-12345678-1234-4234-8234-123456789abc.json', 'same_package', 'Második');
    const sameRaw = JSON.stringify(buildTransferPackage([sameA, sameB], null, null));
    assert.deepEqual((await inspectLocalCloudTransfer(sameRaw, repo)).rows.map(row => row.state), ['conflict', 'conflict']);

    const publicRow = { practiceId: 'published_fixture', title: 'Kiadott', summaryShort: 'Kiadott gyakorlat.', version: '1.0',
      durationSec: 60, publishedAt: '2026-12-15T00:00:00.000Z', releaseId: 'a'.repeat(64), coverUrl: null };
    await writeFile(join(repo, 'data/content/yasuragi/catalog.json'), JSON.stringify({ format: 'kcl.yasuragi.catalog.v1', practices: [publicRow] }));
    const published = variant('1797130000008-12345678-1234-4234-8234-123456789abc.json', 'published_fixture');
    assert.equal((await inspectLocalCloudTransfer(JSON.stringify(buildTransferPackage([published], null, null)), repo)).rows[0].state, 'conflict');

    const stale = variant('1797130000004-12345678-1234-4234-8234-123456789abc.json', 'stale_fixture');
    const staleRaw = JSON.stringify(buildTransferPackage([stale], null, null));
    const beforeChange = await inspectLocalCloudTransfer(staleRaw, repo);
    assert.equal(beforeChange.rows[0].state, 'new');
    const changedPose = { ...pose, mannequin_angled: { ...pose.mannequin_angled, status: 'missing', asset_ref: null } };
    await saveKclPoseCatalogue((await workspace.read('yasuragi/poses.json')).sha, [changedPose]);
    assert.equal((await inspectLocalCloudTransfer(staleRaw, repo)).rows[0].state, 'dependency_blocked');
    await assert.rejects(() => commitLocalCloudTransfer(staleRaw, beforeChange.previewSha, repo), /megváltozott/);
  } finally {
    for (const [key, value] of [['KCL_LOCAL_MODE', previous.mode], ['KCL_WORKSPACE_DIR', previous.root], ['KCL_YASURAGI_REPO_READ', previous.repo]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    await rm(base, { recursive: true, force: true });
  }
});
