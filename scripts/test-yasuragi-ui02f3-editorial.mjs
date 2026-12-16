import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const base = "src/features/yasuragi/";
const css = read(base + "styles/YasuragiCatalogue.module.css");
const shell = read(base + "styles/YasuragiSurface.module.css");
const selector = read(base + "components/YasuragiCatalogue.tsx");
const surface = read(base + "components/YasuragiSurface.tsx");
const roomNavigation = read("src/components/guide/RoomNavigation.tsx");
const roomCss = read("src/components/guide/room-navigation.module.css");
const card = read(base + "styles/YasuragiPracticeCard.module.css");
const media = read(base + "styles/YasuragiPracticeMedia.module.css");

test("UI-02f/3: one continuous opening contains intro, painting and truthful recommendation", () => {
  const hero = selector.slice(selector.indexOf('<section className={styles.hero}'), selector.indexOf('{unavailable ?'));
  assert.match(hero, /styles\.heroScene/);
  assert.match(hero, /styles\.intro/);
  assert.match(hero, /!unavailable && recommended &&/);
  assert.match(hero, /recommended\.title/);
  assert.match(hero, /minutesLabel\(recommended\.durationSec\)/);
  assert.match(hero, /preview \? <span className=\{styles\.previewAction\}/);
  assert.match(hero, /href=\{`\/yasuragi\/\$\{encodeURIComponent\(recommended\.practiceId\)\}`\}/);
  assert.doesNotMatch(css.match(/\.heroContent\s*\{[^}]+\}/)[0], /background|box-shadow|border|margin:\s*-/);
});

test("UI-02f/3: no host or legacy image override can replace the selected local painting", () => {
  assert.equal((css.match(/background-image:\s*var\(--y-brand-image\)/g) || []).length, 1);
  assert.doesNotMatch(css, /terrace-|(data-time-theme|data-yasuragi-preview-theme)|--y-garden-image/);
  assert.match(shell, /\.root:not\(\[data-yasuragi-preview-theme="day"\]\),\s*\.root\[data-yasuragi-preview-theme="night"\]/);
  assert.match(shell, /\.root:not\(\[data-yasuragi-preview-theme\]\)/);
  assert.match(shell, /color-scheme: light/);
  assert.match(shell, /color-scheme: dark/);
});

test("UI-02f/3: three shortcuts retain counts, state and disabled controls; reduced-motion respected", () => {
  for (const kind of ["short", "medium", "long"]) {
    assert.match(selector, new RegExp(`disabled=\\{counts\\.${kind} === 0\\}`));
    assert.match(selector, new RegExp(`aria-pressed=\\{duration === "${kind}"\\}`));
  }
  assert.match(css, /\.quickCard\s*\{[^}]*min-height: 72px/);
  assert.match(css, /\.quickCardSelected\s*\{[^}]*outline:/);
  assert.doesNotMatch(css, /\.quickCard::(before|after)/);
  assert.match(selector, /window\.matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches/);
  assert.match(selector, /behavior: reducedMotion \? "auto" : "smooth"/);
});

test("UI-02f/3: mobile shared header keeps back, brand and optional Guide apart; admin controls remain gated", () => {
  assert.match(surface, /<RoomNavigation room="yasuragi" placement="flow" backHref=\{backHref\} backLabel=\{backLabel\} brand=\{brand\} compass=\{guide\}/);
  assert.match(roomNavigation, /<Link href=\{backHref\} className=\{styles\.back\} aria-label=\{backLabel\}>/);
  assert.match(roomNavigation, /\{brand && <span className=\{styles\.brand\}>\{brand\}<\/span>\}/);
  assert.match(roomCss, /\.brand \{[^}]*flex: 1 1 auto; min-width: 0/);
  assert.match(roomCss, /\.navigation\[data-has-brand="true"\] \.label \{[^}]*top: 100%/);
  assert.match(roomCss, /\.navigation > \.back,\s*\.navigation > button\[data-guide-placement\] \{[^}]*width: 44px;[^}]*height: 44px/);
  assert.match(shell, /@media \(max-width: 420px\)[\s\S]*?safe-area-inset-left/);
  assert.match(surface, /\{isAdmin && !adminWorkspace && <div/);
  assert.match(surface, /href="\/tamayura"[^\n]*Tamayurával<\/strong>/);
  assert.doesNotMatch(shell, /overflow-x:\s*(auto|hidden)|white-space:\s*nowrap[^}]*overflow/);
  assert.match(css, /@media \(max-width: 740px\)[\s\S]*?\.heroScene \{[^}]*aspect-ratio: 16 \/ 9/);
});

test("UI-02f/3: public gallery is three columns and private media keeps its original fallback ratio", () => {
  assert.match(css, /\.cards \{[^}]*grid-template-columns: repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(card, /\.publicCard \{ --y-cover-ratio: 3\.5 \/ 1/);
  assert.match(media, /aspect-ratio:var\(--y-cover-ratio, 16 \/ 7\)/);
  assert.match(media, /min-height:var\(--y-cover-min, 115px\)/);
  assert.doesNotMatch(selector, /coverAssetId|featuredPoseIds|api\/admin\/yasuragi/);
});
