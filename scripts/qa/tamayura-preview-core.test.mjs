import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { previewCases, getPreviewCase, previewAudioCatalogue } from '../../src/features/tamayura/lib/preview-cases.ts';
import { createPlayerViewStore, displayView, formatRemaining } from '../../src/features/tamayura/lib/player-view-store.ts';
import { definitionContentSha256, resolveValidatedSession, SESSION_SCHEMA } from '../../src/features/tamayura/lib/session-resolution-core.ts';
import { compileFreeSession } from '../../src/features/tamayura/lib/free-session-core.ts';
import { inspectPlaybackSemantics } from '../../src/features/tamayura/lib/playback-plan-core.ts';
import { createValidatedPlaybackMachine } from '../../src/features/tamayura/lib/player-machine.ts';
const fixture=n=>JSON.parse(readFileSync(new URL(`./fixtures/tamayura/${n}.test-only.json`,import.meta.url),'utf8'));
const source=p=>readFileSync(new URL(`../../${p}`,import.meta.url),'utf8');
const cat=previewAudioCatalogue();
const free=()=>compileFreeSession(getPreviewCase('free-silent').config);
function mockDriver(plan=free()) {
 const m=createValidatedPlaybackMachine(plan);let s=m.initialState(), now=0, listener=null, disposed=0, detached=0; const commands=[];
 return {driver:{view:()=>m.view(s),subscribe(fn){listener=fn;return()=>{detached++;};},command(action){commands.push(action);s=m.reduce(s,{...action,nowMs:now}).state;listener?.(m.view(s));},dispose(){disposed++;}},get commands(){return commands;},get disposed(){return disposed;},get detached(){return detached;},emit(view){listener?.(view);},tick(ms){now+=ms;s=m.reduce(s,{type:'tick',token:s.token,nowMs:now}).state;listener?.(m.view(s));}};
}
test('closed preview registry includes ten fixtures, no arbitrary path or shared mutable config',()=>{
 assert.equal(previewCases.length,21);assert.equal(new Set(previewCases.map(c=>c.id)).size,21);const fixtures=new Set(previewCases.map(c=>getPreviewCase(c.id)).filter(c=>c.kind==='authored').map(c=>c.fixture));assert.equal(fixtures.size,10);
 for(const id of ['../metta','__proto__','constructor','metta.test-only.json', ['metta'],null,undefined])assert.equal(getPreviewCase(id),null);
 getPreviewCase('metta').preferences.display='invalid';assert.equal(getPreviewCase('metta').preferences.display,'dual');
});
test('all 21 fixed preview cases resolve and independently validate in the core',async()=>{
 for(const {id} of previewCases){const c=getPreviewCase(id);let plan;
 if(c.kind==='authored'){const d=fixture(c.fixture),rev={revision:1,definitionSha256:await definitionContentSha256(d)};const r=resolveValidatedSession(d,{schema:SESSION_SCHEMA,meditationId:d.identity.id,meditationRevision:1,definitionSha256:rev.definitionSha256,preferences:c.preferences},rev,cat.cueIds);assert.equal(r.ok,true,`${id} ${JSON.stringify(r.issues)}`);plan=r.plan;}
 else plan=compileFreeSession(c.config);
 assert.deepEqual(inspectPlaybackSemantics(plan,cat),[],id);assert.equal(plan.source.kind,c.kind);assert.equal('editorial' in plan,false);}
});
test('short QA free cases use declared metadata, silent and sound stages and independent background',()=>{
 const meta=JSON.parse(source('data/audio/audio_library_metadata_v1.json'));assert.ok(meta.assets.some(a=>a.id===cat.backgroundAssetIds[0]&&a.role==='foundation'));
 const p=compileFreeSession(getPreviewCase('free-cues').config);assert.equal(p.durationSummary.maxNominalTimedSeconds,45);assert.equal(p.audio.openingCue,'opening-signature');assert.equal(p.nodes[1].endCue,undefined);assert.equal(p.nodes[2].endCue.repeat,2);
 const s=free();assert.equal(s.audio.openingCue,null);assert.equal(s.audio.background,null);assert.equal(s.presentation.clock,'hidden');
});
test('store is inert at construction and SSR snapshot; one driver per mounted subscription group',()=>{
 const rig=mockDriver();let calls=0,notifies=0;const store=createPlayerViewStore(()=>{calls++;return {ok:true,driver:rig.driver};});assert.equal(calls,0);assert.equal(store.getServerSnapshot().status,'loading');assert.equal(store.getSnapshot().status,'loading');
 const a=store.subscribe(()=>notifies++),b=store.subscribe(()=>{});assert.equal(calls,1);assert.equal(store.getSnapshot().view.phase,'idle');assert.ok(notifies>0);a();assert.equal(rig.disposed,0);b();assert.equal(rig.disposed,1);assert.equal(rig.detached,1);assert.equal(store.getSnapshot().status,'loading');
});
test('Strict Mode remount and late old callbacks do not overwrite new session',()=>{
 const rigs=[mockDriver(),mockDriver()];let i=0;const store=createPlayerViewStore(()=>({ok:true,driver:rigs[i++].driver}));const off=store.subscribe(()=>{});const idle=store.getSnapshot().view;store.command({type:'start',token:idle.token});assert.equal(store.getSnapshot().view.phase,'practice');off();const off2=store.subscribe(()=>{});assert.equal(store.getSnapshot().view.phase,'idle');rigs[0].emit({...idle,phase:'exited'});assert.equal(store.getSnapshot().view.phase,'idle');off2();assert.deepEqual(rigs.map(r=>r.disposed),[1,1]);
});
test('command forwards exact stale token synchronously and hidden-clock ticks do not notify',()=>{
 const rig=mockDriver();let notifications=0;const store=createPlayerViewStore(()=>({ok:true,driver:rig.driver}));const off=store.subscribe(()=>notifications++);const token=store.getSnapshot().view.token;store.command({type:'start',token});assert.equal(rig.commands.length,1);const snapshot=store.getSnapshot(),n=notifications;rig.tick(50);assert.equal(store.getSnapshot(),snapshot);assert.equal(notifications,n);store.command({type:'confirm',token});assert.equal(rig.commands[1].token,token);off();store.command({type:'exit',run:1});assert.equal(rig.commands.length,2);
});
test('display sampling rounds only the displayed time, exact countdown and long duration formatting',()=>{
 const m=createValidatedPlaybackMachine(compileFreeSession(getPreviewCase('free-cues').config));const v=m.view(m.initialState());const input={...v,clock:{mode:'exact',remainingMs:14950,durationMs:15000}};const displayed=displayView(input);assert.equal(displayed.clock.remainingMs,15000);assert.equal(input.clock.remainingMs,14950);assert.equal(displayView({...input,clock:{mode:'subtle',remainingMs:7630,durationMs:15000}}).clock.remainingMs,7650);assert.equal(formatRemaining(0),'0:00');assert.equal(formatRemaining(65001),'1:06');assert.equal(formatRemaining(3605000),'1:00:05');
});
test('validation failure and thrown factory produce safe noninteractive errors, not partial driver',()=>{
 for(const create of [()=>({ok:false,issues:[{message:'private path'}]}),()=>{throw Error('private path');}]){const store=createPlayerViewStore(create);const off=store.subscribe(()=>{});const s=store.getSnapshot();assert.equal(s.status,'error');assert.ok(!s.message.includes('private path'));store.command({type:'start',token:0});off();}
});
test('route checks auth then development before selecting fixed fixture; no public wiring',()=>{
 const page=source('src/app/admin/tamayura/preview/page.tsx');assert.ok(page.indexOf('await isAdminRequest()')<page.indexOf('process.env.NODE_ENV !== "development"'));assert.ok(page.indexOf('process.env.NODE_ENV !== "development"')<page.indexOf('await searchParams'));assert.match(page,/!getPreviewCase\(id\).*notFound/);assert.match(page,/force-dynamic/);assert.match(page,/index: false/);assert.doesNotMatch(source('src/app/tamayura/page.tsx'),/preview-cases|TamayuraPlayer/);
});
test('UI renders resolved panel order and commands from the rendered view, not an independent timer',()=>{
 const ui=source('src/features/tamayura/components/TamayuraPlayer.tsx');assert.match(ui,/useSyncExternalStore/);assert.match(ui,/v\.panels\.map/);assert.match(ui,/type: "choose", target: choice.target, token: v.token/);assert.match(ui,/type: "start", token: v.token/);assert.match(ui,/type: "exit", run: v.run/);assert.doesNotMatch(ui,/setInterval|setTimeout|localStorage|dangerouslySetInnerHTML/);assert.match(source('src/features/tamayura/components/tamayura-player.module.css'),/orientation: portrait[\s\S]*grid-template-columns: minmax\(0, 1fr\)/);
});

