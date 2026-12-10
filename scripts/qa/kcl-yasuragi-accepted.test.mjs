import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { savePracticeV2Draft } from '../../src/features/yasuragi/lib/practice-v2-draft-store.ts';
import { readAcceptedV2, selectAcceptedV2 } from '../../src/lib/kclYasuragiAccepted.ts';

const text = { full: 'Lassú mozdulat.', mini: 'Lassú.' };
const fixture = { format: 'yasuragi.practice.v2', status: 'draft', version: '2.0-fixture', practiceId: 'kcl01_fixture', title: 'Próba', locale: 'hu-HU',
  catalogue: { summaryShort: 'Elkülönített próba.', intensity: 'gentle', primaryTimeOfDay: 'evening' },
  entry: { type: 'direct', nextNodeId: 'begin' }, endNodeId: 'END',
  nodes: [{ id: 'begin', type: 'hold', name: 'Megérkezés', poseId: 'p_begin', timing: { mode: 'fixed', durationSec: 60 }, guidance: { t: text, cues: [] }, nextNodeId: 'END' }] };

test('accepted v2 selection survives restart and rejects stale or wrong draft', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-accepted-'));
  const old = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR };
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    const saved = await savePracticeV2Draft(fixture);
    const first = await selectAcceptedV2(null, saved.draftId, saved.sha256);
    assert.equal(first.entries.kcl01_fixture.draftId, saved.draftId);
    assert.equal(first.readyForRelease, false);
    assert.deepEqual((await readAcceptedV2()).entries, first.entries);
    await assert.rejects(() => selectAcceptedV2(null, saved.draftId, saved.sha256), /revision conflict/);
    await assert.rejects(() => selectAcceptedV2(first.sha, saved.draftId, '0'.repeat(64)), /source revision/);
    const next = await savePracticeV2Draft({ ...fixture, version: '2.1-fixture' });
    const second = await selectAcceptedV2(first.sha, next.draftId, next.sha256);
    assert.equal(second.entries.kcl01_fixture.draftId, next.draftId);
    assert.equal((await readAcceptedV2()).sha, second.sha);
  } finally {
    if (old.mode === undefined) delete process.env.KCL_LOCAL_MODE; else process.env.KCL_LOCAL_MODE = old.mode;
    if (old.root === undefined) delete process.env.KCL_WORKSPACE_DIR; else process.env.KCL_WORKSPACE_DIR = old.root;
    await rm(root, { recursive: true, force: true });
  }
});
