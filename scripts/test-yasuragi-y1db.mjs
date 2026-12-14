import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createV2Session, reduceV2Session, viewV2Session } from '../src/features/yasuragi/lib/practice-v2-runtime.ts';

const read = p => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const text = (full, mini = full) => ({full, mini});
const fixture = () => ({
  format:'yasuragi.practice.v2', status:'draft', version:'v2-browser-preview', practiceId:'preview_test', title:'Próba', locale:'hu-HU',
  catalogue:{ summaryShort:'Egy rövid próba.', intensity:'gentle',primaryTimeOfDay:'anytime' },
  entry:{type:'prestart_choice',question:text('Melyik út?'),defaultOptionId:'a',options:[
    {id:'a',label:'A',miniLabel:'A',imagePoseId:'first',nextNodeId:'hold'},
    {id:'b',label:'B',miniLabel:'B',imagePoseId:'first',nextNodeId:'hold',availability:'blocked_missing_pose'}]},
  endNodeId:'END', nodes:[
    {id:'hold',type:'hold',name:'Tartás',poseId:'first',timing:{mode:'fixed',durationSec:60},guidance:{t:text('Elhelyezkedés.'),cues:[],equipment:[{catalogKey:'block',tip:'Támassz alá.'}]},nextNodeId:'move'},
    {id:'move',type:'sequence',name:'Mozgás',presentation:'transition',poseIds:['first','second'],timing:{mode:'self_paced',maxActiveSec:2,typicalActiveSec:1,exit:{durationSec:5,text:text('Lassan térj vissza.')}},guidance:{t:text('Finoman váltogass.'),cues:[]},nextNodeId:'END'}]
});
const change = (p,s,e)=>reduceV2Session(p,s,e);

test('Y1d-b browser flow: prestart, ordered images, Kesz and mandatory exit before completion', () => {
  const p=fixture(); let s=createV2Session(p);
  assert.equal(viewV2Session(p,s).canStart,false);
  assert.deepEqual(viewV2Session(p,s).options.map(o=>o.id),['a']);
  s=change(p,s,{type:'pick_entry',optionId:'a'});
  s=change(p,s,{type:'start'});
  assert.equal(s.elapsedMs,0);
  for (let i=0;i<60;i++) s=change(p,s,{type:'tick',deltaMs:1000});
  assert.equal(s.nodeId,'move');
  assert.deepEqual(viewV2Session(p,s).visiblePoseIds,['first','second']);
  s=change(p,s,{type:'finish'});
  assert.equal(s.phase,'exit');
  assert.equal(viewV2Session(p,s).text.text.full,'Lassan térj vissza.');
  for(let i=0;i<4;i++)s=change(p,s,{type:'tick',deltaMs:1000});
  assert.equal(s.phase,'exit');
  s=change(p,s,{type:'tick',deltaMs:1000});
  assert.equal(s.phase,'completed');
});

test('Y1d-b browser flow: pose info and background pauses accumulate without advancing time',()=>{
  const p=fixture(); let s=createV2Session(p);
  s=change(p,change(p,s,{type:'pick_entry',optionId:'a'}),{type:'start'});
  s=change(p,s,{type:'pause',reason:'pose_info'});
  s=change(p,s,{type:'pause',reason:'background'});
  const before=s;
  s=change(p,s,{type:'tick',deltaMs:1000});assert.equal(s,before);
  s=change(p,s,{type:'resume',reason:'pose_info'});assert.equal(viewV2Session(p,s).paused,true);
  s=change(p,s,{type:'resume',reason:'background'});assert.equal(viewV2Session(p,s).paused,false);
  s=change(p,s,{type:'tick',deltaMs:250});assert.equal(s.elapsedMs,250);
});

