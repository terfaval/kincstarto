import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createV2Session, reduceV2Session, cancelV2Exit, viewV2Session } from '../src/features/yasuragi/lib/practice-v2-runtime.ts';
import { advanceBrowserClock } from '../src/features/yasuragi/lib/practice-v2-browser-clock.ts';
import { buildV2HoldSwitchGuides, holdSwitchChoices, requestableHoldSwitch } from '../src/features/yasuragi/lib/practice-v2-hold-switch.ts';
const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const text = full => ({full,mini:full});
const cue = (id,poseId,at,latest) => ({id,atLocalSec:at,latestStartLocalSec:latest,minVisibleSec:1,maxVisibleSec:3,poseIds:[poseId],text:text(id)});
const fixture = () => ({format:'yasuragi.practice.v2',status:'draft',version:'ak03-4-test',practiceId:'switch_test',title:'Változatpróba',locale:'hu-HU',
  catalogue:{summaryShort:'Két tartás és választás.',intensity:'gentle',primaryTimeOfDay:'anytime'},entry:{type:'direct',nextNodeId:'hold'},endNodeId:'END',nodes:[
    {id:'hold',type:'hold',name:'Tartás',poseId:'base',alternatives:['alt','missing'],timing:{mode:'self_paced',maxActiveSec:20,typicalActiveSec:10,exit:{durationSec:5,text:text('Közös kilépés.')}},guidance:{t:text('Közös vezetés.'),cues:[cue('basecue','base',1,2),cue('altcue','alt',1,3),cue('latercue','alt',6,8)]},nextNodeId:'next'},
    {id:'next',type:'hold',name:'Következő',poseId:'other',alternatives:['alt'],timing:{mode:'fixed',durationSec:60},guidance:{t:text('Következő vezetés.'),cues:[]},nextNodeId:'END'}]});
const act=(p,s,type,extras={})=>reduceV2Session(p,s,{type,...extras});
const start=p=>act(p,createV2Session(p),'start');
const tick=(p,s,n)=>{for(let i=0;i<n;i++)s=act(p,s,'tick',{deltaMs:1000});return s;};
const trans={nodeId:'hold',fromPoseId:'base',toPoseId:'alt'};
const pick=(p,s,t=trans)=>act(p,s,'request_hold_switch',{transition:t});
const confirm=(p,s,t=trans)=>act(p,s,'confirm_hold_switch',{transition:t});
const cancel=(p,s,t=trans)=>act(p,s,'cancel_hold_switch',{transition:t});
const row=(id,changes={})=>({id,name_hu:id,status:'active',content_status:'published',setup:`${id} setup`,entry:`${id} entry`,exit:`${id} exit`,pain_notes:`${id} pain`,validated:false,mannequin_angled:{status:'verified',asset_ref:`/yogi-images/${id}.png`},secret:'not client data',...changes});
const photo=(id,imageUrl=`/yogi-images/${id}.png`)=>({id,name:id,sanskrit:null,setup:'preview setup',modifications:[],cautionAreas:[],validated:false,imageUrl});
const photos=Object.fromEntries(['base','alt','missing','other','unrelated'].map(id=>[id,photo(id)]));
const available=(p=fixture())=>buildV2HoldSwitchGuides(p,[row('base'),row('alt'),row('other'),row('unrelated')],photos);

