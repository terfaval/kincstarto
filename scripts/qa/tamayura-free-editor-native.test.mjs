import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultFreeSession, editorFromFreeSession, freeSessionFromEditor, freeSessionAudioCatalogue } from '../../src/features/tamayura/lib/free-session-editor.ts';
import { resolveFreeSession } from '../../src/features/tamayura/lib/resolve-free-session.ts';
import { createPlaybackRuntime } from '../../src/features/tamayura/lib/create-playback-runtime.ts';

const catalogue = freeSessionAudioCatalogue();
test('a configured public session passes the native boundary also used by the shared runtime', () => {
  const { draft, options } = editorFromFreeSession(defaultFreeSession());
  draft.stages[0].durationSec = 15;
  draft.stages[0].cueId = 'bells';
  draft.stages[0].repeats = 8;
  draft.stages.push({id:'extra',title:'Csendes',durationSec:15,cueId:null,repeats:1,persistentText:'Maradj a természetes légzésnél.'});
  options.clock = 'exact';
  options.backgroundAssetId = catalogue.backgroundAssetIds[0];
  const checked = resolveFreeSession(freeSessionFromEditor(draft, options), catalogue);
  assert.equal(checked.ok, true, JSON.stringify(checked.issues));
  assert.equal(checked.plan.durationSummary.maxNominalTimedSeconds, 30);
  assert.equal(createPlaybackRuntime(checked.plan, catalogue).ok, true);
});
test('invalid input cannot yield a partial plan', () => {
  for (const edit of [
    d => d.stages[0].durationSec = 14,
    d => d.stages[0].durationSec = 7201,
    d => d.stages[0].repeats = 9,
    d => d.stages[0].cueId = 'unknown',
    d => d.stages[0].persistentText = '<b>HTML</b>',
    d => d.title = ' ',
    d => d.stages = [],
    d => d.stages = Array(21).fill(d.stages[0]),
  ]) {
    const { draft, options } = editorFromFreeSession(defaultFreeSession());
    edit(draft);
    const checked = resolveFreeSession(freeSessionFromEditor(draft, options), catalogue);
    assert.equal(checked.ok, false);
    assert.equal('plan' in checked, false);
  }
});