test('Y1d-b route is private, exact draft version, and has no release/publication action',async()=>{
  const route=await read('src/app/admin/yasuragi/practices/v2/preview/[draftId]/page.tsx');
  assert.match(route,/await isAdminRequest\(\)/);
  assert.match(route,/redirect\("\/login"\)/);
  assert.ok(route.indexOf('await isAdminRequest()')<route.indexOf('await readPracticeV2Draft(draftId)'));
  assert.match(route,/DRAFT_ID\.test\(draftId\)/);
  assert.match(route,/readPracticeV2Draft\(draftId\)/);
  assert.match(route,/inspectPracticeV2\(draft\.script/);
  assert.match(route,/report\.previewImagesAvailable/);
  assert.match(route,/toClientPosePreviews\(/);
  assert.match(route,/mode="private-preview"/);
  assert.match(route,/robots: \{ index: false, follow: false \}/);
  assert.doesNotMatch(route,/releaseStore|publishPractice|publicationToken|listCurrentPublicPractices|readCurrentPublicPractice/);
});

test('Y1d-b UI uses real clock, live background callbacks, suspension guard, no local session persistence',async()=>{
  const c=await read('src/features/yasuragi/components/YasuragiV2Player.tsx');
  assert.match(c,/clockWindow\.setInterval\(/);
  assert.match(c,/performance\.now\(\)/);
  assert.match(c,/advanceBrowserClock\(script, state, delta\)/);
  assert.doesNotMatch(c,/visibilitychange|if \(document.hidden\) \{ send/);
  const clock=await read('src/features/yasuragi/lib/practice-v2-browser-clock.ts');
  assert.match(clock,/delta > 2000/);
  assert.match(clock,/pause", reason: "background"/);
  assert.match(clock,/Math\.min\(remaining, 1000\)/);
  assert.match(c,/role="dialog" aria-modal="true"/);
  assert.match(c,/type: "pause", reason: "exit_confirm"/);
  assert.match(c,/cancelV2Exit/);
  assert.match(c,/role="tablist"/);
  assert.match(c,/type: "pause", reason: "pose_info"/);
  assert.match(c,/type: "finish"/);
  assert.match(c,/type: "choose_option"/);
  assert.match(c,/type: "pick_entry"/);
  assert.match(c,/type: "select_pose"/);
  assert.match(c,/equipmentPopover/);
  assert.match(c,/view\.visiblePoseIds\.map/);
  assert.doesNotMatch(c,/localStorage|sessionStorage|indexedDB|fetch\(|navigator\.sendBeacon/);
});

test('Y1d-b private rehearsal stays admin-only while listed KCL v2 and v1 public routes coexist',async()=>{
  const admin=await read('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx');
  assert.match(admin,/\/admin\/yasuragi\/practices\/v2\/preview\//);
  assert.match(admin,/report\.previewImagesAvailable/);
  const privateRoute=await read('src/app/admin/yasuragi/practices/v2/preview/[draftId]/page.tsx');
  assert.match(privateRoute,/if \(!\(await isAdminRequest\(\)\)\) redirect\("\/login"\)/);
  assert.match(privateRoute,/mode="private-preview"/);
  const existing=await read('src/app/yasuragi/[practiceId]/play/page.tsx');
  assert.match(existing,/if \(mode === "local"\) \{\s*if \(!\(await isAdminRequest\(\)\)\) notFound\(\)/);
  assert.match(existing,/readLocalKclAcceptedV2\(practiceId\)/);
  assert.match(existing,/const listed = await listRepoKclV2Practices\(\)/);
  assert.match(existing,/if \(listed\.some\(item => item\.practiceId === practiceId\)\) \{\s*const publicV2 = await readRepoKclV2Practice/);
  assert.match(existing,/equipmentRecords=\{publicV2\.equipment\} mode="public"/);
  assert.match(existing,/listRepoKclV1Practices\(\)/);
  assert.match(existing,/readRepoKclV1Practice\(process\.cwd\(\), practiceId\)/);
  assert.match(existing,/readCurrentPublicPractice/);
  assert.match(existing,/YasuragiPrototype/);
  const docs=await read('docs/YASURAGI_Y1DB_PRIVATE_BROWSER_PLAYER_20261123.md');
  assert.match(docs,/NEM publikus|nem publikus/i);
  assert.match(docs,/nincs mentett gyakorlási munkamenet/i);
});
