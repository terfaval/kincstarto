import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createV2Session, reduceV2Session, viewV2Session } from "../src/features/yasuragi/lib/practice-v2-runtime.ts";
import { advanceBrowserClock } from "../src/features/yasuragi/lib/practice-v2-browser-clock.ts";
import { YASURAGI_V2_UX_DEMO } from "../src/features/yasuragi/lib/practice-v2-ux-demo.ts";
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const player = read("src/features/yasuragi/components/YasuragiV2Player.tsx");
const css = read("src/features/yasuragi/styles/YasuragiV2Player.module.css");
const host = read("src/features/yasuragi/lib/practice-v2-mini-window.ts");

test("UI-05b: mini information alone occupies the scene, with reachable tabs, return and scrollable full copy", () => {
  assert.match(player, /const miniInfoOpen = miniWindow !== null && info !== null && infoPaused/);
  assert.match(player, /miniInfoOpen \? styles\.compactInfoScene/);
  assert.match(css, /\.compactPlayer \.compactInfoScene \.visualStage \{ display: none; \}/);
  assert.match(css, /\.compactPlayer \.playerScene\.compactInfoScene \{[^}]*grid-template-rows: minmax\(0,1fr\)/);
  assert.match(css, /\.compactPlayer \.compactInfoScene \[role="tabpanel"\] \{[^}]*overflow-y: auto/);
  assert.match(css, /:not\(\.compactInfoScene\)/);
  assert.match(player, /key=\{miniWindow \? info\.tab : undefined\} id="yasuragi-info-panel"/);
  assert.match(player, /miniWindow \? "Vissza" : "✕"/);
  assert.match(player, /poses\[info\.poseId\]\?\.setup/);
  assert.match(player, /poses\[info\.poseId\]\.modifications\.map/);
  assert.match(player, /infoTriggerRef\.current\?\.focus\(\)/);
});

test("UI-05b: information pause does not advance, close preserves a pre-existing manual pause", () => {
  const script = YASURAGI_V2_UX_DEMO;
  const step = (s, event) => reduceV2Session(script, s, event);
  let s = step(createV2Session(script), { type: "pick_entry", optionId: "seated" });
  s = step(s, { type: "start" });
  s = step(s, { type: "pause", reason: "manual" });
  s = step(s, { type: "pause", reason: "pose_info" });
  assert.equal(advanceBrowserClock(script, s, 1000), s);
  s = step(s, { type: "resume", reason: "pose_info" });
  assert.equal(viewV2Session(script, s).paused, true);
  assert.equal(advanceBrowserClock(script, s, 1000), s);
  s = step(s, { type: "resume", reason: "manual" });
  assert.equal(viewV2Session(script, s).paused, false);
  assert.equal(advanceBrowserClock(script, s, 1000).elapsedMs, s.elapsedMs + 1000);
});

test("UI-05b: native X is not an abort; only one app return action, no extra X on compact header", () => {
  assert.match(host, /requestWindow\(\{ width: 420, height: 390, disallowReturnToOpener: true \}\)/);
  assert.match(host, /popup\.addEventListener\("pagehide", onPageHide/);
  assert.match(player, /!miniWindow && <X size=\{18\}/);
  assert.match(player, /miniWindow \? "Megszakítás" : "Kilépés"/);
  assert.match(player, /miniWindow && <button[^>]*onClick=\{returnFromMini\}/);
  assert.match(css, /\.compactPlayer \.topBar \.miniToggle \{[^}]*border: 0/);
  assert.match(player, /onClick=\{requestExit\}/);
});

test("UI-05b: only full natural completion offers Kaori and Tamayura; compact return remains available", () => {
  assert.match(player, /view\.phase === "completed" && !miniWindow && <section className=\{styles\.afterPractice\}/);
  assert.match(player, /returnFromMini\(\); router\.replace\(ADMIN_RETURN\)/);
  assert.equal((player.match(/href="\/kaori"/g) ?? []).length, 1);
  assert.equal((player.match(/href="\/tamayura"/g) ?? []).length, 1);
});

test("UI-05b: the full player opens mini only from its right footer, before the stable finish action", () => {
  const header = player.slice(player.indexOf("<header className={styles.topBar}"), player.indexOf("</header>"));
  const footer = player.slice(player.indexOf("<footer className={styles.footer}"), player.indexOf("</footer>"));
  assert.doesNotMatch(header, /onClick=\{openMiniWindow\}/);
  assert.match(footer, /styles\.footerRight[\s\S]*?!miniWindow && active && miniSupported[\s\S]*?onClick=\{openMiniWindow\}[\s\S]*?finishSlot && <button/);
  assert.match(footer, /disabled=\{miniOpening \|\| Boolean\(info\) \|\| exitDialog\}/);
  assert.match(css, /\.footer \.miniOpen \{[^}]*min-width: 44px; min-height: 44px/);
  assert.match(css, /\.footer:has\(\.miniOpen\) \{ grid-template-areas: "time right" "controls right"/);
  assert.equal((player.match(/onClick=\{openMiniWindow\}/g) ?? []).length, 1);
});
