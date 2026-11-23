import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { YASURAGI_V2_UX_DEMO } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';
import { getV2EditorRoute, cloneV2EditorScript, canSaveV2EditorScript } from '../src/features/yasuragi/lib/practice-v2-editor.ts';
const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('UX04a: original v2 script stays immutable while editor copy changes', () => {
  const before = JSON.stringify(YASURAGI_V2_UX_DEMO);
  const copy = cloneV2EditorScript(YASURAGI_V2_UX_DEMO);
  copy.nodes[0].name = 'Módosított tartás';
  copy.catalogue.summaryShort = 'Új leírás';
  assert.notEqual(JSON.stringify(copy), before);
  assert.equal(JSON.stringify(YASURAGI_V2_UX_DEMO), before);
  assert.equal(inspectPracticeV2(copy).report.ok, true);
});

test('UX04a: navigation follows authored DEFAULT route and exposes other branches without rewiring', () => {
  const { path, other } = getV2EditorRoute(YASURAGI_V2_UX_DEMO);
  assert.deepEqual(path.map(node => node.id), ['seated_intro', 'movement', 'transition_sample', 'rest', 'choice']);
  assert.deepEqual(other.map(node => node.id), ['tabletop_intro', 'extra']);
  assert.equal(YASURAGI_V2_UX_DEMO.nodes.find(node => node.id === 'choice').defaultOptionId, 'end');
});

test('UX04a: cyclic or missing route references cannot trap the editorial navigation', () => {
  const copy = cloneV2EditorScript(YASURAGI_V2_UX_DEMO);
  const first = copy.nodes.find(node => node.id === 'seated_intro');
  first.nextNodeId = 'seated_intro';
  assert.deepEqual(getV2EditorRoute(copy).path.map(node => node.id), ['seated_intro']);
  assert.equal(inspectPracticeV2(copy).report.ok, false);
});

test('UX04a: saving requires a changed, exactly verified valid v2 document, with no busy mutation', () => {
  const original = JSON.stringify(YASURAGI_V2_UX_DEMO);
  const copy = cloneV2EditorScript(YASURAGI_V2_UX_DEMO);
  copy.title = 'UI-próba frissített címmel';
  const current = JSON.stringify(copy);
  assert.equal(inspectPracticeV2(copy).report.ok, true);
  assert.equal(canSaveV2EditorScript(current, original, '', true, false), false);
  assert.equal(canSaveV2EditorScript(current, original, current, false, false), false);
  assert.equal(canSaveV2EditorScript(current, original, current, true, true), false);
  assert.equal(canSaveV2EditorScript(original, original, original, true, false), false);
  assert.equal(canSaveV2EditorScript(current, original, current, true, false), true);
  copy.version = 'change-after-validation';
  assert.equal(canSaveV2EditorScript(JSON.stringify(copy), original, current, true, false), false);
});

test('UX04a: validator catches invalid M cue windows and self-paced exit after local edits', () => {
  const copy = cloneV2EditorScript(YASURAGI_V2_UX_DEMO);
  const movement = copy.nodes.find(node => node.id === 'movement');
  movement.guidance.cues[0].latestStartLocalSec = 69;
  assert.equal(inspectPracticeV2(copy).report.ok, false);
  movement.guidance.cues[0].latestStartLocalSec = 20;
  movement.timing.exit.durationSec = 0;
  assert.equal(inspectPracticeV2(copy).report.ok, false);
});

test('UX04a: edit route is admin-only, draft-ID guarded, noindexed and contains no v2 publishing', async () => {
  const page = await read('src/app/admin/yasuragi/practices/v2/edit/[draftId]/page.tsx');
  assert.match(page, /await isAdminRequest\(\)/);
  assert.match(page, /redirect\("\/login"\)/);
  assert.match(page, /DRAFT_ID\.test\(draftId\)/);
  assert.match(page, /index: false, follow: false/);
  assert.doesNotMatch(page, /publication|publishPractice|releasePracticeV2/);
});

test('UX04a: editor uses existing private preview and immutable save API, with dirty warning', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const admin = await read('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx');
  assert.match(editor, /const API = "\/api\/admin\/yasuragi\/practices\/v2"/);
  assert.match(editor, /action: "preview" \| "save"/);
  assert.match(editor, /beforeunload/);
  assert.match(editor, /onClickCapture=\{guardNavLinks\}/);
  assert.match(editor, /hasUnsaved\.current/);
  assert.match(editor, /canSaveV2EditorScript/);
  assert.match(editor, /Új, változtathatatlan privát verzió mentve/);
  assert.doesNotMatch(editor, /localStorage|sessionStorage|action: "publish"|\/api\/admin\/yasuragi\/practices\/publication/);
  assert.match(admin, /Vizuális szerkesztő/);
});

test('UX04a: three panels, pose imagery, T-M-E-D, responsiveness and input accessibility', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const css = await read('src/features/yasuragi/styles/YasuragiV2VisualEditor.module.css');
  for (const fragment of ['styles.timeline', 'styles.preview', 'styles.inspector', 'styles.previewImages', 'styles.previewGuidance', 'T · Alapvezetés', 'M · Időzített útmutatások', 'E · Eszköztippek', 'D · Döntési szöveg', 'full', 'mini']) assert.ok(editor.includes(fragment), fragment);
  assert.match(editor, /aria-label="Gyakorlási idővonal"/);
  assert.match(editor, /aria-label="Élő szerkesztői előnézet"/);
  assert.match(editor, /aria-label="Kiválasztott szakasz szerkesztése"/);
  assert.match(css, /@media\(max-width:420px\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /focus-visible/);
});
