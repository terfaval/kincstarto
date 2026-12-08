import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const app = read('src/components/spirit/SpiritLibraryApp.tsx');
const appCss = read('src/components/spirit/SpiritLibraryApp.module.css');
const shelfCss = read('src/components/spirit/ShioriShelf.module.css');
const shelf = read('src/components/spirit/ShioriShelf.tsx');
const tamayura = read('src/features/meditations/components/MeditationSpace.tsx');
const navigation = read('src/components/guide/RoomNavigation.tsx');
const navigationCss = read('src/components/guide/room-navigation.module.css');

test('Shiori and Tamayura use the same public back and guide component', () => {
  assert.match(app, /publicNavigation=\{showGuide && !admin\}/);
  assert.match(shelf, /publicNavigation && <RoomNavigation room="shiori"/);
  assert.match(tamayura, /<RoomNavigation room="tamayura"/);
  assert.match(navigation, /<ChevronLeft size=\{24\}/);
  assert.match(navigation, />vissza<\/span>/);
  assert.match(navigationCss, /\.back:hover \.label, \.back:focus-visible \.label/);
  assert.doesNotMatch(app, /styles\.wreathReturn/);
});

test('Public Shiori uses shared daytime and nighttime ink; admin link remains separate', () => {
  assert.match(navigationCss, /data-room-navigation="shiori"\] \{ --room-nav-ink: #342c25/);
  assert.match(navigationCss, /data-time-theme="night"[^\n]*data-room-navigation="shiori"[^\n]*#e9eff6/);
  assert.match(navigationCss, /:root:not\(\[data-time-theme\]\)/);
  assert.match(app, /\(!showGuide \|\| admin\) && <Link/);
  assert.match(appCss, /\.pageShelf \.shioriBackLink/);
});

test('night controls are ink-blue again, including text, icon and dark-mode fallback', () => {
  const controlSection = shelfCss.slice(shelfCss.indexOf('/* Day controls are paper-toned'));
  assert.match(controlSection, /:root\[data-time-theme="night"\]/);
  assert.match(controlSection, /background:rgba\(34,40,50,\.83\)/);
  assert.match(controlSection, /\.searchInput input::placeholder \{ color:#ddd0bb;/);
  assert.match(controlSection, /\.searchInput svg \{ color:#f0e4d0;/);
  assert.match(controlSection, /:root:not\(\[data-time-theme\]\)/);
  assert.doesNotMatch(controlSection, /background:rgba\(240,232,213,\.89\)/);
});
