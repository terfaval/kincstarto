import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { detailDuration, detailPreviewCanOpen, privateDetailFacts, formatPracticeDuration } from "../src/features/yasuragi/lib/practice-detail.ts";
import { inspectPracticeV2 } from "../src/features/yasuragi/lib/practice-v2-validator.ts";
import { YASURAGI_V2_UX_DEMO } from "../src/features/yasuragi/lib/practice-v2-ux-demo.ts";

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const base = "src/features/yasuragi/";
const priv = read("src/app/admin/yasuragi/practices/v2/detail/[draftId]/page.tsx");
const pub = read("src/app/yasuragi/[practiceId]/page.tsx");
const view = read(base + "components/YasuragiPracticeDetail.tsx");
const media = read(base + "components/YasuragiPracticeMedia.tsx");
const css = read(base + "styles/YasuragiPracticeDetail.module.css");
const mediaCss = read(base + "styles/YasuragiPracticeMedia.module.css");
const admin = read(base + "components/YasuragiV2DraftAdmin.tsx");

test("UI-03a: exact fixed durations and min/typical/max estimates are not confused", () => {
  assert.equal(formatPracticeDuration(61), "1 perc 1 mp");
  assert.equal(formatPracticeDuration(0), "0 mp");
  assert.deepEqual(detailDuration({ minSec: 900, typicalSec: 900, maxSec: 900 }), { label: "15 perc" });
  assert.equal(detailDuration({ minSec: 900, typicalSec: 1200, maxSec: 1500 }).label, "15–25 perc");
  const actual = detailDuration({ minSec: 91, typicalSec: 120, maxSec: 179 });
  assert.equal(actual.label, "1 perc 31 mp – 2 perc 59 mp");
  assert.match(actual.note, /2 perc/);
  assert.equal(detailDuration(null).label, "Időtartam nem ellenőrizhető");
});

test("UI-03a: v2 projection reads immutable authored facts, order and actual route estimate", () => {
  const script = structuredClone(YASURAGI_V2_UX_DEMO);
  script.catalogue = { ...script.catalogue, primaryTimeOfDay: "evening", secondaryTimes: ["late_evening", "morning"], focusTags: ["Figyelem", "Mobilitás"], equipmentKeys: ["takaró"] };
  const { report } = inspectPracticeV2(script);
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  const before = JSON.stringify(script);
  const projected = privateDetailFacts(script, report);
  assert.equal(projected.summary, script.catalogue.summaryShort);
  assert.equal(projected.title, script.title);
  assert.equal(projected.intensity, "Gyengéd");
  assert.deepEqual(projected.times, ["Este", "Késő este", "Reggel"]);
  assert.deepEqual(projected.focusTags, ["Figyelem", "Mobilitás"]);
  assert.deepEqual(projected.equipmentKeys, ["takaró"]);
  assert.deepEqual(projected.featuredPoseIds, []);
  assert.deepEqual(projected.allPoseIds, [...new Set([...report.requiredPoseIds, ...report.optionalPoseIds])]);
  assert.ok(projected.allPoseIds.length > 0);
  assert.equal(projected.prestartChoice, true);
  assert.deepEqual(projected.duration, detailDuration(report.durationEstimate));
  assert.ok(projected.flowNotes.some(s => s.includes("többféle útvonal")));
  assert.equal(JSON.stringify(script), before);
  // The projection preserves an authored selection exactly, never choosing substitutes.
  const selection = ["pose_cow_pose", "pose_easy_pose", "pose_cat_pose", "pose_childs_pose", "pose_tabletop_pose", "pose_mountain_pose"];
  const authored = { ...script, catalogue: { ...script.catalogue, featuredPoseIds: selection } };
  authored.nodes = authored.nodes.map(node => node.id === "seated_intro" ? { ...node, alternatives: ["pose_mountain_pose"] } : node);
  const authoredReport = inspectPracticeV2(authored).report;
  assert.equal(authoredReport.ok, true, JSON.stringify(authoredReport.errors));
  const ids = privateDetailFacts(authored, authoredReport).featuredPoseIds;
  assert.deepEqual(ids, selection);
  assert.notEqual(ids, selection);
});

