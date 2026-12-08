import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shioriGuideSteps, yasuragiGuideSteps, kaoriGuideSteps } from '../src/components/guide/g04-guide-copy.ts';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const scopes = [
  ['shiori', shioriGuideSteps, 'src/components/spirit/ShioriShelf.tsx'],
  ['yasuragi', yasuragiGuideSteps, 'src/features/yasuragi/components/YasuragiCatalogue.tsx'],
  ['kaori', kaoriGuideSteps, 'src/features/kaori/components/KaoriApp.tsx'],
];
for (const [room, steps, path] of scopes) {
  test(`${room}: unique tour steps and real, room-local anchors`, () => {
    assert.equal(steps.length, 4);
    assert.equal(new Set(steps.map(s => s.id)).size, 4);
    const source = read(path);
    for (const step of steps) {
      assert.ok(step.title.trim() && step.text.trim());
      for (const anchor of step.anchors) {
        assert.ok(anchor.startsWith(room + '-'));
        assert.ok(source.includes(`data-guide-anchor="${anchor}"`), anchor);
      }
    }
    assert.match(source, /showGuide\s*=\s*false/);
    assert.match(source, /scopeRef=\{guideScopeRef\}/);
    assert.match(source, /ref=\{guideScopeRef\}|guideScopeRef=\{guideScopeRef\}/);
  });
}
test('public routes opt in, admin and practice detail/play routes do not', () => {
  for (const room of ['shiori','yasuragi','kaori']) assert.match(read(`src/app/${room}/page.tsx`), /showGuide/);
  for (const route of ['admin/shiori','admin/yasuragi/ui-preview','admin/kaori/preview','yasuragi/[practiceId]','yasuragi/[practiceId]/play']) assert.doesNotMatch(read(`src/app/${route}/page.tsx`), /showGuide|RoomCompass/);
});
test('Shiori never opens the guide over either book detail, filter or cover preview', () => {
  assert.match(read('src/components/spirit/SpiritLibraryApp.tsx'), /showGuide=\{showGuide && !admin && !openedBook && !preview\}/);
  assert.match(read(scopes[0][2]), /showGuide && !filterPanel && !detailBook && !previewBookId/);
});
test('Kaori excludes tea detail, active preparation and QA; Yasuragi excludes UI preview', () => {
  assert.match(read(scopes[2][2]), /showGuide && qaCount === undefined && !selected && !preparing/);
  assert.match(read(scopes[1][2]), /showGuide && !preview \? <RoomCompass/);
  assert.deepEqual(kaoriGuideSteps[3].anchors, []);
});
test('existing engine defaults unchanged; new options are opt-in', () => {
  const s = read('src/components/guide/RoomCompass.tsx');
  assert.match(s, /placement = "fixed", palette/);
  assert.match(s, /onOpenChange\?\.\(true\)/);
  assert.match(s, /onOpenChange\?\.\(false\)/);
  assert.match(s, /dialog\.showModal\(\)/);
  const css = read('src/components/guide/room-compass.module.css');
  assert.match(css, /\.trigger\[data-guide-placement="inline"\]\s*\{\s*position: static/);
  for (const [room] of scopes) assert.ok(css.includes(`data-guide-palette="${room}"`));
});

// Regression guards for the local ESLint acceptance repair.
test('Yasuragi catches catalogue loading and ordering errors before constructing JSX', () => {
  const s = read('src/app/yasuragi/page.tsx');
  assert.match(s, /let practices:[^=]+ = \[\];\s*let unavailable = false;/);
  assert.match(s, /try \{\s*practices = orderPublicPractices\(await listCurrentPublicPractices\(\), phase\);\s*\} catch \{\s*unavailable = true;\s*\}\s*return <YasuragiCatalogue/);
  assert.match(s, /practices=\{practices\}.*showGuide unavailable=\{unavailable\}/);
});
test('Shiori swipe guard uses only event timestamps and preserves its 450ms threshold', () => {
  const s = read('src/components/spirit/ShioriShelf.tsx');
  assert.match(s, /mobileSwipeAt = useRef<number \| null>\(null\)/);
  assert.equal((s.match(/mobileSwipeAt.current = event.timeStamp;/g) ?? []).length, 2);
  assert.match(s, /mobileSwipeAt.current !== null && clickAt - mobileSwipeAt.current < 450/);
  assert.match(s, /onClick=\{\(event\) => openBook\(book, event.timeStamp\)\}/);
  assert.doesNotMatch(s, /Date\.now\(\)/);
});
test('Shiori reconciles new snapshots conditionally and keeps private state and stale-write guards', () => {
  const s = read('src/components/spirit/SpiritLibraryApp.tsx');
  assert.match(s, /if \(local.source !== library\) \{\s*setLocal\(\{ source: library, snapshot: library \}\);\s*\}/);
  assert.doesNotMatch(s, /useEffect/);
  assert.match(s, /canManagePrivate = admin && privateEnabled/);
  assert.match(s, /viewLibrary = canManagePrivate && local.source === library \? local.snapshot : library/);
  assert.equal((s.match(/current.source !== library \? current/g) ?? []).length, 2);
});
