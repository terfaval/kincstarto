import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read = p => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
test("P04: authored cover and unframed pose, no ambient duplication", () => {
 const css = read("src/features/yasuragi/styles/YasuragiCatalogue.module.css");
 const ui = read("src/features/yasuragi/components/YasuragiCatalogue.tsx");
 assert.match(ui, /recommended\?\.coverUrl/);
 assert.match(ui, /recommended\?\.heroPose/);
 assert.match(ui, /src=\{pose.imageUrl\}/);
 assert.doesNotMatch(ui, /styles.heroCover/);
 assert.doesNotMatch(css, /background-image: var\(--y-brand-image\)/);
 assert.match(css, /\.heroPose[^}]*object-fit: contain/);
});
