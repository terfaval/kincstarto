import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, unlink, open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AsyncResource } from 'node:async_hooks';
import { spawnSync } from 'node:child_process';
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

test('Yasuragi snapshot lock spans separate workspace adapters and nested writes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-yasuragi-lock-'));
  try {
    const first = fileWorkspace(root), second = fileWorkspace(root);
    const outside = new AsyncResource('independent-request');
    await first.withYasuragiLock(async () => {
      await first.create('yasuragi/poses.json', Buffer.from('old'));
      const current = await first.read('yasuragi/poses.json');
      await assert.rejects(() => outside.runInAsyncScope(() => second.cas('yasuragi/poses.json', current.sha, Buffer.from('wrong'))), /conflict|recovery/i);
      await assert.rejects(() => open(join(root, 'yasuragi', 'snapshot-guard.json.lock'), 'wx'), { code: 'EEXIST' });
    });
    const current = await second.read('yasuragi/poses.json');
    await second.cas('yasuragi/poses.json', current.sha, Buffer.from('new'));
    assert.equal((await first.read('yasuragi/poses.json')).bytes.toString(), 'new');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a detached task cannot reuse a completed Yasuragi snapshot lock', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-yasuragi-detached-'));
  try {
    const store = fileWorkspace(root);
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    let detached;
    await store.withYasuragiLock(async () => {
      detached = gate.then(() => store.create('yasuragi/late.json', Buffer.from('late')));
    });
    const lock = join(root, 'yasuragi', 'snapshot-guard.json.lock');
    await writeFile(lock, 'other-process', { flag: 'wx' });
    try { release(); await assert.rejects(detached, /conflict|recovery/i); }
    finally { await unlink(lock); }
    assert.equal(await store.read('yasuragi/late.json'), null);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a second Node process cannot write while the Yasuragi snapshot is held', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kcl01-yasuragi-process-'));
  try {
    const store = fileWorkspace(root);
    await store.withYasuragiLock(async () => {
      const code = "import { fileWorkspace } from './src/lib/kclWorkspace.ts'; await fileWorkspace(process.argv[1]).create('yasuragi/from-child.json', Buffer.from('child'))";
      const child = spawnSync(process.execPath, ['--experimental-strip-types', '--experimental-loader', './scripts/qa/shiori-cover-test-loader.mjs', '--input-type=module', '-e', code, root],
        { cwd: process.cwd(), encoding: 'utf8', timeout: 15_000 });
      assert.notEqual(child.status, 0);
      assert.match(child.stderr, /conflict|recovery/i);
    });
    assert.equal(await store.read('yasuragi/from-child.json'), null);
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
