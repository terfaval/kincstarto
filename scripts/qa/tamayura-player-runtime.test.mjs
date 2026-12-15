import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CUSTOM_CUES } from '../../src/features/meditations/lib/custom-meditation-types.ts';
import { resolveFreeSession } from '../../src/features/tamayura/lib/resolve-free-session.ts';
import { resolveSession } from '../../src/features/tamayura/lib/resolve-session.ts';
import { definitionContentSha256, SESSION_SCHEMA } from '../../src/features/tamayura/lib/session-resolution-core.ts';
import { createPlaybackRuntime } from '../../src/features/tamayura/lib/create-playback-runtime.ts';
const catalogue={cueIds:CUSTOM_CUES.map(c=>c.id),openingAvailable:true,backgroundAssetIds:[]};
const free=()=>resolveFreeSession({schema:'tamayura.free-session.v1',title:'Szabad',stages:[{title:'Első',durationSec:15,cueId:null,repeats:1}],openingCue:false,backgroundAssetId:null,clock:'hidden'},catalogue);
test('native runtime boundary accepts free and authored plans without leaking mutable parsed data',async()=>{
 const f=free();assert.equal(f.ok,true);const r=createPlaybackRuntime(f.plan,catalogue);assert.equal(r.ok,true);f.plan.nodes[0].practice.durationSeconds=1000;
 let s=r.machine.initialState();s=r.machine.reduce(s,{type:'start',token:s.token,nowMs:0}).state;s=r.machine.reduce(s,{type:'tick',token:s.token,nowMs:15000}).state;assert.equal(s.phase,'finished');assert.equal(s.totalPracticeMs,15000);
 const d=JSON.parse(readFileSync(new URL('./fixtures/tamayura/metta.test-only.json',import.meta.url),'utf8')),revision={revision:1,definitionSha256:await definitionContentSha256(d)};
 const a=await resolveSession(d,{schema:SESSION_SCHEMA,meditationId:d.identity.id,meditationRevision:1,definitionSha256:revision.definitionSha256,preferences:{}},revision,catalogue.cueIds);assert.equal(a.ok,true);const ar=createPlaybackRuntime(a.plan,catalogue);assert.equal(ar.ok,true);const initial=ar.machine.initialState();const started=ar.machine.reduce(initial,{type:'start',token:initial.token,nowMs:0});assert.equal(ar.machine.view(initial).panels.length,2);assert.equal(started.state.phase,'practice');assert.equal(started.state.nodeId,'arrival');assert.equal(started.state.totalPracticeMs,0);
});
test('native runtime boundary rejects malformed, tampered, or untrusted plans with no partial machine',()=>{
 const f=free();assert.equal(f.ok,true);const bad=structuredClone(f.plan);bad.durationSummary.maxNominalTimedSeconds++;
 for(const [input,cat,code] of [[bad,catalogue,'playback-summary'],[{...f.plan,extra:true},catalogue,'playback-schema'],[JSON.parse('{"__proto__":{}}'),catalogue,'json-boundary'],[f.plan,{...catalogue,cueIds:['not-real']},'audio-catalogue']]){
  const r=createPlaybackRuntime(input,cat);assert.equal(r.ok,false);assert.equal('machine' in r,false);assert.ok(r.issues.some(i=>i.code===code),JSON.stringify(r.issues));
 }
});
