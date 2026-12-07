import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createV2Session, reduceV2Session } from "../src/features/yasuragi/lib/practice-v2-runtime.ts";
import { advanceBrowserClock } from "../src/features/yasuragi/lib/practice-v2-browser-clock.ts";
import { YASURAGI_V2_UX_DEMO as script } from "../src/features/yasuragi/lib/practice-v2-ux-demo.ts";
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const player = read("src/features/yasuragi/components/YasuragiV2Player.tsx");
const css = read("src/features/yasuragi/styles/YasuragiV2Player.module.css");
const image = read("src/features/yasuragi/components/YasuragiEquipmentImage.tsx");
const gallery = read("src/features/yasuragi/components/YasuragiEquipmentGallery.tsx");
const step = (s, e) => reduceV2Session(script, s, e);
const running = () => step(step(createV2Session(script), {type:"pick_entry",optionId:"seated"}), {type:"start"});
test("UI-04b: live background callbacks advance; manual and info pauses still freeze", () => {
  const s = running();
  const live = advanceBrowserClock(script,s,1450);
  assert.equal(live.elapsedMs,1450);
  assert.deepEqual(live.pauseReasons,[]);
  for (const reason of ["manual","pose_info","exit_confirm"]) {
    const paused = step(live,{type:"pause",reason});
    assert.equal(advanceBrowserClock(script,paused,1000),paused);
    assert.equal(advanceBrowserClock(script,paused,5000),paused);
  }
  assert.equal(advanceBrowserClock(script,createV2Session(script),1000).elapsedMs,0);
  assert.doesNotMatch(player,/visibilitychange|document\.hidden/);
});
test("UI-04b: suspension never replays missed time, and live chunks stop at the phase boundary", () => {
  let s = running();
  for(let i=0;i<19;i++) s=advanceBrowserClock(script,s,1000);
  const suspended=advanceBrowserClock(script,s,60000);
  assert.equal(suspended.elapsedMs,s.elapsedMs);
  assert.deepEqual(suspended.pauseReasons,["background"]);
  assert.equal(advanceBrowserClock(script,suspended,1000),suspended);
  s=advanceBrowserClock(script,s,1900);
  assert.equal(s.nodeId,"movement"); assert.equal(s.localMs,0);
  s=step(s,{type:"finish"});
  for(let i=0;i<11;i++) s=advanceBrowserClock(script,s,1000);
  assert.equal(s.phase,"exit");
  s=advanceBrowserClock(script,s,1600);
  assert.equal(s.nodeId,"transition_sample"); assert.equal(s.localMs,0);
});
test("UI-04b / UI-04c: viewport stays bounded with a responsive right footer",()=>{
  assert.match(css,/height: 100dvh/);
  assert.match(css,/grid-template-rows: var\(--chrome\) minmax\(0,1fr\) auto/);
  assert.match(css,/grid-template-areas: "time controls right"/);
  assert.match(css,/grid-template-areas: "time phase" "controls finish"/);
  assert.match(player,/aria-label=\{view\.exitStep \? [^}]*: "Tovább a saját ritmusú egységből, biztonságos átvezetés"\}>Tovább/);
  assert.match(css,/mask-image: url\('\/symbols\/mon-yasuragi-ink\.svg'\),url\('\/symbols\/mon-yasuragi-accent\.svg'\)/);
});
test("UI-04b: two arrival choices flank the full copy; decision copy is above images",()=>{
  assert.match(player,/view\.options\.length === 2 \? styles\.flankedArrival/);
  assert.match(player,/aria-labelledby="yasuragi-arrival-question"/);
  assert.match(css,/\.flankedArrival \.option:first-child \{ grid-column: 1/);
  assert.match(css,/\.flankedArrival \.option:last-child \{ grid-column: 3/);
  assert.match(css,/\.decisionScene \.textStage \{ grid-row: 1/);
  assert.match(css,/\.decisionScene \.visualStage \{ grid-row: 2/);
});
test("UI-04b: shared equipment media and left pose tools do not change authored names or tips",()=>{
  assert.match(player,/styles\.poseTools[\s\S]*?styles\.poseOrder[\s\S]*?styles\.poseInfo/);
  assert.match(player,/<figcaption className=\{view\.exitStep \? styles\.exitPoseCaption : styles\.srOnly\}/);
  assert.match(player,/alt=\{pose\.name\}/);
  assert.match(css,/\.poseTools \{[^}]*left: 0/);
  assert.match(player,/<YasuragiEquipmentImage label=\{equipment\.catalogKey\}/);
  assert.match(player,/<YasuragiEquipmentImage label=\{visibleEquipment\[0\]\.catalogKey\}/);
  assert.match(gallery,/<YasuragiEquipmentImage label=\{label\}/);
  assert.match(image,/ALLOWED_PROPS\.includes\(label\)/);
  assert.match(image,/\/yogi\/props\/\$\{propLabelToSlug\(label\)\}\.png/);
  assert.match(image,/onError=\{\(\) => setFailedPath\(path\)\}/);
  assert.match(image,/Object\.hasOwn\(shapes,label\)/);
});
