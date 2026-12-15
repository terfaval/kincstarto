import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserPlayback } from '../../src/features/tamayura/lib/create-browser-playback.ts';
import { compileFreeSession, FREE_SESSION_SCHEMA } from '../../src/features/tamayura/lib/free-session-core.ts';
const plan=()=>compileFreeSession({schema:FREE_SESSION_SCHEMA,title:'Szabad',stages:[{title:'Első',durationSec:15,cueId:null,repeats:1}],openingCue:false,backgroundAssetId:null,clock:'hidden'});
const catalogue={cueIds:[],openingAvailable:false,backgroundAssetIds:[]};
test('browser factory validates untrusted plan and rejects server-side construction',()=>{const bad=createBrowserPlayback({},catalogue);assert.equal(bad.ok,false);assert.equal('driver' in bad,false);const good=createBrowserPlayback(plan(),catalogue);assert.equal(good.ok,false);assert.equal(good.issues[0].code,'browser-required');});
test('browser factory binds lifecycle only after validation; silent start and cleanup',()=>{
 const doc=new EventTarget(),win=new EventTarget();let created=0;doc.visibilityState='visible';win.setTimeout=setTimeout;win.clearTimeout=clearTimeout;
 const keys=['document','window','Audio'];const saved=keys.map(k=>Object.getOwnPropertyDescriptor(globalThis,k));let result;
 try {Object.defineProperty(globalThis,'document',{configurable:true,value:doc});Object.defineProperty(globalThis,'window',{configurable:true,value:win});Object.defineProperty(globalThis,'Audio',{configurable:true,value:class{constructor(){created++;throw Error('silent must not allocate');}}});
  result=createBrowserPlayback(plan(),catalogue);assert.equal(result.ok,true);const d=result.driver;assert.equal(d.view().phase,'idle');d.command({type:'start',token:d.view().token});assert.equal(d.view().phase,'practice');doc.visibilityState='hidden';doc.dispatchEvent(new Event('visibilitychange'));assert.equal(d.view().paused,true);doc.visibilityState='visible';doc.dispatchEvent(new Event('visibilitychange'));assert.equal(d.view().paused,true);d.dispose();assert.equal(created,0);
 } finally {if(result?.ok)result.driver.dispose();keys.forEach((k,i)=>{if(saved[i])Object.defineProperty(globalThis,k,saved[i]);else delete globalThis[k];});}
});
