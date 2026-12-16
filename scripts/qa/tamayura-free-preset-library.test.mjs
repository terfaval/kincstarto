import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultFreeSession, blankFreeSession } from '../../src/features/tamayura/lib/free-session-editor.ts';
import { FREE_PRESET_LIBRARY_SCHEMA, initialFreePresetLibrary, readFreePresetLibrary, selectedFreePreset, parseFreePresetMutation, mutateFreePresetLibrary } from '../../src/features/tamayura/lib/free-preset-library.ts';

const parse = x => x?.schema === defaultFreeSession().schema && x.stages?.length ? structuredClone(x) : null;
const session = title => ({ ...defaultFreeSession(), title });

test('single saved P02 config is preserved as the default without a write', () => {
  const prior = session('Korábbi alap');
  prior.stages[0].durationSec = 93;
  prior.stages[0].cueId = 'cymbal';
  prior.clock = 'exact';
  const before = structuredClone(prior);
  const loaded = readFreePresetLibrary(prior, parse);
  assert.equal(loaded.defaultId, 'initial-default');
  assert.equal(loaded.presets.length, 1);
  assert.deepEqual(selectedFreePreset(loaded), before);
  loaded.presets[0].config.title = 'changed';
  assert.deepEqual(prior, before);
});
test('add two presets, edit, select default separately, preserve old default, reject deleting active', () => {
  const initial = initialFreePresetLibrary();
  const a = mutateFreePresetLibrary(initial, { action: 'save', id: null, config: session('A') }, () => 'a');
  const b = mutateFreePresetLibrary(a, { action: 'save', id: null, config: session('B') }, () => 'b');
  assert.deepEqual(selectedFreePreset(b), defaultFreeSession());
  assert.equal(initial.presets.length, 1);
  assert.equal(b.presets.length, 3);
  const selected = mutateFreePresetLibrary(b, { action: 'default', id: 'a' }, () => assert.fail());
  assert.equal(selectedFreePreset(selected).title, 'A');
  const edited = mutateFreePresetLibrary(selected, { action: 'save', id: 'b', config: session('Edited B') }, () => assert.fail());
  assert.equal(selectedFreePreset(edited).title, 'A');
  assert.equal(edited.presets.find(x => x.id === 'b').config.title, 'Edited B');
  assert.equal(mutateFreePresetLibrary(edited, { action: 'remove', id: 'a' }, () => assert.fail()), null);
  const removed = mutateFreePresetLibrary(edited, { action: 'remove', id: 'b' }, () => assert.fail());
  assert.equal(removed.presets.length, 2);
  assert.equal(selectedFreePreset(removed).title, 'A');
  assert.equal(b.presets.length, 3);
});
test('library and mutation boundaries reject unknown ids, missing defaults, duplicates and extra fields', () => {
  const seed = initialFreePresetLibrary();
  for (const data of [
    { ...seed, defaultId: 'missing' },
    { ...seed, presets: [...seed.presets, ...seed.presets] },
    { ...seed, presets: [] },
    { ...seed, presets: Array.from({ length: 51 }, (_, i) => ({ id: 'id'+i, config: session('A') })), defaultId: 'id0' },
    { ...seed, extra: true },
    { ...seed, schema: FREE_PRESET_LIBRARY_SCHEMA, presets: [{ id: '../bad', config: session('A') }] },
  ]) assert.equal(readFreePresetLibrary(data, parse), null);
  for (const data of [
    { action: 'save', id: null, config: blankFreeSession() },
    { action: 'default', id: '../bad' },
    { action: 'remove', id: 'a', config: session('A') },
    { action: 'unknown', id: 'a' },
  ]) assert.equal(parseFreePresetMutation(data, parse), null);
  assert.equal(mutateFreePresetLibrary(seed, { action: 'save', id: 'unknown', config: session('A') }, () => assert.fail()), null);
  assert.equal(mutateFreePresetLibrary(seed, { action: 'save', id: null, config: session('A') }, () => seed.defaultId), null);
});
