import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('UX05a: editor alone uses compact navigation; main workshop navigation remains complete', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const nav = await read('src/features/yasuragi/components/YasuragiWorkshopNav.tsx');
  assert.match(editor, /<YasuragiWorkshopNav format="v2" compact \/>/);
  assert.match(nav, /if \(compact\) return <nav/);
  assert.match(nav, /<Link href="\/admin\/yasuragi\/workshop"/);
  assert.match(nav, /<Link href="\/admin\/yasuragi\/practices\/v2"/);
  assert.match(nav, /return <nav className=\{styles\.nav\}/);
  assert.match(nav, /Aktuális Authoring Kit/);
});

test('UX05a: full technical id and draft are behind disclosure, save remains directly visible', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const header = editor.split('<header className={styles.header}>')[1].split('</header>')[0];
  assert.match(header, /<details className=\{styles\.sourceDetails\}>/);
  assert.match(header, /<summary>Tervezet adatai<\/summary>/);
  assert.match(header, /kiinduló verzió|Kiinduló verzió/);
  assert.match(header, /Szerkezeti ellenőrzés/);
  assert.match(header, /Új verzió mentése/);
  assert.match(header, /disabled=\{!enabledSave\}/);
  assert.doesNotMatch(header, /UX04g/);
});

test('UX05a: actual node fields precede structure and branch actions in inspector', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  const aside = editor.split('<aside ref={inspectorRef} className={styles.inspector}')[1];
  const node = aside.indexOf('{node && <div className={styles.fields}>');
  const structural = aside.indexOf('className={styles.structureActions}');
  const branch = aside.indexOf('className={styles.branchBuilder}');
  assert.ok(node > 0 && structural > node && branch > node);
  assert.match(aside, /<summary>Útvonal és egységműveletek<\/summary>/);
});

test('UX05a: native accessible disclosure folds keep all authoring controls and keys', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  for (const token of ['Időzítés', 'Ászanák · képes választó', 'T · Alapvezetés', 'M · Időzített útmutatások', 'E · Eszköztippek', 'Útvonal és egységműveletek']) {
    assert.ok(editor.includes(`<summary>${token}`), token);
  }
  assert.match(editor, /<TextFields label="T · Alapvezetés"/);
  assert.match(editor, /<PosePicker node=\{node\}/);
  assert.match(editor, /<NewUnitComposer/);
  assert.match(editor, /setCreateKind/);
  assert.match(editor, /key=\{`structure-\$\{selected\}`\}/);
});

test('UX05a: large desktop is a viewport-filling three-panel canvas with internal scrolling', async () => {
  const css = await read('src/features/yasuragi/styles/YasuragiV2VisualEditor.module.css');
  assert.match(css, /@media \(min-width:1181px\) and \(min-height:520px\)/);
  assert.match(css, /height:100dvh/);
  assert.match(css, /\.workspace\{min-height:0;flex:1 1 auto;align-items:stretch/);
  assert.match(css, /\.timeline,\.preview,\.inspector\{height:100%;box-sizing:border-box;max-height:none;min-height:0;overflow-y:auto/);
  assert.match(css, /@media \(max-width:1180px\), \(max-height:519px\)/);
  assert.match(css, /@media \(max-width:720px\)/);
  assert.match(css, /\.editorFold>summary/);
});

test('UX05a: original validation, versioned save, private preview and dirty navigation remain', async () => {
  const editor = await read('src/features/yasuragi/components/YasuragiV2VisualEditor.tsx');
  assert.match(editor, /canSaveV2EditorScript/);
  assert.match(editor, /inspect\("preview"\)/);
  assert.match(editor, /inspect\("save"\)/);
  assert.match(editor, /onClickCapture=\{guardNavLinks\}/);
  assert.match(editor, /preview\/\$\{encodeURIComponent\(draftId\)\}/);
  assert.match(editor, /<details className=\{styles\.previewHelp\}>/);
  assert.match(editor, /inspectorRef\.current\?\.scrollTo/);
  assert.match(editor, /previewRef\.current\?\.scrollTo/);
});
