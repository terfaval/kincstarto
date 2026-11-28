import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (file) => readFileSync(file, "utf8");
const global = read("src/app/globals.css");
const root = read("src/features/yasuragi/styles/YasuragiSurface.module.css");
const catalogue = read("src/features/yasuragi/styles/YasuragiCatalogue.module.css");
const card = read("src/features/yasuragi/styles/YasuragiPracticeCard.module.css");
const media = read("src/features/yasuragi/styles/YasuragiPracticeMedia.module.css");

test("UI-02f/1: explicit local heading ink overrides globals.css even in daytime preview", () => {
  assert.match(global, /h1,\s*h2,\s*h3,[\s\S]*?color:\s*var\(--foreground\)/);
  assert.match(catalogue, /\.intro h1,\s*\.hero h2,\s*\.sectionHeading h2,\s*\.message h2\s*\{\s*color:\s*var\(--y-ink\)/);
  assert.match(catalogue, /\.heroDuration\s*\{\s*color:\s*var\(--y-ink\)/);
});
test("UI-02f/1: shared public/private card title has a host-theme fallback", () => {
  assert.match(card, /\.card \.title\s*\{\s*color:\s*var\(--y-ink,\s*var\(--text,/);
  const component = read("src/features/yasuragi/components/YasuragiPracticeCard.tsx");
  assert.match(component, /mode: "public" \| "private"/);
  assert.doesNotMatch(component, /fetch\(|POST|publish|upload/i);
});
test("UI-02f/1: icons locally inherit; admin preview controls both theme values", () => {
  assert.match(global, /svg,\s*svg \*\s*\{\s*color:\s*var\(--muted\)/);
  assert.match(root, /\.root :where\(svg, svg \*\)\s*\{ color: inherit; \}/);
  assert.match(root, /\.root\[data-yasuragi-preview-theme="day"\]/);
  assert.match(root, /\.root\[data-yasuragi-preview-theme="night"\]/);
});
test("UI-02f/1: cover labels and featured pose captions use an explicit local palette", () => {
  assert.match(media, /\.coverFallback, \.coverStatus, \.featuredHeading\s*\{ color: var\(--y-ink,/);
  assert.match(media, /\.coverStatus\s*\{ background: var\(--y-panel,/);
  assert.match(media, /\.featuredHeading span, \.poseName, \.note\s*\{ color: var\(--y-dim,/);
});
test("UI-02f/1: public release remains guarded; private media never becomes public", () => {
  const component = read("src/features/yasuragi/components/YasuragiCatalogue.tsx");
  const route = read("src/app/yasuragi/page.tsx");
  assert.match(component, /mode="public"/);
  assert.match(component, /preview \? <span/);
  assert.doesNotMatch(component, /api\/admin\/yasuragi\/covers/);
  assert.match(route, /listCurrentPublicPractices/i);
});
