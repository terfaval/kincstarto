import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { routeReviewImport, MAX_IMPORT_BYTES } from '../src/features/yasuragi/lib/asana-review-import.ts';
const base='yasuragi.asana-review.';
const envelope=suffix=>({schema:base+suffix,proposalOnly:true});
const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
test('007: one schema router recognizes only review, apply and historical draft',()=>{
 assert.equal(routeReviewImport(envelope('result.v1'),200),'review');
 assert.equal(routeReviewImport(envelope('apply-result.v1'),100000),'apply');
 assert.equal(routeReviewImport(envelope('workspace-draft.v1'),MAX_IMPORT_BYTES),'draft');
 for(const val of [null,[],{},envelope('v2'),{...envelope('result.v1'),proposalOnly:false},{schema:'yasuragi.asana.result.v1',proposalOnly:true}])assert.throws(()=>routeReviewImport(val,200));
});
test('007: global import and smaller apply size limits fail closed',()=>{
 for(const n of [0,-1,NaN,2.5,MAX_IMPORT_BYTES+1])assert.throws(()=>routeReviewImport(envelope('result.v1'),n));
 assert.throws(()=>routeReviewImport(envelope('apply-result.v1'),100001));
 assert.equal(routeReviewImport(envelope('result.v1'),MAX_IMPORT_BYTES),'review');
});
test('007: one JSON input, reads once, retains existing handlers and invalidates pending previews',async()=>{
 const s=await read('src/features/yasuragi/components/YasuragiAsanaReviewWorkspace.tsx');const a=await read('src/features/yasuragi/components/YasuragiAsanaReviewApply.tsx');
 assert.equal((s.match(/accept="application\/json,\.json"/g)||[]).length,1);assert.doesNotMatch(a,/type="file"/);
 assert.equal((s.match(/JSON.parse\(await file.text\(\)\)/g)||[]).length,1);
 assert.match(s,/routeReviewImport\(raw,file.size\)/);assert.match(s,/setResultPreview\(null\);setReplaceExisting\(false\);applyRef.current\?\.discard\(\)/);
 assert.match(s,/kind==="apply"&&\(applyBlocked/);assert.match(s,/await previewResult\(raw\)/);assert.match(s,/await restore\(raw\)/);assert.match(s,/await applyRef.current\?\.load\(raw\)/);
 assert.match(s,/parseReviewResult\(raw,source.revision,rows\)/);assert.match(s,/parseHistoricalDraft\(raw\)/);assert.match(a,/request\(\{mode:"preview",result:raw\}\)/);assert.match(a,/fingerprint:preview.fingerprint,confirm:true/);
});
test('007: only one export location, manual tools folded, original studio and route remain',async()=>{
 const page=await read('src/app/admin/yasuragi/asanas/page.tsx');const s=await read('src/features/yasuragi/components/YasuragiAsanaReviewWorkspace.tsx');const exp=await read('src/features/yasuragi/components/YasuragiAsanaReviewExport.tsx');
 assert.match(page,/view === "review" && <YasuragiAsanaReviewExport/);assert.match(page,/<YasuragiAsanaStudio initialPoseId=\{poseId\}/);assert.match(page,/await isAdminRequest\(\)/);
 assert.match(s,/<details className=\{styles.advanced\}><summary>Haladó eszközök/);assert.match(s,/QA-tervezet letöltése/);assert.match(s,/Jegyzetmentés/);assert.match(s,/YasuragiAsanaScaleEditor/);assert.match(s,/asanaWorkspaceHref\(selected.poseId,returnDraft\)/);assert.match(s,/Vissza az ászana adatlapjához és képcseréhez/);
 assert.match(exp,/<details><summary>Opcionális koncepcióreferencia/);
});
