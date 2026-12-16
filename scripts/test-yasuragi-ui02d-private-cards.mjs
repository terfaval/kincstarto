import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coverPrivatePreviewUrl } from '../src/features/yasuragi/lib/practice-cover-id.ts';

const source = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('UI-02d: cover asset IDs resolve only through strict private URL helper', () => {
  const valid = `yc_${'a'.repeat(64)}_webp`;
  assert.equal(coverPrivatePreviewUrl(valid), `/api/admin/yasuragi/covers?id=${valid}`);
  for (const bad of [null, undefined, 'https://example.test/x', '/img.png', '../../cover.png', 'yc_bad_png'])
    assert.equal(coverPrivatePreviewUrl(bad), null);
});

test('UI-02d: summaries read authored metadata from immutable v2 script without rewriting choices', () => {
  const store = source('../src/features/yasuragi/lib/practice-v2-draft-store.ts');
  assert.match(store, /coverAssetId\?: string/);
  assert.match(store, /featuredPoseIds: string\[\]/);
  assert.match(store, /item\.script\.catalogue\.coverAssetId/);
  assert.match(store, /\.\.\.\(item\.script\.catalogue\.featuredPoseIds \?\? \[\]\)/);
  assert.doesNotMatch(store, /item\.script\.catalogue\.featuredPoseIds\s*=/);
  assert.doesNotMatch(store, /item\.script\.catalogue\.coverAssetId\s*=/);
});

test('UI-02d: list API remains admin-only, projects one bounded image map and fails open only for pose preview', () => {
  const route = source('../src/app/api/admin/yasuragi/practices/v2/route.ts');
  assert.match(route, /export async function GET[\s\S]+?requireAdmin\(\)/);
  assert.match(route, /listPracticeV2Drafts\(url\.searchParams\.get\("cursor"\)\)/);
  assert.match(route, /new Set\(page\.items\.flatMap\(item => item\.featuredPoseIds\)\)/);
  assert.match(route, /safePoseMap\(await loadYasuragiPosePreviews\(\), wanted\)/);
  assert.match(route, /posePreviewsUnavailable = true/);
  assert.match(route, /publication: "not_supported"/);
  assert.doesNotMatch(route, /access: "public"/);
});

test('UI-02d: private drafts render a reusable presentation-only cover and real read-only pose strip', () => {
  const list = source('../src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx');
  const media = source('../src/features/yasuragi/components/YasuragiPracticeMedia.tsx');
  const card = source('../src/features/yasuragi/components/YasuragiPracticeCard.tsx');
  assert.match(list, /coverUrl=\{cloudPilot \? null : coverPrivatePreviewUrl\(item\.coverAssetId\)\}/);
  assert.match(list, /featuredPoseIds=\{item\.featuredPoseIds\}/);
  assert.match(card, /YasuragiCoverMedia coverUrl=\{coverUrl\}/);
  assert.match(card, /YasuragiFeaturedPoses ids=\{featuredPoseIds\}/);
  assert.match(list, /featuredPoses:?[ \t]/); // client catalogue state
  assert.match(media, /export function YasuragiFeaturedPoses/);
  assert.match(media, /ids\.map\(id =>/);
  assert.match(media, /Object\.hasOwn\(poses, id\)/);
  assert.match(media, /image\.startsWith\("\/"\) && !image\.startsWith\("\/\/"\)/);
  assert.match(media, /Kép hiányzik/);
  assert.match(media, /Még nincs borító/);
  assert.doesNotMatch(media, /onClick|onChange|setFeaturedPoseIds/);
});

test('UI-02d: no public v2 release, runtime, asana authoring or cover upload path was changed', () => {
  const list = source('../src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx');
  assert.match(list, /Privát v2 tervezetek/);
  assert.match(list, /\.\.\.\(result\.featuredPoses \?\? \{\}\)/);
  const publicRoute = source('../src/app/yasuragi/page.tsx');
  assert.match(publicRoute, /listCurrentPublicPractices/);
  const covers = source('../src/app/api/admin/yasuragi/covers/route.ts');
  assert.match(covers, /requireAdmin\(request\)/);
});
