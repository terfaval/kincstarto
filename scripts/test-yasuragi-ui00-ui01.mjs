import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { phaseAt, foldSearch, filterPractices, orderPublicPractices, durationMatches } from "../src/features/yasuragi/lib/catalogue-ui.ts";

const sample = [
  { practiceId: "one", title: "Reggeli ébredés", durationSec: 600 },
  { practiceId: "two", title: "Kényelmes ülés", durationSec: 1320 },
  { practiceId: "three", title: "Átmozgatás", durationSec: 2400 },
];

test("Hungarian accent-insensitive search preserves the published dataset", () => {
  assert.equal(foldSearch(" KÉNYELMES "), "kenyelmes");
  assert.deepEqual(filterPractices(sample, "ebredes", "all").map(p => p.practiceId), ["one"]);
  assert.deepEqual(filterPractices(sample, "atmoz", "all").map(p => p.practiceId), ["three"]);
  assert.equal(sample.length, 3);
});
test("duration filters have exact, nonoverlapping boundaries", () => {
  assert.equal(durationMatches(900, "short"), true);
  assert.equal(durationMatches(901, "short"), false);
  assert.equal(durationMatches(901, "medium"), true);
  assert.equal(durationMatches(1800, "medium"), true);
  assert.equal(durationMatches(1801, "long"), true);
  assert.deepEqual(filterPractices(sample, "", "short").map(p => p.practiceId), ["one"]);
});
test("recommendation ordering is deterministic, uses duration only, and does not mutate", () => {
  const before = sample.map(p => p.practiceId);
  const a = orderPublicPractices(sample, "morning").map(p => p.practiceId);
  const b = orderPublicPractices(sample, "morning").map(p => p.practiceId);
  assert.deepEqual(a, b);
  assert.deepEqual(sample.map(p => p.practiceId), before);
  assert.equal(a.length, 3);
  assert.deepEqual([...a].sort(), [...before].sort());
});
test("Budapest timezone phase boundaries stable", () => {
  assert.equal(phaseAt(new Date("2026-07-14T05:30:00Z")), "morning");
  assert.equal(phaseAt(new Date("2026-07-14T13:00:00Z")), "day");
  assert.equal(phaseAt(new Date("2026-07-14T19:00:00Z")), "evening");
});
test("public page retains the guarded published-release read path", () => {
  const source = readFileSync(new URL("../src/app/yasuragi/page.tsx", import.meta.url), "utf8");
  assert.match(source, /listCurrentPublicPractices\(/);
  assert.doesNotMatch(source, /listPracticeDrafts|listV2Drafts|readPracticeDraft|readV2PracticeDraft/);
});
test("UI preview is behind server admin guard and never routes fixture to player", () => {
  const preview = readFileSync(new URL("../src/app/admin/yasuragi/ui-preview/page.tsx", import.meta.url), "utf8");
  const component = readFileSync(new URL("../src/features/yasuragi/components/YasuragiCatalogue.tsx", import.meta.url), "utf8");
  assert.match(preview, /if \(!\(await isAdminRequest\(\)\)\) redirect\("\/login"\)/);
  assert.match(preview, /preview\/>/);
  assert.match(component, /preview \? <span className=\{styles\.previewAction\}/);
  assert.match(component, /preview \? <span className=\{styles\.previewCardAction\}/);
});
