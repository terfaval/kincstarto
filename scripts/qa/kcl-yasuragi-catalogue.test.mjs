import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeKclPoseCatalogue, readKclPoseCatalogue, saveKclPoseCatalogue } from '../../src/lib/kclYasuragiCatalogue.ts';
import { getYogiKnowledgeStore } from '../../src/lib/yogiKnowledgeStore.ts';

test('one external canonical pose catalogue preserves IDs, legacy validated and CAS across restart', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-poses-'));
  const old = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR };
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    const source = JSON.parse(await readFile(join(process.cwd(), 'data/yogi/poses.json'), 'utf8'));
    const pose = structuredClone(source[0]);
    assert.ok(pose?.id);
    pose.validated = false;
    const initial = await initializeKclPoseCatalogue([pose], 'fixture');
    assert.equal(initial.poses[0].validated, false);
    assert.equal((await readKclPoseCatalogue()).sha, initial.sha);
    await assert.rejects(() => initializeKclPoseCatalogue([pose], 'fixture'), /already exists/);
    const next = structuredClone(pose); next.summary += ' Teszt.';
    const saved = await saveKclPoseCatalogue(initial.sha, [next]);
    assert.equal(saved.poses[0].id, pose.id);
    assert.equal(saved.poses[0].validated, false);
    await assert.rejects(() => saveKclPoseCatalogue(initial.sha, [pose]), /revision conflict/);
    await assert.rejects(() => saveKclPoseCatalogue(saved.sha, [{ ...next, id: 'replacement_id' }]), /Stable pose ID/);
  } finally {
    if (old.mode === undefined) delete process.env.KCL_LOCAL_MODE; else process.env.KCL_LOCAL_MODE = old.mode;
    if (old.root === undefined) delete process.env.KCL_WORKSPACE_DIR; else process.env.KCL_WORKSPACE_DIR = old.root;
    await rm(root, { recursive: true, force: true });
  }
});

test('native Ászanatár uses the shared KCL catalogue in local mode', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-native-poses-'));
  const old = { mode: process.env.KCL_LOCAL_MODE, root: process.env.KCL_WORKSPACE_DIR };
  try {
    process.env.KCL_LOCAL_MODE = '1'; process.env.KCL_WORKSPACE_DIR = root;
    const store = getYogiKnowledgeStore();
    await assert.rejects(() => store.readPoseSnapshot(), /catalogue.*missing/i);
    const source = JSON.parse(await readFile(join(process.cwd(), 'data/yogi/poses.json'), 'utf8'));
    const pose = structuredClone(source[0]);
    pose.validated = false;
    const initial = await initializeKclPoseCatalogue([pose], 'fixture');
    const snapshot = await store.readPoseSnapshot();
    assert.equal(snapshot.revision, initial.sha);
    assert.equal(snapshot.poses[0].validated, false);
    const changed = { ...snapshot.poses[0], summary: `${snapshot.poses[0].summary} Local.` };
    const revision = await store.savePoses([changed], snapshot.revision);
    assert.equal((await readKclPoseCatalogue()).sha, revision);
    await assert.rejects(() => store.savePoses([pose], snapshot.revision), /revision conflict/);
  } finally {
    if (old.mode === undefined) delete process.env.KCL_LOCAL_MODE; else process.env.KCL_LOCAL_MODE = old.mode;
    if (old.root === undefined) delete process.env.KCL_WORKSPACE_DIR; else process.env.KCL_WORKSPACE_DIR = old.root;
    await rm(root, { recursive: true, force: true });
  }
});
