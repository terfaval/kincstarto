import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../src/features/yasuragi/styles/YasuragiCatalogue.module.css", import.meta.url), "utf8");

test("UI-02f/4: desktop hero painting bleeds to the top and right edge of the opening", () => {
  const heroRule = css.match(/\.hero\s*\{[^}]+\}/)?.[0] ?? "";
  const sceneRule = css.match(/\.heroScene\s*\{[^}]+\}/)?.[0] ?? "";
  assert.match(heroRule, /--hero-bleed:/);
  assert.match(heroRule, /margin-top:\s*0/);
  assert.match(heroRule, /margin-right:\s*calc\(var\(--hero-bleed\) \* -1\)/);
  assert.match(sceneRule, /top:\s*0/);
  assert.match(sceneRule, /right:\s*0/);
  assert.match(sceneRule, /border-radius:\s*0/);
});

test("UI-02f/4: mobile hero keeps the contained stacked layout", () => {
  const mobile = css.match(/@media \(max-width: 740px\) \{[\s\S]*?\n\}/)?.[0] ?? "";
  assert.match(mobile, /\.hero \{[^}]*margin-right:\s*0/);
  assert.match(mobile, /\.heroScene \{[^}]*aspect-ratio:\s*16 \/ 9/);
  assert.match(mobile, /border-radius:\s*12px/);
});
