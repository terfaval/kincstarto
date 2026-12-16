import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read = p => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
test("admin landing preserves auth, cloud gate and legacy prototype", () => {
 const page = read("src/app/admin/yasuragi/page.tsx");
 assert.ok(page.indexOf("await isAdminRequest()") < page.indexOf("<YasuragiV2DraftAdmin"));
 assert.match(page, /cloudDraftsRequired\(\) && !cloudDraftsEnabled\(\)/);
 assert.match(page, /<YasuragiPrototype/);
 assert.match(page, /catalogueLanding/);
});
test("admin landing shares catalogue styles and existing gated actions", () => {
 const ui = read("src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx");
 assert.match(ui, /catalogueStyles.hero/);
 assert.match(ui, /tryPractice\(featured\)/);
 assert.match(ui, /prepareLocalV2Trial/);
 assert.match(ui, /coverPose=\{catalogueLanding/);
 assert.match(ui, /compact=\{catalogueLanding\}/);
 assert.match(ui, /catalogueLanding \? catalogueStyles.cards/);
 assert.match(ui, /featuredPoseIds=\{catalogueLanding \? undefined/);
 assert.match(ui, /href="\/admin\/yasuragi\/workshop"/);
});
