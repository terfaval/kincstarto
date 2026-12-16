import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const nav = read('src/components/guide/RoomNavigation.tsx');
const css = read('src/components/guide/room-navigation.module.css');
const home = read('src/components/guide/home-compass.module.css');
const shiori = read('src/components/spirit/SpiritLibraryApp.tsx');
const shelf = read('src/components/spirit/ShioriShelf.tsx');
const tam = read('src/features/meditations/components/MeditationSpace.tsx');
const kaori = read('src/features/kaori/components/KaoriApp.tsx');
const surface = read('src/features/yasuragi/components/YasuragiSurface.tsx');
const catalogue = read('src/features/yasuragi/components/YasuragiCatalogue.tsx');
const detail = read('src/features/yasuragi/components/YasuragiPracticeDetail.tsx');

test('G05: one actual shared chevron/back and compass layout in all four public rooms', () => {
  assert.match(nav, /backHref = "\/"/);
  assert.match(nav, /<ChevronLeft size=\{24\} strokeWidth=\{1\.5\}/);
  assert.match(nav, />vissza<\/span>/);
  assert.match(nav, /\{compass\}/);
  assert.match(nav, /\{brand && <span className=\{styles\.brand\}>\{brand\}<\/span>\}/);
  assert.match(nav, /data-has-brand=\{brand \? "true" : undefined\}/);
  for (const [source, room] of [[tam,'tamayura'],[shelf,'shiori'],[surface,'yasuragi'],[kaori,'kaori']]) {
    assert.match(source, new RegExp(`<RoomNavigation room="${room}"`));
  }
  for (const source of [tam,shelf,catalogue,kaori]) assert.match(source, /<RoomCompass[^\n]*placement="inline"/);
  assert.match(css, /\.navigation > \.back,\s*\.navigation > button\[data-guide-placement\] \{[^}]*width: 44px;[^}]*height: 44px;[^}]*color: var\(--room-nav-ink\)/);
  assert.match(css, /align-items: center;/);
  assert.match(css, /--room-nav-left: max\(20px, env\(safe-area-inset-left\)\)/);
  assert.match(css, /--room-nav-right: max\(20px, env\(safe-area-inset-right\)\)/);
  assert.match(css, /\.back:hover \.label, \.back:focus-visible \.label/);
  assert.match(css, /\.navigation\[data-has-brand="true"\] \.label \{[^}]*top: 100%/);
  assert.match(css, /\.navigation > dialog \{ pointer-events: auto; \}/);
  assert.match(css, /svg \* \{ color: inherit; \}/);
});
test('G05: homepage trigger remains opaque even on hover', () => {
  assert.match(home, /\.trigger \{[^}]*border-radius: 50%;\s*background: var\(--bg\);/);
  assert.match(home, /\.trigger:hover \{ background: color-mix\(in srgb, var\(--bg\) 90%, var\(--foreground\)\); \}/);
  assert.match(home, /\.trigger svg, \.trigger svg \* \{ color: inherit; \}/);
});
test('G05: public/private boundaries and modal guards remain intact', () => {
  assert.match(tam, /showGuide && !isAdmin && \(\s*<RoomNavigation/);
  assert.match(tam, /!readerOpen && !customDialog \? \(\s*<RoomCompass/);
  assert.match(shiori, /\(!showGuide \|\| admin\) && <Link/);
  assert.match(shiori, /publicNavigation=\{showGuide && !admin\}/);
  assert.match(shelf, /publicNavigation && <RoomNavigation.*showGuide && !filterPanel && !detailBook && !previewBookId/);
  assert.match(kaori, /showGuide && qaCount === undefined && <RoomNavigation/);
  assert.match(kaori, /!selected && !preparing \? <RoomCompass/);
  assert.match(catalogue, /publicNavigation=\{showGuide && !preview\}/);
  assert.match(surface, /<RoomNavigation room="yasuragi" placement="flow" backHref=\{backHref\} backLabel=\{backLabel\} brand=\{brand\} compass=\{guide\}/);
  assert.match(surface, /isAdmin && preview && !adminWorkspace && <div/);
  assert.match(surface, /adminWorkspace showOtherSpaces=\{false\}/);
  assert.doesNotMatch(surface, /styles\.(?:topbar|mainnav|navlink)/);
  assert.match(detail, /publicNavigation=\{props.mode === "public"\} backHref=\{props.backHref\}/);
  assert.match(detail, /props\.mode === "private" && <nav/);
  assert.doesNotMatch(detail, /RoomCompass/);
});
test('G05: public Shiori reserves space; Tamayura filter is still outside the compass slot', () => {
  const s = read('src/components/spirit/SpiritLibraryApp.module.css');
  const m = read('src/features/meditations/styles/meditations.module.css');
  assert.match(s, /data-public-guide="true"\] \{ padding-top: max\(clamp\(62px, 8\.6vh, 82px\), calc\(max\(20px, env\(safe-area-inset-top\)\) \+ 48px\)\);/);
  assert.match(m, /data-room-guide-enabled="true"\] \.categoryToggle \{[^}]*right: calc\(max\(20px, env\(safe-area-inset-right\)\) \+ 52px\);/);
});
