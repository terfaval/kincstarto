import test from 'node:test';
import assert from 'node:assert/strict';
import { readPracticeV2Draft, savePracticeV2Draft, listPracticeV2Drafts } from '../../src/features/yasuragi/lib/practice-v2-draft-store.ts';
import { objects, calls, setFailPut } from './fixtures/kcl02-blob.mjs';
import { createV2DraftSourceDownload } from '../../src/features/yasuragi/lib/practice-v2-source-download.ts';

const practice = { format: 'yasuragi.practice.v2', status: 'draft', version: '1.0', practiceId: 'cloud_fixture', title: 'Felhő – őű', locale: 'hu-HU',
  catalogue: { summaryShort: 'Izolált próba.', intensity: 'gentle', primaryTimeOfDay: 'evening' },
  entry: { type: 'direct', nextNodeId: 'begin' }, endNodeId: 'END',
  nodes: [{ id: 'begin', type: 'hold', name: 'Megérkezés', poseId: 'p_begin', timing: { mode: 'fixed', durationSec: 60 },
    guidance: { t: { full: 'Lassú, biztonságos mozdulat.', mini: 'Lassú mozdulat.' }, cues: [] }, nextNodeId: 'END' }] };

test('enabled pilot saves, lists, reads and downloads only private versioned cloud objects', async () => {
  Object.assign(process.env, { KCL_YASURAGI_REPO_READ: '1', KCL02_YASURAGI_CLOUD_DRAFTS: '1',
    YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_private-store-01_fixture' });
  const saved = await savePracticeV2Draft(practice);
  const prefix = 'kcl02/yasuragi/practice-v2-drafts/v1/';
  assert.deepEqual([...objects.keys()], [`${prefix}${saved.draftId}`]);
  assert.equal((await listPracticeV2Drafts()).items[0].draftId, saved.draftId);
  assert.deepEqual((await readPracticeV2Draft(saved.draftId)).script, practice);
  assert.equal(JSON.parse(createV2DraftSourceDownload(saved).body).title, practice.title);
  assert.ok(calls.every(call => call[1].startsWith(prefix)));
  assert.ok(calls.filter(call => call[0] === 'put').every(call => call[2].access === 'private' && call[2].allowOverwrite === false));
  delete process.env.KCL02_YASURAGI_CLOUD_DRAFTS;
  await assert.rejects(() => listPracticeV2Drafts(), /kapcsolva/);
  await assert.rejects(() => savePracticeV2Draft(practice), /kapcsolva/);
  assert.equal(objects.size, 1);
});

test('uncertain put never reports success or writes legacy prefix', async () => {
  process.env.KCL02_YASURAGI_CLOUD_DRAFTS = '1';
  setFailPut(true);
  try { await assert.rejects(() => savePracticeV2Draft(practice), /bizonytalan/); }
  finally { setFailPut(false); }
  assert.ok([...objects.keys()].every(path => path.startsWith('kcl02/')));
});

test('public-store token collision rejects the cloud write before put', async () => {
  process.env.YASURAGI_PUBLICATION_BLOB_TOKEN = 'vercel_blob_rw_private-store-01_other';
  const before = calls.length;
  try { await assert.rejects(() => savePracticeV2Draft(practice), /nem lehet azonos/); }
  finally { delete process.env.YASURAGI_PUBLICATION_BLOB_TOKEN; }
  assert.equal(calls.length, before);
});