test("UI-03a: preview opens only with validated required image inventory and known equipment", () => {
  const script = YASURAGI_V2_UX_DEMO;
  const baseReport = inspectPracticeV2(script).report;
  assert.equal(baseReport.ok, true);
  assert.equal(detailPreviewCanOpen(baseReport), false);
  const poses = Object.fromEntries(baseReport.requiredPoseIds.map(id => [id, { imageUrl: `/yogi-images/${id}.webp` }]));
  const ready = inspectPracticeV2(script, { poses, equipmentKeys: ["takaró"] }).report;
  assert.equal(detailPreviewCanOpen(ready), true);
  assert.equal(detailPreviewCanOpen({ ...ready, ok: false }), false);
  assert.equal(detailPreviewCanOpen(inspectPracticeV2(script, { poses: {}, equipmentKeys: ["takaró"] }).report), false);
  assert.equal(detailPreviewCanOpen(inspectPracticeV2(script, { poses, equipmentKeys: [] }).report), false);
});

test("UI-03a: private detail checks admin before read, resolves private media, and fails closed for playback", () => {
  assert.match(priv, /await isAdminRequest\(\)/);
  assert.ok(priv.indexOf("await isAdminRequest()") < priv.indexOf("await readPracticeV2Draft(draftId)"));
  assert.match(priv, /redirect\("\/login"\)/);
  assert.match(priv, /DRAFT_ID\.test\(draftId\)/);
  assert.match(priv, /robots: \{ index: false, follow: false \}/);
  assert.match(priv, /force-dynamic/);
  assert.match(priv, /revalidate = 0/);
  assert.match(priv, /coverPrivatePreviewUrl\(draft\.script\.catalogue\.coverAssetId\)/);
  assert.match(priv, /facts\.allPoseIds\.flatMap/);
  assert.match(priv, /Object\.hasOwn\(all, id\)/);
  assert.match(priv, /detailPreviewCanOpen\(report\)/);
  assert.match(priv, /startHref=\{canOpen \? `\/admin\/yasuragi\/practices\/v2\/preview\//);
  assert.doesNotMatch(priv, /savePractice|publishPractice|readCurrentPublicPractice|\/api\/admin\//);
});

test("UI-03a: public v1 detail stays on the guarded release; no draft media or invented metadata", () => {
  assert.match(pub, /PUBLICATION_ID\.test\(practiceId\)/);
  assert.match(pub, /await readCurrentPublicPractice\(practiceId\)/);
  assert.match(pub, /if \(!release\) notFound\(\)/);
  assert.match(pub, /mode="public"/);
  assert.match(pub, /startHref=\{`\/yasuragi\/\$\{encodeURIComponent\(practiceId\)\}\/play`\}/);
  assert.doesNotMatch(pub, /practice-v2-draft-store|readPracticeV2Draft|coverPrivatePreviewUrl|coverAssetId|featuredPoseIds|loadYasuragiPosePreviews/);
  assert.match(view, /coverUrl=\{privateData\?\.coverUrl \?\? null\}/);
  assert.match(view, /privateData && <>/);
});

test("UI-03a: real draft cards link to detail, not automatically to playback; missing cover and poses remain honest", () => {
  assert.match(admin, /href=\{`\/admin\/yasuragi\/practices\/v2\/detail\/\$\{encodeURIComponent\(item\.draftId\)\}`\}>Adatlap/);
  assert.match(view, /Privát adatlap-előnézet/);
  assert.match(view, /props\.startHref \? <Link/);
  assert.match(view, /aria-disabled="true"/);
  assert.match(view, /ids=\{privateData\.allPoseIds\}/);
  assert.match(view, /layout="detail"/);
  assert.match(view, /A tervezetben nincs megadott eszköz/);
  assert.match(media, /Még nincs borító/);
  assert.match(media, /Kép hiányzik/);
  assert.match(media, /failedImages\.has\(safeImage\)/);
  assert.doesNotMatch(view, /atmosphere-day|atmosphere-night|useEffect|fetch\(/);
});

test("UI-03a: local day/night ink, uncropped detail cover, and mobile grid keep card layout as default", () => {
  assert.match(css, /\.copy h1 \{[^}]*color: var\(--y-ink\)/);
  assert.match(css, /\.art \{[^}]*--y-cover-fit: contain/);
  assert.match(css, /@media \(max-width: 740px\)[\s\S]*?\.opening \{[^}]*grid-template-columns: minmax\(0,1fr\)/);
  assert.match(css, /@media \(max-width: 420px\)[\s\S]*?\.start \{[^}]*width: 100%/);
  assert.match(media, /layout = "strip"/);
  assert.match(mediaCss, /object-fit:var\(--y-cover-fit,cover\)/);
  assert.match(mediaCss, /\.poseGrid .poseName \{[^}]*max-height: none/);
  assert.match(mediaCss, /@media \(max-width: 350px\)[\s\S]*?\.poseGrid \{[^}]*repeat\(2,minmax\(0,1fr\)\)/);
});
