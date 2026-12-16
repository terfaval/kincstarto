import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { mkdtemp, realpath, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaultFreeSession, blankFreeSession } from '../../src/features/tamayura/lib/free-session-editor.ts';
import { initialFreePresetLibrary } from '../../src/features/tamayura/lib/free-preset-library.ts';

register('./shiori-cover-test-loader.mjs', import.meta.url);
const { loadSharedFreeDefault, saveSharedFreeDefault, FREE_LIBRARY_MAX_BYTES } =
  await import('../../src/features/tamayura/lib/shared-free-default.ts');
const { fileWorkspace } = await import('../../src/lib/kclWorkspace.ts');

const key = 'tamayura/free-default.json';
const flags = ['NODE_ENV', 'KCL_LOCAL_MODE', 'KCL_WORKSPACE_DIR', 'KCL_SHIORI_REPO_READ', 'KCL_KAORI_REPO_READ', 'KCL_YASURAGI_REPO_READ', 'KCL_YASURAGI_GRADUAL_READ'];
const edit = (config, expectedRevision, id = null) => saveSharedFreeDefault({ change: { action: 'save', id, config }, expectedRevision });
const choose = (action, id, expectedRevision) => saveSharedFreeDefault({ change: { action, id }, expectedRevision });

test('admin collection preserves P02 default, supports multiple saves, explicit selection, CAS and isolated production', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'tam-free-library-')));
  const before = Object.fromEntries(flags.map(k => [k, process.env[k]]));
  const file = join(root, 'tamayura', 'free-default.json');
  try {
    for (const flag of flags) delete process.env[flag];
    process.env.NODE_ENV = 'development';
    process.env.KCL_WORKSPACE_DIR = root;
    const seed = defaultFreeSession();
    assert.deepEqual(await loadSharedFreeDefault(), { config: seed, library: initialFreePresetLibrary(), source: 'published', editable: false, revision: null });
    assert.equal((await edit(seed, null)).status, 503);
    process.env.KCL_LOCAL_MODE = '1';
    assert.deepEqual(await loadSharedFreeDefault(), { config: seed, library: initialFreePresetLibrary(), source: 'published', editable: true, revision: null });
    await assert.rejects(readFile(file), { code: 'ENOENT' });

    const prior = structuredClone(seed);
    prior.title = 'Korábbi közös alap';
    prior.stages[0].durationSec = 93;
    prior.stages[0].cueId = 'bells';
    prior.stages[0].repeats = 8;
    prior.openingCue = false;
    prior.clock = 'exact';
    const oldBytes = Buffer.from(JSON.stringify(prior));
    const previous = await fileWorkspace(root).create(key, oldBytes);
    const loaded = await loadSharedFreeDefault();
    assert.deepEqual(loaded.config, prior);
    assert.equal(loaded.library.presets.length, 1);
    assert.deepEqual(await readFile(file), oldBytes);

    const config = { ...seed, title: 'Második gyakorlat' };
    for (const invalid of [
      { change: { action: 'save', id: null, config }, expectedRevision: 'stale' },
      { change: { action: 'save', id: null, config }, expectedRevision: previous.sha, path: '../wrong' },
      { change: { action: 'save', id: null, config: blankFreeSession() }, expectedRevision: previous.sha },
      { change: { action: 'save', id: null, config: { ...config, title: '<b>HTML</b>' } }, expectedRevision: previous.sha },
      { change: { action: 'save', id: null, config: { ...config, backgroundAssetId: 'unknown' } }, expectedRevision: previous.sha },
      { change: { action: 'save', id: null, config: { ...config, stages: [{ ...config.stages[0], cueId: 'opening-signature' }] } }, expectedRevision: previous.sha },
      { change: { action: 'default', id: 'missing' }, expectedRevision: previous.sha },
    ]) assert.equal((await saveSharedFreeDefault(invalid)).status, 400);
    assert.deepEqual(await readFile(file), oldBytes);

    const added = await edit(config, previous.sha);
    assert.equal(added.ok, true, JSON.stringify(added));
    assert.deepEqual(added.config, prior);
    assert.equal(added.library.presets.length, 2);
    assert.deepEqual(await fileWorkspace(root).readBackup(key, previous.sha), oldBytes);
    const otherId = added.library.presets.find(p => p.id !== added.library.defaultId).id;
    const first = await readFile(file);
    const read = await loadSharedFreeDefault();
    assert.deepEqual(read.library, added.library);
    assert.deepEqual(read.config, prior);
    read.library.presets[0].config.title = 'mutated';
    assert.deepEqual((await loadSharedFreeDefault()).config, prior);
    assert.equal((await edit(seed, previous.sha)).status, 409);
    assert.deepEqual(await readFile(file), first);

    const selected = await choose('default', otherId, added.revision);
    assert.equal(selected.ok, true);
    assert.deepEqual(selected.config, config);
    assert.equal(selected.library.presets.length, 2);
    assert.equal((await choose('remove', otherId, selected.revision)).status, 400);
    const changed = await edit({ ...prior, title: 'Régi szerkesztett' }, selected.revision, added.library.defaultId);
    assert.equal(changed.ok, true);
    assert.deepEqual(changed.config, config);

    const outcomes = await Promise.all([
      edit({ ...config, title: 'A' }, changed.revision),
      edit({ ...config, title: 'B' }, changed.revision),
    ]);
    assert.equal(outcomes.filter(item => item.ok).length, 1);
    assert.equal(outcomes.filter(item => item.status === 409).length, 1);
    const winner = outcomes.find(item => item.ok);
    assert.equal(winner.library.presets.length, 3);
    assert.deepEqual((await loadSharedFreeDefault()).config, config);
    assert.equal((await edit(config, changed.revision)).status, 409);
    const third = winner.library.presets.find(p => p.id !== otherId && p.id !== added.library.defaultId);
    const removed = await choose('remove', third.id, winner.revision);
    assert.equal(removed.ok, true);
    assert.equal(removed.library.presets.length, 2);
    assert.deepEqual(removed.config, config);

    const savedBytes = await readFile(file);
    process.env.NODE_ENV = 'production';
    assert.equal((await loadSharedFreeDefault()).source, 'unavailable');
    assert.equal((await edit(config, removed.revision)).status, 503);
    delete process.env.KCL_LOCAL_MODE;
    assert.deepEqual(await loadSharedFreeDefault(), { config: seed, library: initialFreePresetLibrary(), source: 'published', editable: false, revision: null });
    assert.deepEqual(await readFile(file), savedBytes);

    process.env.NODE_ENV = 'development';
    process.env.KCL_LOCAL_MODE = '1';
    for (const flag of flags.slice(3)) {
      process.env[flag] = '1';
      assert.equal((await loadSharedFreeDefault()).source, 'unavailable');
      assert.equal((await edit(config, removed.revision)).status, 503);
      assert.deepEqual(await readFile(file), savedBytes);
      delete process.env[flag];
    }
    for (const bad of [Buffer.from('{broken'), Buffer.from([255]), Buffer.alloc(FREE_LIBRARY_MAX_BYTES + 1, 32)]) {
      await writeFile(file, bad);
      assert.deepEqual(await loadSharedFreeDefault(), { config: null, library: null, source: 'unavailable', editable: false, revision: null });
      assert.equal((await edit(config, removed.revision)).status, 503);
      assert.deepEqual(await readFile(file), bad);
    }
    await writeFile(file, savedBytes);
    assert.deepEqual((await loadSharedFreeDefault()).library, removed.library);
  } finally {
    for (const flag of flags) {
      if (before[flag] === undefined) delete process.env[flag];
      else process.env[flag] = before[flag];
    }
    await rm(root, { recursive: true, force: true });
  }
});
