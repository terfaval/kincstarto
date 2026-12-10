import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { kclLocalRoot, fileWorkspace } from '../../src/lib/kclWorkspace.ts';
import { workspaceCoverStore } from '../../src/features/shiori/covers/store.ts';

test('local workspace requires an explicit external durable root and closes in production', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-'));
  try {
    assert.equal(kclLocalRoot({ NODE_ENV: 'development', KCL_LOCAL_MODE: '1', KCL_WORKSPACE_DIR: root }, process.cwd()), root);
    assert.throws(() => kclLocalRoot({ NODE_ENV: 'production', KCL_LOCAL_MODE: '1', KCL_WORKSPACE_DIR: root }, process.cwd()), /production/i);
    assert.throws(() => kclLocalRoot({ NODE_ENV: 'development', KCL_LOCAL_MODE: '1', KCL_WORKSPACE_DIR: process.cwd() }, process.cwd()), /repo/i);
    assert.throws(() => kclLocalRoot({ NODE_ENV: 'development', KCL_LOCAL_MODE: '1' }, process.cwd()), /KCL_WORKSPACE_DIR/);
    assert.throws(() => kclLocalRoot({ NODE_ENV: 'development', KCL_LOCAL_MODE: '1', KCL_SHIORI_REPO_READ: '1', KCL_WORKSPACE_DIR: root }, process.cwd()), /cannot be combined/);
    assert.throws(() => kclLocalRoot({ NODE_ENV: 'development', KCL_LOCAL_MODE: '1', KCL_KAORI_REPO_READ: '1', KCL_WORKSPACE_DIR: root }, process.cwd()), /cannot be combined/);
    assert.throws(() => kclLocalRoot({ NODE_ENV: 'development', KCL_LOCAL_MODE: '1', KCL_YASURAGI_REPO_READ: '1', KCL_WORKSPACE_DIR: root }, process.cwd()), /cannot be combined/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('workspace survives restart and rejects stale concurrent edits and traversal', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-'));
  try {
    const first = fileWorkspace(root);
    const made = await first.create('shiori/library.json', Buffer.from('one'));
    const restarted = fileWorkspace(root);
    assert.equal((await restarted.read('shiori/library.json')).bytes.toString(), 'one');
    const outcomes = await Promise.allSettled([
      first.cas('shiori/library.json', made.sha, Buffer.from('two')),
      restarted.cas('shiori/library.json', made.sha, Buffer.from('three')),
    ]);
    assert.equal(outcomes.filter(item => item.status === 'fulfilled').length, 1);
    assert.equal(outcomes.filter(item => item.status === 'rejected').length, 1);
    const current = await first.read('shiori/library.json');
    assert.ok(['two', 'three'].includes(current.bytes.toString()));
    assert.equal((await first.readBackup('shiori/library.json', made.sha)).toString(), 'one');
    await restarted.cas('shiori/library.json', current.sha, await first.readBackup('shiori/library.json', made.sha));
    assert.equal((await first.read('shiori/library.json')).bytes.toString(), 'one');
    const lock = join(root, 'shiori', 'library.json.lock');
    await writeFile(lock, 'interrupted');
    await assert.rejects(() => first.cas('shiori/library.json', made.sha, Buffer.from('unsafe')), /recovery required/);
    assert.equal((await first.read('shiori/library.json')).bytes.toString(), 'one');
    await unlink(lock);
    await assert.rejects(() => first.read('../secret'), /path/i);
    await assert.rejects(() => first.create('shiori/../../secret', Buffer.from('x')), /path/i);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('KCL cover adapter uses the same durable CAS boundary and rejects unsafe keys', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-covers-'));
  try {
    const covers = workspaceCoverStore(root);
    const key = 'spirit/cover-studio/v1/registry.json';
    const first = await covers.create(key, Buffer.from('{}'));
    assert.equal((await covers.read(key)).bytes.toString(), '{}');
    await covers.cas(key, first.etag, Buffer.from('{"version":1}'));
    await assert.rejects(() => covers.cas(key, first.etag, Buffer.from('stale')), /conflict/i);
    await assert.rejects(() => covers.read('spirit/cover-studio/v1/../secret'), /path/i);
  } finally { await rm(root, { recursive: true, force: true }); }
});
