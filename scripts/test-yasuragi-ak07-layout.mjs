import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("src/features/yasuragi/styles/YasuragiV2Player.module.css");
const player = read("src/features/yasuragi/components/YasuragiV2Player.tsx");
const rules = selector => css.split("\n").filter(line => line.trimStart().startsWith(`${selector} {`));

test("AK07/1: question and default notice cannot shrink or occupy the same fixed fraction", () => {
  assert.match(css, /\.textStage > :is\(\.eyebrow, h2, \.primaryText, \.decisionDefault\)\s*\{[^}]*flex-shrink: 0/);
  assert.match(css, /\.decisionScene \{ grid-template-columns: minmax\(0,1fr\); grid-template-rows: max-content max-content/);
  for (const rule of rules(".compactPlayer .decisionScene")) assert.match(rule, /max-content max-content/);
  assert.doesNotMatch(css, /\.decisionScene \{[^}]*grid-template-rows:\s*minmax\(0,\.[0-9]+fr\)/);
  assert.match(css, /\.decisionScene \{\s*align-content: safe center;\s*overflow-y: auto/);
  assert.match(css, /\.decisionScene \.textStage, \.decisionScene \.visualStage, \.decisionChoiceStage \{\s*max-height: none;\s*overflow: visible/);
  assert.match(css, /\.primaryText \{ max-width: min\(670px,100%\)/);
  assert.match(player, /id=\{view\.phase === "decision" \? "yasuragi-decision-question"/);
  assert.match(player, /styles\.decisionDefault/);
});

test("AK07/1: stacked short guidance reserves intrinsic copy height; extreme content scrolls in the scene", () => {
  assert.match(css, /\.compactPlayer \.playerScene \{[^}]*grid-template-rows: minmax\(104px,1fr\) max-content/);
  assert.match(css, /\.transition \{ grid-template-columns: minmax\(0,1fr\); grid-template-rows: minmax\(104px,1fr\) max-content/);
  assert.match(css, /\.playerScene \{ grid-template-columns: minmax\(0,1fr\); grid-template-rows: minmax\(104px,1fr\) max-content/);
  assert.match(css, /\.transition,\s*\.compactPlayer \.playerScene:not\(\.decisionScene\):not\(\.compactInfoScene\) \{\s*overflow-y: auto/);
  assert.match(css, /\.transition \.textStage,\s*\.compactPlayer \.playerScene:not\(\.decisionScene\):not\(\.compactInfoScene\) \.textStage \{\s*max-height: none;\s*overflow: visible/);
  assert.doesNotMatch(css, /\.compactPlayer \.playerScene \{[^}]*1\.35fr/);
  assert.doesNotMatch(css, /\.primaryText[^{}]*\{[^}]*line-clamp/);
});

test("AK07/1: variation names wrap, variant rail has room, and landscape still has one row", () => {
  assert.match(css, /\.compactPlayer \.variantCard > span \{[^}]*overflow-wrap: anywhere/);
  assert.doesNotMatch(css, /\.compactPlayer \.variantCard > span \{[^}]*text-overflow: ellipsis/);
  assert.match(css, /\.compactPlayer \.playerScene:not\(\.decisionScene\):not\(\.compactInfoScene\):has\(\.holdVariants\) \{\s*grid-template-rows: minmax\(166px,1fr\) max-content/);
  assert.match(css, /\.compactPlayer \.playerScene:not\(\.transition\):not\(\.decisionScene\):not\(\.compactInfoScene\):has\(\.holdVariants\) \{ grid-template-rows: minmax\(166px,1fr\);/);
  assert.match(css, /\.playerScene:not\(\.transition\):not\(\.decisionScene\):not\(\.compactInfoScene\):has\(\.holdVariants\) \{ grid-template-rows: minmax\(190px,1fr\);/);
});

test("AK07/1: keyboard-reachable readers reset only at instruction/view identity changes", () => {
  assert.match(player, /ref=\{sceneRef\} tabIndex=\{0\}/);
  assert.match(player, /ref=\{textStageRef\} tabIndex=\{0\}/);
  assert.match(css, /\.playerScene:focus-visible, \.textStage:focus-visible \{[^}]*outline-offset: -2px/);
  const effect = player.slice(player.indexOf("// An overflowing reader"), player.indexOf("// Completion is a separate"));
  assert.match(effect, /if \(info\) return/);
  assert.match(effect, /sceneRef\.current\.scrollTop = 0/);
  assert.match(effect, /textStageRef\.current\.scrollTop = 0/);
  assert.match(effect, /\[view\.nodeId, view\.phase, view\.text\?\.kind, view\.text\?\.cueId, view\.text\?\.followupId, view\.exitStep\?\.id, mini, miniWindow, info\]/);
  assert.doesNotMatch(effect, /elapsed|localMs|setSession|send\(/);
});

test("AK07/1: preserve the independent compact information reader and fixed viewport footer", () => {
  assert.match(css, /\.compactPlayer \.playerScene\.compactInfoScene \{[^}]*grid-template-rows: minmax\(0,1fr\)/);
  assert.match(css, /\.compactPlayer \.compactInfoScene \[role="tabpanel"\] \{[^}]*overflow-y: auto/);
  assert.match(css, /grid-template-rows: var\(--chrome\) minmax\(0,1fr\) auto/);
  assert.match(css, /\.compactPlayer \.footer \{[^}]*grid-template-areas: "time controls right"/);
  assert.match(player, /view\.text\.text\.mini : view\.text\.text\.full/);
  assert.equal((player.match(/createV2Session\(script\)/g) ?? []).length, 1);
  assert.equal((player.match(/\.setInterval\(/g) ?? []).length, 1);
  assert.equal((player.match(/createPortal\(player, miniWindow\.mount\)/g) ?? []).length, 1);
});