test('AK03/4: current private projection is explicit, bounded to authored hold IDs and never invents or approves',()=>{
  const p=fixture(), before=JSON.stringify(p), guides=available(p);
  assert.deepEqual(Object.keys(guides),['base','alt','other']);
  assert.deepEqual(guides.alt,{name:'alt',imageUrl:photos.alt.imageUrl,setup:'alt setup',entry:'alt entry',exit:'alt exit',painNotes:'alt pain',validated:false});
  assert.equal(JSON.stringify(p),before);assert.equal(Object.hasOwn(guides.alt,'secret'),false);
  assert.deepEqual(holdSwitchChoices(p.nodes[0],'base',guides,new Set()).map(x=>[x.poseId,x.selected,x.available]),[['base',true,true],['alt',false,true],['missing',false,false]]);
});
test('AK03/4: draft, archived, unverified, missing copy, unsafe URL or duplicate canonical IDs fail closed',()=>{
  const p=fixture();
  for(const bad of [{status:'draft'},{status:'archived'},{content_status:'draft'},{mannequin_angled:{status:'draft',asset_ref:'/x'}},{mannequin_angled:{status:'verified',asset_ref:null}},{entry:' '},{exit:''},{pain_notes:''}]) {
    assert.equal(Object.hasOwn(buildV2HoldSwitchGuides(p,[row('base'),row('alt',bad)],photos),'alt'),false);
  }
  for(const url of ['', 'https://x.test/image.png','//x.test/img','/yogi-images/../x','/\\evil']) {
    assert.equal(Object.hasOwn(buildV2HoldSwitchGuides(p,[row('alt')],{alt:photo('alt',url)}),'alt'),false);
  }
  assert.deepEqual(buildV2HoldSwitchGuides(p,[row('alt'),row('alt')],photos),{});
  assert.deepEqual(buildV2HoldSwitchGuides(p,[row('alt')],{alt:photo('unrelated')}),{});
  assert.equal(holdSwitchChoices(p.nodes[0],'missing',available(p),new Set()).some(x=>x.available),false);
});
test('AK03/4: missing or failed source/target picture and unloaded thumbnails cannot request a switch',()=>{
  const p=fixture(), s=start(p), guides=available(p), loaded=new Set(['base','alt']);
  assert.deepEqual(requestableHoldSwitch(p.nodes[0],s,'alt',guides,loaded,new Set()),trans);
  for(const target of ['other','missing','base','unrelated']) assert.equal(requestableHoldSwitch(p.nodes[0],s,target,guides,loaded,new Set()),null);
  for(const failed of ['alt','base']) assert.equal(requestableHoldSwitch(p.nodes[0],s,'alt',guides,loaded,new Set([failed])),null);
  assert.equal(requestableHoldSwitch(p.nodes[0],s,'alt',guides,new Set(['base']),new Set()),null);
  assert.equal(requestableHoldSwitch(p.nodes[0],act(p,s,'pause',{reason:'manual'}),'alt',guides,loaded,new Set()),null);
});
test('AK03/4: explicit request pauses without changing pose, T/M history, node or clocks; direct hold selection cannot bypass',()=>{
  const p=fixture();let s=tick(p,start(p),1), original=structuredClone(s);
  assert.equal(act(p,s,'select_pose',{atIndex:0,poseId:'alt'}),s);
  const paused=pick(p,s);
  assert.deepEqual(paused.pendingHoldSwitch,trans);assert.deepEqual(paused.pauseReasons,['pose_switch']);
  for(const k of ['nodeId','localMs','elapsedMs','visiblePoseIds','shownCueIds','visibleCue'])assert.deepEqual(paused[k],s[k]);
  assert.deepEqual(s,original);assert.equal(viewV2Session(p,paused).canFinish,false);assert.equal(viewV2Session(p,paused).text,null);
  assert.equal(advanceBrowserClock(p,paused,90000),paused);assert.equal(act(p,paused,'finish'),paused);
  assert.equal(act(p,paused,'resume',{reason:'pose_switch'}),paused);assert.equal(pick(p,paused),paused);
});
test('AK03/4: unauthorized and stale events cannot change pose or start/persist a switch',()=>{
  const p=fixture(),s=start(p);
  for(const invalid of [{...trans,nodeId:'next'},{...trans,fromPoseId:'other'},{...trans,toPoseId:'other'},{...trans,toPoseId:'base'}])assert.equal(pick(p,s,invalid),s);
  assert.equal(confirm(p,s),s);assert.equal(cancel(p,s),s);assert.equal(act(p,s,'pause',{reason:'pose_switch'}),s);
  const paused=pick(p,s);assert.equal(confirm(p,paused,{...trans,toPoseId:'missing'}),paused);
  assert.equal(cancel(p,paused,{...trans,fromPoseId:'other'}),paused);
  const exiting=act(p,s,'finish');assert.equal(pick(p,exiting),exiting);
});
test('AK03/4: confirm switches one authored hold at same time; only due target M can show',()=>{
  const p=fixture(),original=JSON.stringify(p);let s=tick(p,start(p),1);assert.equal(viewV2Session(p,s).text.cueId,'basecue');
  s=confirm(p,pick(p,s));assert.deepEqual(s.visiblePoseIds,['alt']);assert.equal(s.localMs,1000);assert.equal(s.elapsedMs,1000);
  assert.deepEqual(s.pauseReasons,[]);assert.equal(s.pendingHoldSwitch,null);assert.equal(viewV2Session(p,s).text.cueId,'altcue');
  assert.deepEqual(s.shownCueIds,['basecue','altcue']);
  const back={nodeId:'hold',fromPoseId:'alt',toPoseId:'base'};
  s=confirm(p,pick(p,s,back),back);assert.equal(viewV2Session(p,s).text.kind,'T');assert.deepEqual(s.visiblePoseIds,['base']);
  assert.equal(JSON.stringify(p),original);
});
test('AK03/4: late M never restarts; later due cue appears normally; common timed exit and next default preserved',()=>{
  const p=fixture();let s=confirm(p,pick(p,tick(p,start(p),5)));
  assert.equal(viewV2Session(p,s).text.kind,'T');assert.equal(s.localMs,5000);
  s=tick(p,s,1);assert.equal(viewV2Session(p,s).text.cueId,'latercue');
  s=act(p,s,'finish');assert.equal(s.phase,'exit');assert.deepEqual(s.visiblePoseIds,['alt']);assert.equal(viewV2Session(p,s).text.text.full,'Közös kilépés.');
  s=tick(p,s,5);assert.equal(s.nodeId,'next');assert.deepEqual(s.visiblePoseIds,['other']);assert.equal(s.pendingHoldSwitch,null);
});
test('AK03/4: cancellation restores exact current pose and cue without restarting history; stacked pause survives',()=>{
  const p=fixture(),original=tick(p,start(p),1),pending=pick(p,original);
  assert.deepEqual(cancel(p,pending),original);
  const manual=act(p,pending,'pause',{reason:'manual'});const c=confirm(p,manual);
  assert.deepEqual(c.pauseReasons,['manual']);assert.deepEqual(c.visiblePoseIds,['alt']);assert.equal(advanceBrowserClock(p,c,1000),c);
  assert.equal(act(p,c,'resume',{reason:'manual'}).pauseReasons.length,0);
});
test('AK03/4: exit dialog preserves pending switch on cancel, blocks confirmation meanwhile, abort clears pending',()=>{
  const p=fixture(),s=pick(p,start(p));const exit=act(p,s,'pause',{reason:'exit_confirm'});
  assert.equal(confirm(p,exit),exit);assert.equal(cancel(p,exit),exit);assert.deepEqual(cancelV2Exit(exit),s);
  const aborted=act(p,exit,'confirm_exit');assert.equal(aborted.phase,'aborted');assert.equal(aborted.pendingHoldSwitch,null);assert.deepEqual(aborted.pauseReasons,[]);
});
test('AK03/4: requests near ceiling cannot skip shared exit; fixed phase also keeps remaining time',()=>{
  const p=fixture();let s=pick(p,tick(p,start(p),19));assert.equal(advanceBrowserClock(p,s,2000),s);s=confirm(p,s);s=tick(p,s,1);assert.equal(s.phase,'exit');assert.equal(s.localMs,0);
  const next=p.nodes[1];const fixed={...p,entry:{type:'direct',nextNodeId:next.id},nodes:[next]};let f=tick(fixed,start(fixed),59);
  const t={nodeId:'next',fromPoseId:'other',toPoseId:'alt'};f=confirm(fixed,pick(fixed,f,t),t);assert.equal(f.localMs,59000);f=tick(fixed,f,1);assert.equal(f.phase,'completed');
});
test('AK03/4: private preview and demo use same canonical snapshot, allow optional failure, no writes or public route',()=>{
  for(const path of ['src/app/admin/yasuragi/practices/v2/preview/[draftId]/page.tsx','src/app/admin/yasuragi/practices/v2/demo/page.tsx']) {
    const source=read(path);assert.match(source,/await isAdminRequest\(\)/);assert.equal((source.match(/getYogiKnowledgeStore\(\)\.listPoses\(\)/g)||[]).length,1);
    assert.match(source,/buildYasuragiPosePreviews\(canonical\)/);assert.match(source,/buildV2HoldSwitchGuides\(script, canonical, poses\)/);assert.match(source,/report\.previewImagesAvailable/);
    assert.doesNotMatch(source,/savePoses|publishPractice|saveFamilyRegistry/);
  }
  const player=read('src/features/yasuragi/components/YasuragiV2Player.tsx');
  assert.match(player,/holdSwitchChoices\(node, poseId, switchGuides, failedImages\)/);
  assert.match(player,/requestableHoldSwitch\(/);assert.match(player,/type: "request_hold_switch"/);assert.match(player,/"confirm_hold_switch" : "cancel_hold_switch"/);
  assert.match(player,/pendingSwitch \? <section className=\{styles.switchScene\}/);assert.match(player,/switchFrom.exit/);assert.match(player,/switchTo.setup/);assert.match(player,/switchTo.entry/);
  assert.match(player,/switchImageReadyFor === pendingSwitch/);assert.match(player,/disabled=\{!switchFrom \|\| !switchTo \|\| !switchImageReady\}/);
  assert.match(player,/node\?\.type === "sequence" && alternatives.length > 1/);
  assert.doesNotMatch(player,/readFamilyRegistry|localStorage|sessionStorage|fetch\(/);
  const css=read('src/features/yasuragi/styles/YasuragiV2Player.module.css');assert.match(css,/\.variantRail \{[^}]*overflow-x: auto/);assert.match(css,/\.switchScene \{[^}]*overflow-y: auto/);assert.match(css,/@media \(max-width: 420px\) \{ \.variantCard/);assert.match(css,/\.compactPlayer \.switchScene/);
});
