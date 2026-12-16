import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  defaultFreeSession, blankFreeSession, editorFromFreeSession, editorFromLegacyPreset,
  freeSessionFromEditor, anonymousFreeSessionFromEditor, freeSessionAudioCatalogue, FREE_BACKGROUND_ASSET_ID,
} from '../../src/features/tamayura/lib/free-session-editor.ts';
import { compileFreeSession } from '../../src/features/tamayura/lib/free-session-core.ts';
import { inspectPlaybackSemantics } from '../../src/features/tamayura/lib/playback-plan-core.ts';
import { loadCustomMeditations, CUSTOM_MEDITATIONS_STORAGE_KEY } from '../../src/features/meditations/lib/custom-meditation-storage.ts';

const source = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
test('the common starting config is fresh, independent of edits and compiles to 20 minutes', () => {
  const config = defaultFreeSession();
  const { draft, options } = editorFromFreeSession(config);
  assert.deepEqual(freeSessionFromEditor(draft, options), config);
  draft.stages[0].durationSec = 15;
  options.openingCue = false;
  assert.equal(config.stages[0].durationSec, 1200);
  assert.deepEqual(defaultFreeSession(), config);
  const plan = compileFreeSession(config);
  assert.equal(plan.durationSummary.maxNominalTimedSeconds, 1200);
  assert.deepEqual(inspectPlaybackSemantics(plan, freeSessionAudioCatalogue()), []);
});
test('editor projects the ordered 1–20 stages, 15–7200s, repeats, independent settings and text without IDs', () => {
  const { draft, options } = editorFromFreeSession(defaultFreeSession());
  draft.stages = Array.from({ length: 20 }, (_, i) => ({
    id: 'editor-' + i, title: 'Szakasz ' + i,
    durationSec: i === 0 ? 15 : 7200, cueId: i % 2 ? 'bells' : null,
    repeats: 8, ...(i === 0 ? { persistentText: '  Egy mondat.  ' } : {}),
  })).reverse();
  options.openingCue = false;
  options.backgroundAssetId = FREE_BACKGROUND_ASSET_ID;
  options.clock = 'exact';
  const before = structuredClone(draft);
  const config = freeSessionFromEditor(draft, options);
  assert.deepEqual(draft, before);
  assert.equal(config.stages[0].title, 'Szakasz 19');
  assert.equal(config.stages[0].repeats, 8);
  assert.equal(config.stages[19].repeats, 1);
  assert.equal(config.stages[19].persistentText, 'Egy mondat.');
  assert.ok(config.stages.every(s => !('id' in s)));
  const plan = compileFreeSession(config);
  assert.deepEqual(inspectPlaybackSemantics(plan, freeSessionAudioCatalogue()), []);
  assert.equal(plan.durationSummary.maxNominalTimedSeconds, 19 * 7200 + 15);
  assert.equal(plan.audio.openingCue, null);
  assert.equal(plan.audio.background.assetId, FREE_BACKGROUND_ASSET_ID);
  assert.equal(plan.presentation.clock, 'exact');
});
test('legacy alias and default are read-only; eight repeats survive copying, original storage bytes untouched', () => {
  const raw = '  ' + JSON.stringify({ version: 1, defaultId: 'old', presets: [{
    id: 'old', title: 'Korábbi', stages: [
      { id: 'old-first', title: 'Első', durationSec: 15, cueId: 'accent_chime_soft_02', repeats: 8 },
      { id: 'old-second', title: 'Második', durationSec: 30, cueId: 'accent_resonance_airy_01', repeats: 1 },
      { id: 'old-silent', title: 'Csend', durationSec: 7200, cueId: null, repeats: 8 },
    ],
  }] }) + '  ';
  let bytes = raw;
  let writes = 0;
  globalThis.window = { localStorage: {
    getItem(key) { assert.equal(key, CUSTOM_MEDITATIONS_STORAGE_KEY); return bytes; },
    setItem(_key, value) { writes++; bytes = value; },
  } };
  try {
    const collection = loadCustomMeditations();
    assert.equal(collection.defaultId, 'old');
    const before = structuredClone(collection);
    const { draft, options } = editorFromLegacyPreset(collection.presets[0]);
    assert.deepEqual(draft.stages.map(s => s.cueId), ['bells', 'singing-bowl-hit', null]);
    assert.equal(draft.stages[0].repeats, 8);
    assert.equal(draft.stages[2].repeats, 1);
    assert.ok(draft.stages.every(s => !s.id.startsWith('old-')));
    draft.stages[0].title = 'Saját változat';
    draft.stages.reverse();
    const config = freeSessionFromEditor(draft, options);
    assert.deepEqual(inspectPlaybackSemantics(compileFreeSession(config), freeSessionAudioCatalogue()), []);
    assert.deepEqual(collection, before);
    assert.deepEqual(loadCustomMeditations(), before);
    assert.equal(writes, 0);
    assert.equal(bytes, raw);
  } finally { delete globalThis.window; }
});
test('corrupt legacy input, including prototype property cue IDs, is not repaired or overwritten', () => {
  for (const raw of ['{broken', JSON.stringify({version:1,defaultId:'p',presets:[{
    id:'p',title:'P',stages:[{id:'s',title:'S',durationSec:15,repeats:1,cueId:'constructor'}]
  }]})]) {
    globalThis.window = { localStorage: { getItem: () => raw, setItem: () => assert.fail('Unexpected write') } };
    try {
      assert.throws(loadCustomMeditations, /nem olvashatók/);
      assert.equal(window.localStorage.getItem(), raw);
      assert.equal(defaultFreeSession().stages[0].durationSec, 1200);
    } finally { delete globalThis.window; }
  }
});
test('temporary sessions have derived titles after reordering without touching saved names or options', () => {
  const { draft, options } = editorFromFreeSession(defaultFreeSession());
  draft.title = '';
  draft.stages.push({ id: 'new', title: '', durationSec: 30, cueId: 'bells', repeats: 8, persistentText: 'Mantra' });
  draft.stages.reverse();
  options.openingCue = false;
  options.clock = 'exact';
  const original = structuredClone(draft);
  const config = anonymousFreeSessionFromEditor(draft, options);
  assert.equal(config.title, 'Szabad meditáció');
  assert.deepEqual(config.stages.map(s => s.title), ['1. szakasz', '2. szakasz']);
  assert.deepEqual(config.stages.map(s => s.durationSec), [30, 1200]);
  assert.equal(config.stages[0].persistentText, 'Mantra');
  assert.equal(config.stages[0].repeats, 8);
  assert.equal(config.openingCue, false);
  assert.equal(config.clock, 'exact');
  assert.deepEqual(draft, original);
  assert.deepEqual(inspectPlaybackSemantics(compileFreeSession(config), freeSessionAudioCatalogue()), []);
});
test('public and admin share the validated default and native player, with read-only legacy access', () => {
  const room = source('src/features/meditations/components/MeditationSpace.tsx');
  const publicPage = source('src/app/tamayura/page.tsx');
  const adminPage = source('src/app/admin/tamayura/page.tsx');
  for (const page of [publicPage, adminPage]) {
    assert.match(page, /await loadSharedFreeDefault\(\)/);
    assert.match(page, /freeDefault=\{shared.config\}/);
  }
  assert.doesNotMatch(publicPage, /sharedAdmin|shared.revision|shared.editable|shared.library/);
  assert.match(adminPage, /sharedAdmin=\{isAdmin \?/);
  assert.match(room, /useCustomMeditations\(true, !!initialSharedAdmin\)/);
  assert.match(room, /initial=\{blankFreeSession\(\)\}/);
  assert.doesNotMatch(room, /initial=\{freeDefault\}/);
  assert.match(source('src/features/meditations/hooks/useCustomMeditations.ts'), /if \(readOnly \|\| !ready \|\| unsafeStorage\) return false/);
  assert.match(room, /resolveFreeSession\(config, freeCatalogue\)/);
  assert.match(room, /<TamayuraPlayer plan=\{freePlan\} catalogue=\{freeCatalogue\}/);
  assert.doesNotMatch(room, /CustomMeditationPlayer|CustomMeditationCues|preview-cases|test-only\.json/);
  assert.match(room, /if \(!isAdmin \|\| !sharedAdmin\?\.editable\) return/);
  assert.match(room, /expectedRevision: sharedAdmin.revision/);
  assert.match(room, /resumeDraft=\{adminPreviewDraft/);
  const dialog = source('src/features/meditations/components/CustomMeditationsDialog.tsx');
  assert.match(dialog, /anonymousFreeSessionFromEditor\(editor.draft, sessionOptions\)/);
  assert.match(dialog, /editorFromLegacyPreset\(preset\)/);
  assert.match(dialog, /showLibrary && sharedAdmin/);
  assert.match(dialog, /action: "save", id: activeId/);
  assert.match(dialog, /action: "default", id: preset.id/);
  assert.match(dialog, /action: "remove", id: preset.id/);
  assert.match(dialog, /disabled=\{saving \|\| editor.draft.stages.length === 0\}/);
  assert.match(dialog, /\{sharedAdmin && <label[^>]*>\s*<span>Szakasz neve<\/span>/);
  assert.match(dialog, /\{sharedAdmin && <label[^>]*>\s*<span>Gyakorlás neve<\/span>/);
  assert.match(dialog, /if \(!sharedAdmin\?\.editable \|\| savingRef.current\) return/);
  assert.doesNotMatch(dialog, /fetch\(|localStorage|sessionStorage|onSetDefault|onRemove|onStartRequested/);
  assert.doesNotMatch(source('src/features/tamayura/lib/free-session-editor.ts'), /fetch\(|localStorage|sessionStorage|preview-cases/);
});
test('shared save route is authenticated, same-origin via the existing admin boundary and bounded before parsing', () => {
  const route = source('src/app/api/admin/tamayura/free-default/route.ts');
  assert.match(route, /export async function POST/);
  assert.doesNotMatch(route, /export async function (GET|PUT|DELETE)/);
  assert.ok(route.indexOf('await requireAdmin(request)') < route.indexOf('request.body.getReader()'));
  assert.ok(route.indexOf('size > FREE_DEFAULT_MAX_BYTES') < route.indexOf('JSON.parse'));
  assert.match(route, /private, no-store/);
  assert.match(source('src/lib/adminAuth.ts'), /!isSameOriginMutation\(request\)/);
  const store = source('src/features/tamayura/lib/shared-free-default.ts');
  assert.match(store, /import "server-only"/);
  assert.match(store, /kclLocalRoot\(\)/);
  assert.match(store, /workspace.create\(KEY, bytes\)/);
  assert.match(store, /workspace.cas\(KEY, expectedRevision, bytes\)/);
  assert.match(store, /resolveFreeSession\(input, freeSessionAudioCatalogue\(\)\)/);
});
test('blank one-shot starts with nothing from admin and cannot run until a stage is configured', () => {
  const blank = blankFreeSession();
  assert.equal(blank.title, '');
  assert.deepEqual(blank.stages, []);
  assert.equal(blank.openingCue, false);
  assert.equal(blank.backgroundAssetId, null);
  assert.equal(blank.clock, 'hidden');
  const { draft, options } = editorFromFreeSession(blank);
  draft.stages.push({ id: 'one', title: 'Szakasz', durationSec: 60, cueId: null, repeats: 1 });
  const result = anonymousFreeSessionFromEditor(draft, options);
  assert.deepEqual(inspectPlaybackSemantics(compileFreeSession(result), freeSessionAudioCatalogue()), []);
  assert.deepEqual(blankFreeSession(), blank);
  assert.notDeepEqual(result, defaultFreeSession());
});
test('public fixed audio catalogue contains a declared foundation asset, no test aliases or arbitrary URL', () => {
  const library = JSON.parse(source('data/audio/audio_library_metadata_v1.json'));
  const cat = freeSessionAudioCatalogue();
  assert.deepEqual(cat.backgroundAssetIds, [FREE_BACKGROUND_ASSET_ID]);
  assert.ok(library.assets.some(a => a.id === FREE_BACKGROUND_ASSET_ID && a.role === 'foundation'));
  cat.cueIds.pop();
  assert.equal(freeSessionAudioCatalogue().cueIds.length, 6);
});
