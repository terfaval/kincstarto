import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createV2Session, reduceV2Session, viewV2Session } from "../src/features/yasuragi/lib/practice-v2-runtime.ts";
import { YASURAGI_V2_UX_DEMO } from "../src/features/yasuragi/lib/practice-v2-ux-demo.ts";

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const player = read("src/features/yasuragi/components/YasuragiV2Player.tsx");
const css = read("src/features/yasuragi/styles/YasuragiV2Player.module.css");
const step = (state, event) => reduceV2Session(YASURAGI_V2_UX_DEMO, state, event);
const advance = (state, seconds) => {
  for (let i = 0; i < seconds; i++) state = step(state, { type: "tick", deltaMs: 1000 });
  return state;
};

test("UI-04: local player palette follows the host time theme, with legible headings and controls", () => {
  assert.match(css, /--ink: #153f43/);
  assert.match(css, /--paper: #faeddb/);
  assert.match(css, /:global\(:root\[data-time-theme="night"\]\) \.page/);
  assert.match(css, /@media \(prefers-color-scheme: dark\)[\s\S]*?:global\(:root:not\(\[data-time-theme\]\)\) \.page/);
  assert.match(css, /\.page :where\(h1,h2,h3,h4,h5\) \{ color: var\(--ink\)/);
  assert.match(css, /\.primaryButton \{[^}]*color: var\(--action-ink\)/);
  assert.match(css, /\.dialog \{[^}]*background: var\(--panel\)/);
  assert.doesNotMatch(css, /atmosphere-(day|night)\.webp/);
});

test("UI-04: arrival presents the real authored choices and never starts the clock itself", () => {
  assert.match(player, /styles\.arrivalEmblem/);
  assert.match(player, /YASURAGI · MEGÉRKEZÉS/);
  assert.match(player, /view\.options\.map\(option => optionCard\(option, view\.entryOptionId === option\.id/);
  assert.match(player, /disabled=\{!view\.canStart \|\| exitDialog\} onClick=\{startPractice\}/);
  assert.match(player, /function startPractice\(\) \{[\s\S]*?if \(!view\.canStart \|\| exitDialog\) return;[\s\S]*?resumeAttention\(next, true\);[\s\S]*?send\(\{ type: "start" \}\);/);
  assert.match(player, /styles\.optionSelected/);
  const initial = createV2Session(YASURAGI_V2_UX_DEMO);
  assert.equal(advance(initial, 10), initial);
  assert.equal(step(initial, { type: "start" }), initial);
  const picked = step(initial, { type: "pick_entry", optionId: "seated" });
  assert.equal(picked.elapsedMs, 0);
  assert.equal(step(picked, { type: "start" }).elapsedMs, 0);
});

test("UI-04: right-footer finish is stable, disabled while paused, and uses the existing safe exit", () => {
  const slot = player.match(/const finishSlot = ([^;]+);/)?.[1] ?? "";
  assert.match(slot, /view\.phase === "active"/);
  assert.match(slot, /view\.phase === "exit"/);
  assert.match(slot, /node\.timing\.mode === "self_paced"/);
  assert.doesNotMatch(slot, /canFinish|paused|info|exitDialog/);
  assert.match(player, /const canFinishNow = \(view\.canFinish \|\| \(view\.canAdvanceExitStep && stepImagesReady\)\) && !info && !exitDialog/);
  assert.match(player, /finishSlot && <button type="button" className=\{styles\.finishButton\} disabled=\{!canFinishNow\} onClick=\{finishUnitOrStep\}/);
  assert.match(css, /\.footerRight \{[^}]*justify-content: flex-end/);
  assert.doesNotMatch(css, /\.centerFinishButton|\.sceneCenterFinish/);
  let state = step(createV2Session(YASURAGI_V2_UX_DEMO), { type: "pick_entry", optionId: "seated" });
  state = advance(step(state, { type: "start" }), 20);
  assert.equal(state.nodeId, "movement");
  assert.equal(viewV2Session(YASURAGI_V2_UX_DEMO, state).canFinish, true);
  const paused = step(state, { type: "pause", reason: "manual" });
  assert.equal(viewV2Session(YASURAGI_V2_UX_DEMO, paused).canFinish, false);
  assert.equal(step(paused, { type: "finish" }), paused);
  const exit = step(step(paused, { type: "resume", reason: "manual" }), { type: "finish" });
  assert.equal(exit.phase, "exit");
  assert.equal(advance(exit, 11).phase, "exit");
  assert.equal(advance(exit, 12).nodeId, "transition_sample");
});

test("UI-04: Kaori and Tamayura are optional links only after natural completion", () => {
  const end = player.slice(player.indexOf('{isEnd ? <section'), player.indexOf(' : view.phase === "prestart"'));
  assert.match(end, /view\.phase === "completed" && !miniWindow && <section className=\{styles\.afterPractice\}/);
  assert.equal((player.match(/href="\/kaori"/g) || []).length, 1);
  assert.equal((player.match(/href="\/tamayura"/g) || []).length, 1);
  assert.match(end, /href="\/kaori" prefetch=\{false\}/);
  assert.match(end, /href="\/tamayura" prefetch=\{false\}/);
  assert.doesNotMatch(end, /elapsedSec|styles\.footer|type: "start"/);
  assert.match(player, /!isEnd && <button[^>]*ref=\{exitTriggerRef\}/);
  assert.match(player, /endHeadingRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(player, /send\(\{ type: "confirm_exit" \}\);[\s\S]*?router\.replace\(ADMIN_RETURN\)/);
  let state = step(createV2Session(YASURAGI_V2_UX_DEMO), { type: "pause", reason: "exit_confirm" });
  assert.equal(step(state, { type: "confirm_exit" }).phase, "aborted");
  state = step(createV2Session(YASURAGI_V2_UX_DEMO), { type: "pick_entry", optionId: "seated" });
  state = advance(step(state, { type: "start" }), 20);
  state = step(state, { type: "finish" });
  state = advance(state, 12 + 12 + 25 + 12);
  assert.equal(state.phase, "completed");
});

test("UI-04: modal and mobile layouts keep controls separate and private routes unchanged", () => {
  assert.match(player, /<footer className=\{styles\.footer\} inert=\{exitDialog\}>/);
  assert.match(css, /@media \(max-width: 780px\)[\s\S]*?\.afterLinks \{ grid-template-columns: 1fr/);
  assert.match(css, /grid-template-areas: "time phase" "controls finish"/);
  assert.match(css, /orientation: landscape/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  const real = read("src/app/admin/yasuragi/practices/v2/preview/[draftId]/page.tsx");
  assert.match(real, /await isAdminRequest\(\)/);
  assert.match(real, /report\.previewImagesAvailable/);
  assert.doesNotMatch(real, /layoutStudy/);
  const demo = read("src/app/admin/yasuragi/practices/v2/demo/page.tsx");
  assert.match(demo, /process\.env\.NODE_ENV === "production"\) notFound\(\)/);
  assert.match(demo, /mode="private-preview"/);
  assert.doesNotMatch(demo, /layoutStudy/);
});
