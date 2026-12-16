import assert from 'node:assert/strict';
import test from 'node:test';
import { groupV2PracticeDrafts } from '../src/features/yasuragi/lib/practice-v2-workshop-groups.ts';
import { prepareLocalV2Trial, TrialPreparationError } from '../src/features/yasuragi/lib/practice-v2-trial-launch.ts';
import { readFileSync } from 'node:fs';

const sha = value => value.repeat(64);
const draft = (practiceId,draftId,title,version,createdAt) => ({practiceId,draftId,title,version,createdAt,sha256:sha('a'),nodeCount:1,typicalDurationSec:60,featuredPoseIds:[]});
const a=draft('stretch','a.json','Régi cím','0.2','2026-01-01T00:00:00Z');
const b=draft('stretch','b.json','Új cím','végleges','2026-01-03T00:00:00Z');
const c=draft('stretch','c.json','Köztes cím','végleges','2026-01-02T00:00:00Z');
const other=draft('stretch_extra','d.json','Másik','0.1','2026-01-04T00:00:00Z');

test('three exact practice IDs form one card; title/version history, tie and page boundary stay deterministic',()=>{
  const first=groupV2PracticeDrafts([a,other],true);
  assert.equal(first.length,2); assert.equal(first[0].historyComplete,false);
  const all=groupV2PracticeDrafts([a,other,b,c,a],false);
  assert.equal(all.length,2);
  const stretch=all.find(group=>group.practiceId==='stretch');
  assert.equal(stretch.latest.draftId,'b.json');
  assert.deepEqual(stretch.versions.map(item=>item.draftId),['b.json','c.json','a.json']);
  assert.equal(stretch.historyComplete,true);
  assert.equal(groupV2PracticeDrafts([a,b,c,other],false,'Régi cím').length,1);
  assert.equal(groupV2PracticeDrafts([a,b,c,other],false,'0.2').length,1);
  const tied=groupV2PracticeDrafts([draft('x','1.json','x','0.1',a.createdAt),draft('x','2.json','x','0.1',a.createdAt)],false);
  assert.equal(tied[0].latest.draftId,'2.json');
});

function fixture({selected=false,receipt=null,ready=true,race=false,stale=false,inventoryConflict=false}={}) {
  const target={practiceId:'stretch',draftId:'b.json',sha256:sha('a')};
  let pointer=selected?{sha:sha('b'),entries:{stretch:{draftId:target.draftId,sourceSha:target.sha256}}}:null;
  const calls=[];
  const request=async(url,init={})=>{
    calls.push(`${init.method??'GET'} ${url}`);
    if(url.endsWith('/accepted')){
      if(init.method==='POST'){
        if(race) return Response.json({error:'CAS'}, {status:409});
        pointer={sha:sha('b'),entries:{stretch:{draftId:target.draftId,sourceSha:target.sha256}}};
      }
      return Response.json({ok:true,localMode:true,accepted:pointer});
    }
    if(url.includes('/acceptance?')) return Response.json({ok:true,acceptance:receipt});
    if(url.includes('/inventory?')) return inventoryConflict ? Response.json({error:'Stale inventory'},{status:409}) : Response.json({ok:true,snapshot:{draftId:stale?'old.json':target.draftId,draftSha:target.sha256,
      selectionSha:pointer.sha,inventorySha:sha('c'),inventory:{readyForOwnerReview:ready,blockers:ready?[]:[{detail:'Hiányzó ászanakép'}]}}});
    throw new Error('Unexpected request');
  };
  return {target,request,calls};
}
test('trial selects once, reads back and opens only the exact ready inventory',async()=>{
  const f=fixture();
  const url=await prepareLocalV2Trial(f.target,f.request,()=>true);
  assert.match(url,/preview\/b.json\?snapshotSha=c{64}$/);
  assert.deepEqual(f.calls.map(x=>x.split(' ')[0]),['GET','GET','POST','GET','GET']);
  const selected=fixture({selected:true});
  await prepareLocalV2Trial(selected.target,selected.request,()=>true);
  assert.equal(selected.calls.some(call=>call.startsWith('POST')),false);
});
test('existing current acceptance requires explicit impact acknowledgement',async()=>{
  const f=fixture({receipt:{draftId:'a.json',sourceSha:sha('d'),current:true}});
  assert.equal(await prepareLocalV2Trial(f.target,f.request,()=>false),null);
  assert.equal(f.calls.some(call=>call.startsWith('POST')),false);
});
test('stale inventory, missing dependency and revision race never open a player',async()=>{
  for(const [options,kind] of [[{stale:true},'stale_selection'],[{inventoryConflict:true},'stale_selection'],[{ready:false},'missing_dependency'],[{race:true},'revision_conflict']]){
    const f=fixture(options);
    await assert.rejects(prepareLocalV2Trial(f.target,f.request,()=>true),error=>error instanceof TrialPreparationError && error.kind===kind);
  }
});
test('technical fetch failure is distinct from a stale or blocked inventory',async()=>{
  const f=fixture();
  await assert.rejects(prepareLocalV2Trial(f.target,async()=>{throw new Error('offline');},()=>true),
    error=>error instanceof TrialPreparationError && error.kind==='fetch_error');
});
test('workshop retains immutable version routes and marks virtual simulation secondary',()=>{
  const source=readFileSync('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx','utf8');
  const css=readFileSync('src/features/yasuragi/styles/YasuragiV2DraftAdmin.module.css','utf8');
  assert.match(source,/groupV2PracticeDrafts\(items, cursor !== null, practiceSearch\)/);
  assert.match(source,/<details className=\{styles.versionHistory\}>/);
  assert.match(source,/prepareLocalV2Trial\(draft, fetch/);
  assert.match(source,/edit\/\$\{encodeURIComponent\(version.draftId\)\}/);
  assert.match(source,/download=1/);
  assert.match(source,/<summary>Technikai szimuláció · virtuális idő<\/summary>/);
  assert.match(css,/@media\(max-width:420px\) \{ \.practiceList \{ grid-template-columns:1fr/);
  assert.match(css,/@media\(max-width:420px\) \{ \.versionActions button,\.versionActions a \{ min-height:44px/);
});
