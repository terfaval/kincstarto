import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { previewCases } from '../../src/features/tamayura/lib/preview-cases.ts';
import { buildPreviewPlan } from '../../src/features/tamayura/lib/preview-plan.ts';
import { validatePlaybackPlan } from '../../src/features/tamayura/lib/playback-plan.ts';
const load=async n=>JSON.parse(readFileSync(new URL(`./fixtures/tamayura/${n}.test-only.json`,import.meta.url),'utf8'));
test('all fixed private preview cases pass native resolution and plan validation',async()=>{
 for(const c of previewCases){const result=await buildPreviewPlan(c.id,load);assert.equal(result.ok,true,`${c.id}: ${JSON.stringify(result.issues)}`);assert.equal(validatePlaybackPlan(result.plan,result.catalogue).ok,true);assert.equal(result.plan.source.kind,c.kind);assert.equal('editorial' in result.plan,false);}
});
test('unknown and free cases do not call the fixture loader; invalid fixture fails closed',async()=>{
 const never=()=>{throw Error('must not load');};assert.equal((await buildPreviewPlan('../metta',never)).ok,false);assert.equal((await buildPreviewPlan('free-cues',never)).ok,true);assert.equal((await buildPreviewPlan('metta',async()=>({}))).ok,false);
});
