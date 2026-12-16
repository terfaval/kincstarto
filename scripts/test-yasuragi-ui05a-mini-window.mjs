import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { supportsMiniWindow, requestMiniWindow, mountMiniWindow } from "../src/features/yasuragi/lib/practice-v2-mini-window.ts";
import { createV2Session, reduceV2Session, viewV2Session } from "../src/features/yasuragi/lib/practice-v2-runtime.ts";
import { advanceBrowserClock } from "../src/features/yasuragi/lib/practice-v2-browser-clock.ts";
import { YASURAGI_V2_UX_DEMO as script } from "../src/features/yasuragi/lib/practice-v2-ux-demo.ts";
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const player = read("src/features/yasuragi/components/YasuragiV2Player.tsx");
const css = read("src/features/yasuragi/styles/YasuragiV2Player.module.css");

function fakeWindow() {
  const makeEl = tagName => ({ tagName, children: [], style: {}, attrs: new Map(), appendChild(el) { this.children.push(el); }, getAttribute(key) { return this.attrs.get(key) ?? null; }, setAttribute(key, value) { this.attrs.set(key,value); }, removeAttribute(key) { this.attrs.delete(key); } });
  const doc = { documentElement: makeEl("HTML"), head: makeEl("HEAD"), body: makeEl("BODY"), createElement: makeEl, baseURI: "http://localhost:3000/admin/yasuragi/practices/v2/demo", importNode: el => ({ ...el }), querySelectorAll: () => [{ tagName:"STYLE",textContent:".foo{}" },{tagName:"LINK",href:"http://localhost:3000/_next/style.css"}] };
  const events = new Map();
  const w = { document:doc, isSecureContext:true, closed:false, addEventListener(name,fn){events.set(name,fn);}, removeEventListener(name,fn){if(events.get(name)===fn) events.delete(name);}, close(){this.closed=true;events.get("pagehide")?.();}, events };
  w.top=w;
  return w;
}

test("UI-05a: support is capability based; an unsupported or denied request does not create a replacement session", async () => {
  const opener=fakeWindow();
  assert.equal(supportsMiniWindow(opener),false);
  await assert.rejects(requestMiniWindow(opener));
  const popup=fakeWindow(); let options;
  opener.documentPictureInPicture={requestWindow:async o=>{options=o;return popup;}};
  assert.equal(supportsMiniWindow(opener),true);
  assert.equal(await requestMiniWindow(opener),popup);
  assert.deepEqual(options,{width:420,height:390,disallowReturnToOpener:true});
  opener.isSecureContext=false;
  assert.equal(supportsMiniWindow(opener),false);
  opener.isSecureContext=true; opener.top=popup;
  assert.equal(supportsMiniWindow(opener),false);
  opener.top=opener;
  opener.documentPictureInPicture.requestWindow=async()=>{throw new Error("denied");};
  await assert.rejects(requestMiniWindow(opener),/denied/);
});

test("UI-05a: separate document gets relative media base, copied styles and live theme; native close and disposal clean up once", () => {
  const old=globalThis.MutationObserver;
  const observers=[];
  globalThis.MutationObserver=class {constructor(cb){this.cb=cb;this.disconnects=0;observers.push(this);} observe(el,opts){this.el=el;this.opts=opts;} disconnect(){this.disconnects++;}};
  try {
    const opener=fakeWindow(), popup=fakeWindow(); let closed=0;
    opener.document.documentElement.className="fonts";
    opener.document.body.className="bodyfont";
    opener.document.documentElement.setAttribute("data-time-theme","night");
    const host=mountMiniWindow(opener,popup,()=>closed++);
    assert.equal(host.window,popup);
    assert.equal(host.mount.id,"yasuragi-mini-root");
    assert.equal(popup.document.head.children[0].href,opener.document.baseURI);
    assert.equal(popup.document.head.children[2].href,"http://localhost:3000/_next/style.css");
    assert.equal(popup.document.documentElement.className,"fonts");
    assert.equal(popup.document.body.className,"bodyfont");
    assert.equal(popup.document.documentElement.getAttribute("data-time-theme"),"night");
    opener.document.documentElement.removeAttribute("data-time-theme"); observers[0].cb();
    assert.equal(popup.document.documentElement.getAttribute("data-time-theme"),null);
    popup.close(); host.dispose();
    assert.equal(closed,1); assert.equal(observers[0].disconnects,1); assert.equal(popup.events.size,0);
    const another=fakeWindow(); const second=mountMiniWindow(opener,another,()=>closed++);
    second.dispose(); second.dispose();
    assert.equal(closed,1); assert.equal(another.closed,true); assert.equal(observers[1].disconnects,1);
  } finally { if(old===undefined) delete globalThis.MutationObserver; else globalThis.MutationObserver=old; }
});

