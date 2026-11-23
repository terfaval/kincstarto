import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('UX03: the comparison controls exist only on the admin development demo', async () => {
  const demo = await read('src/app/admin/yasuragi/practices/v2/demo/page.tsx');
  const draft = await read('src/app/admin/yasuragi/practices/v2/preview/[draftId]/page.tsx');
  const player = await read('src/features/yasuragi/components/YasuragiV2Player.tsx');
  assert.match(demo, /await isAdminRequest\(\)/);
  assert.match(demo, /process\.env\.NODE_ENV === "production"\) notFound\(\)/);
  assert.match(demo, /mode="private-preview" layoutStudy/);
  assert.doesNotMatch(draft, /layoutStudy/);
  assert.match(player, /layoutStudy = false/);
  assert.match(player, /showCenterFinish = layoutStudy && finishPlacement === "center"/);
  assert.match(player, /aria-pressed=\{finishPlacement === "center"\}/);
});

test('UX03: both placements use one finish event, with a reserved central layout track', async () => {
  const player = await read('src/features/yasuragi/components/YasuragiV2Player.tsx');
  const css = await read('src/features/yasuragi/styles/YasuragiV2Player.module.css');
  assert.match(player, /showCenterFinish && <button type="button" className=\{styles\.centerFinishButton\} onClick=\{\(\) => send\(\{ type: "finish" \}\)\}/);
  assert.match(player, /!showCenterFinish && <button type="button" className=\{styles\.finishButton\} onClick=\{\(\) => send\(\{ type: "finish" \}\)\}/);
  assert.match(css, /\.sceneCenterFinish:not\(\.transition\) \{ grid-template-columns:/);
  assert.match(css, /\.centerFinishButton \{ grid-column: 2; grid-row: 1;/);
  assert.match(css, /\.transition\.sceneCenterFinish/);
});

test('UX03: exit confirmation is keyboard-modal and returns focus without resuming saved state', async () => {
  const player = await read('src/features/yasuragi/components/YasuragiV2Player.tsx');
  assert.match(player, /stayButtonRef\.current\?\.focus\(\)/);
  assert.match(player, /event\.key === "Escape"/);
  assert.match(player, /event\.key !== "Tab"/);
  assert.match(player, /aria-modal="true" aria-labelledby="yasuragi-exit-title"/);
  assert.match(player, /inert=\{exitDialog\}/);
  assert.match(player, /cancelV2Exit\(previous\)/);
  assert.match(player, /exitTriggerRef\.current\?\.focus\(\)/);
  assert.doesNotMatch(player, /localStorage|sessionStorage|publishPractice/);
});

test('UX03: pose knowledge tabs follow accessible keyboard pattern and restore focus', async () => {
  const player = await read('src/features/yasuragi/components/YasuragiV2Player.tsx');
  assert.match(player, /role="tablist"/);
  assert.match(player, /role="tabpanel" aria-labelledby=/);
  assert.match(player, /event\.key === "ArrowRight"/);
  assert.match(player, /event\.key === "ArrowLeft"/);
  assert.match(player, /infoTriggerRef\.current\?\.focus\(\)/);
  assert.match(player, /send\(\{ type: "pause", reason: "pose_info" \}\)/);
  assert.match(player, /send\(\{ type: "resume", reason: "pose_info" \}\)/);
});

test('UX03: responsive landscape, safe area, readable text and reduced motion stay explicit', async () => {
  const css = await read('src/features/yasuragi/styles/YasuragiV2Player.module.css');
  assert.match(css, /orientation: landscape/);
  assert.match(css, /min-width: 650px/);
  assert.match(css, /max-height: 520px/);
  assert.match(css, /env\(safe-area-inset-top\)/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /@media \(max-width: 420px\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /\.tabRow button .*min-height: 44px/);
});