test('visual QA keeps the fixed links, ten meditation groups and no underlying page backdrop',()=>{
 const groups=new Map();for(const c of previewCases.filter(c=>c.kind==='authored')){const [title]=c.label.split(' · ');groups.set(title,(groups.get(title)??0)+1);}
 assert.equal(groups.size,10);assert.equal([...groups.values()].reduce((a,b)=>a+b,0),18);
 const page=source('src/app/admin/tamayura/preview/page.tsx');assert.match(page,/className=\{styles.previewShell\}/);assert.match(page,/\[\.\.\.groups\]\.map/);assert.match(page,/prefetch=\{false\}/);assert.doesNotMatch(page,/style=\{\{/);
 const css=source('src/features/tamayura/components/tamayura-player.module.css');assert.match(css,/data-time-theme="night"/);assert.match(css,/prefers-color-scheme: dark/);assert.match(css,/min-height: 100dvh/);assert.doesNotMatch(css,/url\(|animation\s*:/);
});
test('setting is distinguished from active practice without adding new controls or clocks',()=>{
 const ui=source('src/features/tamayura/components/TamayuraPlayer.tsx');assert.match(ui,/Elhelyezkedés és alapok/);assert.match(ui,/A gyakorlás kezdete/);assert.match(ui,/minNominalTimedSeconds/);assert.equal((ui.match(/Készen állok/g)??[]).length,1);assert.match(ui,/idle && v.canStart/);assert.match(ui,/v.clock && !v.paused/);assert.match(ui,/Csendes szakasz/);assert.doesNotMatch(ui,/new Audio|AudioContext|<img|<Image/);
});

test('player fits the viewport independently of the catalogue and keeps actions outside the scrolling reading area',()=>{const css=source('src/features/tamayura/components/tamayura-player.module.css');const ui=source('src/features/tamayura/components/TamayuraPlayer.tsx');assert.match(css,/\.shell \{ position: fixed; inset: 0;[\s\S]*?height: 100dvh/);assert.match(css,/grid-template-rows: minmax\(0, 1fr\) auto/);assert.match(css,/\.stage \{[^}]*overflow-y: auto/);assert.ok(ui.indexOf('</section>')<ui.indexOf('<footer'));});
