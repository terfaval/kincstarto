import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createV2Session, reduceV2Session, viewV2Session } from "../src/features/yasuragi/lib/practice-v2-runtime.ts";
import { YASURAGI_V2_UX_DEMO as script } from "../src/features/yasuragi/lib/practice-v2-ux-demo.ts";
const read = p => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const player = read("src/features/yasuragi/components/YasuragiV2Player.tsx");
const css = read("src/features/yasuragi/styles/YasuragiV2Player.module.css");

test("UI-04c: right footer is the only finish action, present even when inactive", () => {
  const footer = player.slice(player.indexOf('<footer className={styles.footer}'));
  assert.match(footer, /styles\.footerRight[\s\S]*?finishSlot && <button[^>]*disabled=\{!canFinishNow\}/);
  assert.doesNotMatch(player, /finishPlacement|centerFinishButton|layoutStudy/);
  assert.match(css, /\.footerRight \{[^}]*justify-content: flex-end/);
  assert.match(css, /\.footer \.finishButton:disabled, \.primaryButton:disabled/);
  assert.match(css, /\.footer \.finishButton:active:not\(:disabled\)/);
  let s = createV2Session(script);
  s = reduceV2Session(script,s,{type:"pick_entry",optionId:"seated"});
  s = reduceV2Session(script,s,{type:"start"});
  assert.equal(viewV2Session(script,s).canFinish,false);
  for(let i=0;i<20;i++) s=reduceV2Session(script,s,{type:"tick",deltaMs:1000});
  assert.equal(viewV2Session(script,s).canFinish,true);
  const p=reduceV2Session(script,s,{type:"pause",reason:"manual"});
  assert.equal(viewV2Session(script,p).canFinish,false);
  assert.equal(reduceV2Session(script,p,{type:"finish"}),p);
  const exit=reduceV2Session(script,s,{type:"finish"});
  assert.equal(exit.phase,"exit");
  assert.equal(viewV2Session(script,exit).canFinish,false);
});

test("UI-04c: artwork precedes tip copy in a two-column body, equipment remains non-pausing", () => {
  assert.match(player,/styles\.tipBody[\s\S]*?styles\.tipArtwork[\s\S]*?styles\.tipCopy[\s\S]*?equipment\.tip/);
  assert.match(css,/\.tipBody \{ display: grid; grid-template-columns: minmax\(0,110px\) minmax\(0,1fr\)/);
  assert.match(player,/ESZKÖZTIPP · NEM ÁLLÍTJA MEG AZ ÓRÁT/);
  assert.match(player,/onClick=\{\(\) => setEquipment\(current => current \? null : visibleEquipment\[0\]\)\}/);
});

test("UI-04c: larger choice artwork uses bounded desktop, mobile and landscape sizes", () => {
  assert.match(css,/\.decisionChoiceStage \.option img \{ height: clamp\(82px,30dvh,250px\)/);
  assert.match(css,/\.flankedArrival \.option img \{ height: clamp\(90px,35dvh,310px\)/);
  assert.match(css,/\.decisionScene \.textStage \{ grid-row: 1/);
  assert.match(css,/\.decisionScene \.visualStage \{ grid-row: 2/);
  assert.match(css,/grid-template-areas: "time phase" "controls finish"/);
  assert.match(css,/\.footer \.finishButton \{ grid-area: finish; justify-self: end/);
});