test("UI-05a: the portal moves one shared view, single reducer and single clock, keeping full copy preference",()=>{
  assert.equal((player.match(/createV2Session\(script\)/g)??[]).length,1);
  assert.equal((player.match(/\.setInterval\(/g)??[]).length,1);
  assert.match(player,/const clockWindow = miniWindow\?\.window \?\? window/);
  assert.match(player,/return \(\) => \{ if \(!clockWindow\.closed\) clockWindow\.clearInterval\(interval\)/);
  assert.match(player,/lastClockTick\.current \?\?= performance\.now\(\)/);
  assert.match(player,/if \(!miniWindow\) return player/);
  assert.equal((player.match(/createPortal\(player, miniWindow\.mount\)/g)??[]).length,1);
  assert.match(player,/const mini = shortGuidance \|\| miniWindow !== null/);
  assert.match(player,/view\.text\.text\.mini : view\.text\.text\.full/);
  assert.match(player,/ownerDocument\.addEventListener\("keydown", onDialogKeyDown\)/);
  assert.match(player,/miniHostRef\.current\?\.dispose\(\)/);
  assert.match(player,/if \(!mountedRef\.current\) \{ popup\.close\(\); return; \}/);
  assert.doesNotMatch(player,/localStorage|sessionStorage|indexedDB|window\.open\(/);
});

test("UI-05a: switching presentation requires no reducer action, and existing pause/exit/choice semantics remain intact",()=>{
  let s=createV2Session(script);
  s=reduceV2Session(script,s,{type:"pick_entry",optionId:"seated"});
  s=reduceV2Session(script,s,{type:"start"});
  for(let i=0;i<20;i++) s=advanceBrowserClock(script,s,1000);
  assert.equal(s.nodeId,"movement");
  const before=s;
  // The host changes, but the same session is passed to the next clock callback.
  s=advanceBrowserClock(script,s,1000);
  assert.equal(s.elapsedMs,before.elapsedMs+1000);
  s=reduceV2Session(script,s,{type:"pause",reason:"manual"});
  assert.equal(viewV2Session(script,s).canFinish,false);
  assert.equal(advanceBrowserClock(script,s,1000),s);
  s=reduceV2Session(script,s,{type:"resume",reason:"manual"});
  s=reduceV2Session(script,s,{type:"finish"});
  assert.equal(s.phase,"exit");
  assert.equal(viewV2Session(script,s).canFinish,false);
  for(let i=0;i<12;i++) s=advanceBrowserClock(script,s,1000);
  assert.equal(s.nodeId,"transition_sample");
  for(let i=0;i<37;i++) s=advanceBrowserClock(script,s,1000);
  assert.equal(s.phase,"decision");
  s=reduceV2Session(script,s,{type:"choose_option",optionId:"extra"});
  assert.equal(s.nodeId,"extra");
});

test("UI-05a: compact mode preserves access to multi-pose and decision views and reserves a single reachable footer",()=>{
  assert.match(css,/\.compactPlayer \{ --chrome: 48px/);
  assert.match(css,/\.compactPlayer \.decisionScene \{ grid-template-rows:/);
  assert.match(css,/\.compactPlayer \.footer \{[^}]*grid-template-areas: "time controls right"/);
  assert.match(css,/\.compactPlayer \.footer \.finishButton \{[^}]*min-width: 74px/);
  assert.match(css,/\.compactPlayer \.poseInfo, \.compactPlayer \.equipmentButton \{ min-width: 44px; min-height: 44px/);
  assert.match(player,/onClick=\{returnFromMini\}/);
  assert.match(player,/mode === "private-preview"/);
});
test("YAS-P1-01b: return focuses opener before closing PiP; failed focus keeps the same session",()=>{
  const returnBody=player.slice(player.indexOf('function returnFromMini()'),player.indexOf('async function openMiniWindow()'));
  assert.ok(returnBody.indexOf('window.focus()') < returnBody.indexOf('host.window.setTimeout('));
  assert.match(returnBody,/if \(document\.hidden\) \{[\s\S]*?setMiniNotice\([\s\S]*?return;/);
  assert.match(returnBody,/closeMiniWindow\(\)/);
  assert.doesNotMatch(returnBody,/startAttention|startSession|router\.replace|new V2AttentionAudio/);
  assert.match(player,/window\.addEventListener\("beforeunload", warn\)/);
  assert.match(player,/window\.removeEventListener\("beforeunload", warn\)/);
  assert.match(player,/miniPracticePathRef\.current/);
  assert.match(player,/attentionAudioRef\.current\?\.stop\(\);[\s\S]*?closeMiniWindow\(\);[\s\S]*?router\.replace\(returnHref\)/);
});
test("YAS-P1-01c: mini confirmation is a conditional, isolated image overlay",()=>{
  assert.match(player,/miniWindow && view\.exitStep && canFinishNow && <div className=\{styles\.exitOverlay\}>/);
  assert.match(player,/<button type="button" className=\{styles\.finishButton\} onClick=\{finishUnitOrStep\}>Tovább <span aria-hidden="true">→<\/span><\/button>/);
  assert.match(player,/view\.exitStep && !miniWindow && <button type="button" className=\{styles\.exitContinue\}/);
  assert.match(player,/view\.exitStep && \(!miniWindow \|\| stepImagesFailed \|\| !stepImagesReady\) && <p className=\{styles\.exitStepStatus\}/);
  assert.match(css,/\.exitOverlay \{[^}]*position: absolute;[^}]*z-index: 4;[^}]*pointer-events: none;/);
  assert.match(css,/\.exitOverlay \.finishButton \{[^}]*pointer-events: auto;/);
  assert.match(css,/\.compactPlayer \.guidedExitScene \.textStage \{[^}]*overflow: visible;/);
  assert.match(css,/\.compactPlayer \.guidedExitScene \{[^}]*grid-template-rows: minmax\(0,1fr\) max-content;/);
});
