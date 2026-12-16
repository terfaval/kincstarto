import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const css = read("src/features/yasuragi/styles/YasuragiSurface.module.css");
const catalogue = read("src/features/yasuragi/styles/YasuragiCatalogue.module.css");
const cardCss = read("src/features/yasuragi/styles/YasuragiPracticeCard.module.css");
const component = read("src/features/yasuragi/components/YasuragiCatalogue.tsx");

test("UI-02f/2: approved original painted ambience is packaged as two bounded WebP scenes", () => {
  for (const name of ["day", "night"]) {
    const image = readFileSync(new URL(`../public/yasuragi/brand/atmosphere-${name}.webp`, import.meta.url));
    assert.equal(image.toString("ascii", 0, 4), "RIFF");
    assert.equal(image.toString("ascii", 8, 12), "WEBP");
    assert.ok(image.length > 20000 && image.length < 1_000_000);
    assert.match(css, new RegExp(`atmosphere-${name}\\.webp`));
  }
});

test("UI-02f/2: preview theme wins over host clock, and reduced-motion and mobile rules remain", () => {
  assert.match(css, /\.root\[data-yasuragi-preview-theme="day"\]/);
  assert.match(css, /\.root\[data-yasuragi-preview-theme="night"\]/);
  assert.match(css, /--y-brand-image:\s*url\('\/yasuragi\/brand\/atmosphere-day\.webp'\)/);
  assert.match(css, /--y-brand-image:\s*url\('\/yasuragi\/brand\/atmosphere-night\.webp'\)/);
  assert.match(catalogue, /\.heroScene\s*\{[^}]*--y-brand-image/s);
  assert.match(catalogue, /@media \(max-width: 420px\)/);
  assert.match(cardCss, /prefers-reduced-motion:reduce/);
});

test("UI-02f/2: original art belongs only to ambient UI and never becomes a fabricated cover", () => {
  assert.match(component, /<div className=\{styles\.heroScene\} aria-hidden="true"\s*\/>/);
  assert.match(component, /YasuragiPracticeCard title=\{practice\.title\}/);
  assert.doesNotMatch(component, /coverAssetId|featuredPoseIds|atmosphere-day|atmosphere-night|\/api\/admin\/yasuragi\/covers/);
  assert.match(component, /preview \? <span className=\{styles\.previewCardAction\}/);
  assert.match(read("src/app/yasuragi/page.tsx"), /listCurrentPublicPractices\(/);
});

test("UI-02f/2 -> f/3: shared shell and selector retain ambient art in the editorial geometry", () => {
  const surface = read("src/features/yasuragi/components/YasuragiSurface.tsx");
  assert.match(surface, /<RoomNavigation room="yasuragi" placement="flow"/);
  assert.match(css, /\.root > :global\(nav\[data-room-navigation="yasuragi"\]\) \{ max-width: 1520px/);
  assert.match(css, /\.brandIcon \{[^}]*mon-yasuragi-accent\.svg/);
  assert.match(catalogue, /\.heroContent\s*\{[^}]*grid-column:\s*1/s);
  assert.match(catalogue, /\.heroScene\s*\{[^}]*mask-image: linear-gradient/s);
  assert.match(catalogue, /\.quickSelect\s*\{[^}]*repeat\(3,minmax\(0,1fr\)\)/s);
  assert.match(component, /function selectDuration\(next: DurationFilter\)/);
  assert.match(component, /const filtered = useMemo\(\(\) => filterPractices/);
});
