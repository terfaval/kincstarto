import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {scaleGeometry,DEFAULT_TRANSFORM,SCALE_CANVAS,MIN_MARGIN} from '../src/features/yasuragi/lib/asana-scale.ts';
const bounds={x:100,y:200,width:800,height:600};
const read=p=>readFile(new URL(`../${p}`,import.meta.url),'utf8');
test('100% preserves whole source canvas, not ink occupancy',()=>{
 const a=scaleGeometry(1000,1000,bounds,DEFAULT_TRANSFORM);
 assert.equal(a.dest.width,SCALE_CANVAS);assert.equal(a.dest.height,SCALE_CANVAS);assert.equal(a.dest.x,0);assert.equal(a.ink.width,800*1.536);assert.equal(a.ink.x,153.6);
 const b=scaleGeometry(1000,1000,{x:300,y:300,width:400,height:400},DEFAULT_TRANSFORM);assert.equal(b.dest.width,a.dest.width);assert.equal(b.ink.width,a.ink.width/2);
});
test('non-square sources contain, uniform scaling and output-pixel translations',()=>{
 const g=scaleGeometry(2000,1000,{x:500,y:100,width:1000,height:800},{scalePercent:50,offsetX:30,offsetY:-20});
 assert.deepEqual(g.dest,{x:414,y:556,width:768,height:384});assert.equal(g.ink.width,384);assert.equal(g.dest.width/g.dest.height,2);
});
test('clip risk blocked, narrow margin warned; tiny alpha bounds count',()=>{
 const full={x:0,y:0,width:1536,height:1536};assert.equal(scaleGeometry(1536,1536,full,DEFAULT_TRANSFORM).canExport,false);
 const small=scaleGeometry(1536,1536,full,{...DEFAULT_TRANSFORM,scalePercent:98});assert.equal(small.canExport,true);assert.equal(small.marginWarning,true);
 const good=scaleGeometry(1536,1536,full,{...DEFAULT_TRANSFORM,scalePercent:89});assert.equal(good.marginWarning,false);assert.ok(good.margin>=MIN_MARGIN);
 assert.equal(scaleGeometry(1000,1000,bounds,{...DEFAULT_TRANSFORM,offsetX:500}).canExport,false);
});
test('invalid transforms and bounds rejected',()=>{
 for(const t of [{...DEFAULT_TRANSFORM,scalePercent:0},{...DEFAULT_TRANSFORM,scalePercent:NaN},{...DEFAULT_TRANSFORM,offsetX:769},{...DEFAULT_TRANSFORM,offsetY:0.5}])assert.throws(()=>scaleGeometry(1000,1000,bounds,t));
 assert.throws(()=>scaleGeometry(1000,1000,{...bounds,width:1000},DEFAULT_TRANSFORM));assert.throws(()=>scaleGeometry(5000,1000,bounds,DEFAULT_TRANSFORM));
});
test('editor is proposal-only, rechecks canonical source and decoded output; no writes or QA inheritance',async()=>{
 const s=await read('src/features/yasuragi/components/YasuragiAsanaScaleEditor.tsx');const w=await read('src/features/yasuragi/components/YasuragiAsanaReviewWorkspace.tsx');
 assert.match(s,/const start=await snapshot/);assert.match(s,/const end=await snapshot/);assert.equal((s.match(/await sha256\(await readImage\(protectedUrl/g)||[]).length,2);
 assert.match(s,/measured\.edgeContact/);assert.match(s,/proposalOnly:true/);assert.match(s,/sourceChecksum:hash/);assert.match(s,/sha256:outputHash/);assert.match(s,/scale:"pending",technical:"pending"/);assert.match(s,/corrected\.png/);
 assert.doesNotMatch(s,/method:\s*["'](?:POST|PUT|PATCH|DELETE)|localStorage|\/authoring\/apply/);assert.match(w,/current\.role==="illustration"/);assert.match(w,/<YasuragiAsanaScaleEditor key=/);
});
