import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const card = read('src/features/yasuragi/components/YasuragiPracticeCard.tsx');
const media = read('src/features/yasuragi/components/YasuragiPracticeMedia.tsx');
const catalogue = read('src/features/yasuragi/components/YasuragiCatalogue.tsx');
const admin = read('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx');
const publicRoute = read('src/app/yasuragi/page.tsx');
const adminRoute = read('src/app/api/admin/yasuragi/practices/v2/route.ts');
const cardCss = read('src/features/yasuragi/styles/YasuragiPracticeCard.module.css');
const mediaCss = read('src/features/yasuragi/styles/YasuragiPracticeMedia.module.css');

test('UI-02e: public selector and protected draft list render exactly one shared card component', () => {
  assert.match(catalogue, /<YasuragiPracticeCard title=\{practice\.title\}/);
  assert.match(catalogue, /mode="public" accent=\{visualVariant\(practice\.practiceId\)\}/);
  assert.match(admin, /<YasuragiPracticeCard key=\{group\.practiceId\}/);
  assert.match(admin, /mode="private" title=\{item\.title\}/);
  assert.match(card, /YasuragiCoverMedia coverUrl=\{coverUrl\}/);
  assert.match(card, /YasuragiFeaturedPoses ids=\{featuredPoseIds\}/);
  assert.match(card, /featuredPoseIds !== undefined/);
});

test('UI-02e: public v1 receives neither private cover URL nor invented pose list', () => {
  assert.match(publicRoute, /listCurrentPublicPractices\(/);
  assert.doesNotMatch(publicRoute, /listPracticeV2Drafts|readV2PracticeDraft|\/api\/admin\/yasuragi/);
  assert.doesNotMatch(catalogue, /coverPrivatePreviewUrl|featuredPoseIds=|\/api\/admin\/yasuragi/);
  assert.match(catalogue, /preview \? <span className=\{styles\.previewCardAction\}/);
  assert.match(catalogue, /Szemléltető minta/);
  assert.match(card, /decorative=\{!coverUrl && mode === "public"\}/);
  assert.match(mediaCss, /Not generated art and not a substitute for Cover Studio assets/);
});

test('UI-02e: v2 metadata comes only from authoring and private admin boundary', () => {
  assert.match(admin, /coverUrl=\{cloudPilot \? null : coverPrivatePreviewUrl\(item\.coverAssetId\)\}/);
  assert.match(admin, /featuredPoseIds=\{item\.featuredPoseIds\} poses=\{featuredPoses\}/);
  assert.match(adminRoute, /requireAdmin\(\)/);
  assert.match(card, /mode: "public" \| "private"/);
  assert.doesNotMatch(card, /fetch\(|POST|upload|publish|setFeaturedPoseIds|\/api\//);
  assert.doesNotMatch(media, /setFeaturedPoseIds|setCoverAssetId|handleUpload/);
});

test('UI-02e: missing images fail honestly, responsive card stays keyboard-friendly', () => {
  assert.match(media, /Borító nem elérhető/);
  assert.match(media, /Még nincs borító/);
  assert.match(media, /Kép hiányzik/);
  assert.match(media, /Object\.hasOwn\(poses, id\)/);
  assert.match(cardCss, /@media \(max-width:420px\)/);
  assert.match(cardCss, /min-width:0/);
  assert.match(card, /actions: ReactNode/);
  assert.match(catalogue, /<Link href=\{`\/yasuragi\/\$\{encodeURIComponent\(practice\.practiceId\)\}`\}/);
  assert.doesNotMatch(card, /<button|<Link/);
});
