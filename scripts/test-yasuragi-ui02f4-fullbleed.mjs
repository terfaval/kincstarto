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

test("P05: each card uses gated pose media and desktop shortcuts overlap", () => {
 const page = read("src/app/yasuragi/page.tsx");
 const ui = read("src/features/yasuragi/components/YasuragiCatalogue.tsx");
 const media = read("src/features/yasuragi/components/YasuragiPracticeMedia.tsx");
 const css = read("src/features/yasuragi/styles/YasuragiCatalogue.module.css");
 assert.match(page, /practices\.slice\(start, start \+ 6\)/);
 assert.match(ui, /coverPose=\{practice.heroPose\}/);
 assert.match(media, /failedPose !== poseUrl/);
 assert.match(css, /margin-top: -42px/);
});
