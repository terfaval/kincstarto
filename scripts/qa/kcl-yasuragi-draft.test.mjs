import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readPracticeV2Draft, savePracticeV2Draft, listPracticeV2Drafts } from '../../src/features/yasuragi/lib/practice-v2-draft-store.ts';

const text = { full: 'Lassú, biztonságos mozdulat.', mini: 'Lassú mozdulat.' };
const fixture = {
  format: 'yasuragi.practice.v2', status: 'draft', version: '2.0-proposal', practiceId: 'kcl01_fixture', title: 'Teszt gyakorlás', locale: 'hu-HU',
  catalogue: { summaryShort: 'Elkülönített technikai próba.', intensity: 'gentle', primaryTimeOfDay: 'evening' },
  entry: { type: 'direct', nextNodeId: 'begin' }, endNodeId: 'END',
  nodes: [{ id: 'begin', type: 'hold', name: 'Megérkezés', poseId: 'p_begin', timing: { mode: 'fixed', durationSec: 60 }, guidance: { t: text, cues: [] }, nextNodeId: 'END' }],
};

test('Yasuragi v2 immutable draft uses external workspace in explicit local mode', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-yasuragi-'));
  const previous = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR, token: process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN };
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root; delete process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN;
    const saved = await savePracticeV2Draft(fixture);
    assert.deepEqual((await readPracticeV2Draft(saved.draftId)).script, fixture);
    const page = await listPracticeV2Drafts();
    assert.equal(page.items.length, 1);
    assert.equal(page.items[0].draftId, saved.draftId);
  } finally {
    if (previous.mode === undefined) delete process.env.KCL_LOCAL_MODE; else process.env.KCL_LOCAL_MODE = previous.mode;
    if (previous.root === undefined) delete process.env.KCL_WORKSPACE_DIR; else process.env.KCL_WORKSPACE_DIR = previous.root;
    if (previous.token === undefined) delete process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN; else process.env.YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN = previous.token;
    await rm(root, { recursive: true, force: true });
  }
});
