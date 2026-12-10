import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = p => readFile(new URL(`../${p}`, import.meta.url), 'utf8');

test('UX01: common Yasuragi Műhely navigation across versions', async () => {
  const nav = await read('src/features/yasuragi/components/YasuragiWorkshopNav.tsx');
  const v1 = await read('src/features/yasuragi/components/YasuragiPracticeAdmin.tsx');
  const v2 = await read('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx');
  assert.match(v1, /<YasuragiWorkshopNav format="v1"/);
  assert.match(v2, /<YasuragiWorkshopNav format="v2"/);
  assert.match(nav, /aria-current=\{format === "v2"/);
  assert.match(nav, /aria-current=\{format === "asanas"/);
  assert.match(nav, /aria-current=\{format === "equipment"/);
  assert.doesNotMatch(nav, /aria-current=\{format === "overview"/);
  const entry = await read('src/app/admin/yasuragi/workshop/page.tsx');
  assert.match(entry, /redirect\("\/admin\/yasuragi\/practices\/v2"\)/);
  assert.match(nav, /\/api\/admin\/yasuragi\/authoring-kit\/v2/);
  assert.doesNotMatch(nav, /V1 projektek|Authoring Kit \(v1\)|href="\/admin\/yogis-choice"/);
});

test('UX01 / UI-04c: Tovább has one stable right-footer slot', async () => {
  const player = await read('src/features/yasuragi/components/YasuragiV2Player.tsx');
  const css = await read('src/features/yasuragi/styles/YasuragiV2Player.module.css');
  const footer = player.indexOf('<footer className={styles.footer}');
  const finish = player.indexOf('className={styles.finishButton}');
  assert.ok(footer !== -1 && finish > footer);
  assert.match(player, /finishSlot && <button type="button" className=\{styles\.finishButton\} disabled=\{!canFinishNow\}/);
  assert.match(css, /\.footerRight \{[^}]*justify-content: flex-end/);
  assert.doesNotMatch(player, /styles\.(?:finishLayer|centerFinishButton|sceneCenterFinish)/);
  assert.doesNotMatch(css, /\.(?:finishLayer|centerFinishButton|sceneCenterFinish)/);
  assert.equal((player.match(/type: "finish"/g) ?? []).length, 1);
});

test('UX01: 44-pixel touch targets and private player boundary', async () => {
  const css = await read('src/features/yasuragi/styles/YasuragiV2Player.module.css');
  const navcss = await read('src/features/yasuragi/styles/YasuragiWorkshopNav.module.css');
  const route = await read('src/app/admin/yasuragi/practices/v2/preview/[draftId]/page.tsx');
  assert.match(css, /min-height: 44px; min-width: 44px/);
  assert.match(css, /max-width: 200px; min-height: 44px/);
  assert.match(css, /@media \(max-width: 420px\)/);
  assert.match(navcss, /@media \(max-width: 420px\)/);
  assert.match(route, /await isAdminRequest\(\)/);
  assert.match(route, /mode="private-preview"/);
});

test('UX01: the local-only admin demo has no write or publish paths', async () => {
  const route = await read('src/app/admin/yasuragi/practices/v2/demo/page.tsx');
  const demo = await read('src/features/yasuragi/lib/practice-v2-ux-demo.ts');
  const nav = await read('src/features/yasuragi/components/YasuragiWorkshopNav.tsx');
  assert.match(route, /await isAdminRequest\(\)/);
  assert.match(route, /process\.env\.NODE_ENV === "production"\) notFound\(\)/);
  assert.match(route, /mode="private-preview"/);
  assert.doesNotMatch(route, /readPracticeV2Draft|savePracticeV2Draft|publish|releaseStore|put\(/);
  assert.match(demo, /practiceId: "yasuragi_v2_ui_demo_only"/);
  assert.match(demo, /status: "draft"/);
  assert.match(nav, /Helyi v2 UI-próba/);
});

test('UX01: local fixture is valid under the real v2 validator', async () => {
  const { YASURAGI_V2_UX_DEMO } = await import('../src/features/yasuragi/lib/practice-v2-ux-demo.ts');
  const { inspectPracticeV2 } = await import('../src/features/yasuragi/lib/practice-v2-validator.ts');
  const { report } = inspectPracticeV2(YASURAGI_V2_UX_DEMO);
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  assert.ok(report.durationEstimate?.minSec >= 60);
  assert.ok(report.requiredPoseIds.includes('pose_cat_pose'));
  assert.ok(report.requiredPoseIds.includes('pose_cow_pose'));
  assert.equal(YASURAGI_V2_UX_DEMO.status, 'draft');
});
