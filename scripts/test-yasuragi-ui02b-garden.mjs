import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const selector = read("src/features/yasuragi/components/YasuragiCatalogue.tsx");
const shell = read("src/features/yasuragi/components/YasuragiSurface.tsx");
const style = read("src/features/yasuragi/styles/YasuragiCatalogue.module.css");
const shellStyle = read("src/features/yasuragi/styles/YasuragiSurface.module.css");

test("UI-02b: day/night reusable original garden artwork is present, self-contained and character-free", () => {
  for (const name of ["terrace-day.svg", "terrace-night.svg"]) {
    const svg = read(`public/yasuragi/${name}`);
    assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    assert.match(svg, /viewBox="0 0 1200 720"/);
    assert.match(svg, /<\/svg>$/);
    assert.doesNotMatch(svg, /<script|<image|href=|url\(https?:|<foreignObject|onload=/i);
  }
  // Legacy vector assets remain intact, but the live scene now uses the approved paintings.
  assert.match(shellStyle, /--y-brand-image: url\('\/yasuragi\/brand\/atmosphere-day\.webp'\)/);
  assert.match(shellStyle, /--y-brand-image: url\('\/yasuragi\/brand\/atmosphere-night\.webp'\)/);
  assert.match(style, /\.heroScene \{[^}]*var\(--y-brand-image\)/);
  assert.doesNotMatch(style, /terrace-(day|night)\.svg/);
});

test("UI-02b: private preview controls compare two phases without affecting public phase input", () => {
  assert.match(selector, /const activePhase = preview \? previewPhase : phase;/);
  assert.match(selector, /preview \? orderPublicPractices\(practices, activePhase\) : practices/);
  assert.match(selector, /\{preview && <div className=\{styles\.previewToolbar\}[\s\S]*?className=\{styles\.previewSwitch\}/);
  assert.match(selector, /aria-pressed=\{previewPhase === "morning"\}/);
  assert.match(selector, /aria-pressed=\{previewPhase === "evening"\}/);
  assert.match(selector, /previewTheme=\{preview \? previewPhase : undefined\}/);
  assert.match(shell, /data-yasuragi-preview-theme=\{preview \?/);
  assert.match(shellStyle, /:global\(:root\[data-time-theme="night"\]\) \.root:not\(\[data-yasuragi-preview-theme="day"\]\)/);
});

test("UI-02b: no public example route, fake practice description or unpublished v2 API introduced", () => {
  const publicRoute = read("src/app/yasuragi/page.tsx");
  const privateRoute = read("src/app/admin/yasuragi/ui-preview/page.tsx");
  assert.match(publicRoute, /listCurrentPublicPractices\(/);
  assert.match(privateRoute, /if \(!\(await isAdminRequest\(\)\)\) redirect\("\/login"\)/);
  assert.match(selector, /preview \? <span className=\{styles\.previewAction\}/);
  assert.match(selector, /preview \? <span className=\{styles\.previewCardAction\}/);
  assert.doesNotMatch(selector, /\/api\/admin\/yasuragi\/practices\/v2|readV2PracticeDraft|listV2Drafts/);
});

test("UI-02b: layout has mobile styling and respects reduced-motion preference", () => {
  assert.match(style, /@media \(max-width: 420px\)/);
  assert.match(style, /@media\(prefers-reduced-motion: reduce\)/);
  assert.match(style, /\.quickCard:focus-visible/);
  assert.match(style, /\.previewSwitch button:focus-visible/);
});
