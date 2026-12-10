import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { seedEquipmentCatalogue, parseEquipmentCatalogue, equipmentRecord, equipmentResult, equipmentEditorial, planEquipmentResult, withEquipmentImage, editorialEquipmentPolicy, equipmentStartup } from '../../src/lib/kclEquipmentCore.ts';
import { describeStartup, startupHash, startupJson } from '../../src/lib/kclStartupManifest.ts';
import { ALLOWED_PROPS, AUTHORING_PROPS, EQUIPMENT_CATALOGUE, buildEquipmentAuthoringPolicy } from '../../src/lib/yogiPropCatalog.ts';
const seed=()=>{const catalogue=seedEquipmentCatalogue();return {catalogue,revision:startupHash(startupJson(catalogue)),persisted:false,localMode:true};};
const key='takaró', img='/api/admin/kcl/yasuragi/image/'+ 'a'.repeat(64)+'.png';
const proposal=(s)=>equipmentResult(s,key,{...equipmentEditorial(equipmentRecord(s.catalogue,key)),label:'Takaró – textiltámasz',family:'Textiltámaszok',variants:['Összehajtott'],substitutions:['Párnázáshoz megfelelő, stabil törölköző; nem csúszásgátláshoz.']});
test('seed preserves exact EQ01 key/tier/kind and old/new policy; editable context only',()=>{
 const s=seed();const p=editorialEquipmentPolicy(s.catalogue);assert.deepEqual(p.acceptedKeys,ALLOWED_PROPS);assert.deepEqual(p.authoringKeys,AUTHORING_PROPS);assert.equal(p.acceptedKeys.length,12);assert.equal(p.authoringKeys.length,8);assert.deepEqual(p.editorialRules,buildEquipmentAuthoringPolicy().editorialRules);
 assert.deepEqual(s.catalogue.records.map(({key,tier,kind})=>({key,tier,kind})),EQUIPMENT_CATALOGUE.map(({key,tier,kind})=>({key,tier,kind})));assert.deepEqual(parseEquipmentCatalogue(s.catalogue),s.catalogue);
});
test('Result only changes selected editorial record; conditional replacements never mutate keys or other records',()=>{
 const s=seed();const result=proposal(s);const p=planEquipmentResult(s,key,result);assert.equal(p.after.family,'Textiltámaszok');assert.equal(p.after.key,key);assert.equal(p.after.tier,'basic');assert.equal(p.after.imageRef,null);assert.deepEqual(p.catalogue.records.filter(r=>r.key!==key),s.catalogue.records.filter(r=>r.key!==key));assert.equal(equipmentRecord(s.catalogue,key).family,'');
 const policy=editorialEquipmentPolicy(p.catalogue);assert.equal(policy.records.find(r=>r.key===key).family,'Textiltámaszok');assert.deepEqual(policy.authoringKeys,AUTHORING_PROPS);
});
test('wrong target, stale revision, forged immutable fields, unsafe image refs and duplicate keys fail closed',()=>{
 const s=seed(),r=proposal(s);for(const candidate of [{...r,targetKey:'párna'},{...r,baseRevision:'0'.repeat(64)},{...r,fields:{...r.fields,tier:'legacy'}},{...r,fields:{...r.fields,imageRef:img}},{...r,fields:{...r.fields,variants:['same','same']}},{...r,fields:{...r.fields,use:' '}},{...r,publish:true}])assert.throws(()=>planEquipmentResult(s,key,candidate));
 assert.throws(()=>planEquipmentResult(s,'missing',{...r,targetKey:'missing'}));assert.throws(()=>withEquipmentImage(s,key,s.revision,'https://evil.invalid/image.png'));
 for(const field of ['key','tier','kind','imageRef']){const c=structuredClone(s.catalogue);c.records[0][field]='wrong';assert.throws(()=>parseEquipmentCatalogue(c));}
 const duplicate=structuredClone(s.catalogue);duplicate.records[0]=duplicate.records[1];assert.throws(()=>parseEquipmentCatalogue(duplicate));
});
test('image replacement preserves all editorial fields and exports no private asset path',()=>{
 const s=seed();const catalogue=withEquipmentImage(s,key,s.revision,img);const updated={...s,catalogue,revision:startupHash(startupJson(catalogue))};assert.equal(equipmentRecord(catalogue,key).imageRef,img);assert.deepEqual(equipmentEditorial(equipmentRecord(catalogue,key)),equipmentEditorial(equipmentRecord(s.catalogue,key)));assert.equal(JSON.stringify(editorialEquipmentPolicy(catalogue)).includes(img),false);
 const {context,files}=equipmentStartup(updated,key,'2026-12-10T00:00:00Z');assert.deepEqual(context.targetIds,[key]);assert.equal(context.baseSha,updated.revision);const manifest=describeStartup(context,files);for(const f of manifest.files)assert.equal(f.sha256,startupHash(files.find(x=>x.path===f.path).bytes));assert.equal(files.some(f=>f.bytes.toString().includes(img)),false);const result=JSON.parse(files.find(f=>f.path==='result-example.json').bytes);assert.deepEqual(planEquipmentResult(updated,key,result).after,equipmentRecord(catalogue,key));
});
test('routes preserve exact context, auth, local-only save and preview gate; both native kits read editorial policy',async()=>{
 const read=p=>readFile(new URL(`../../${p}`,import.meta.url),'utf8');const route=await read('src/app/api/admin/kcl/yasuragi/equipment/route.ts');assert.equal((route.match(/await requireAdmin\(request\)/g)||[]).length,3);assert.match(route,/input.previewSha!==previewSha/);assert.match(route,/saveKclPoseImageAsset/);assert.match(route,/X-KCL-Image-Confirmed/);assert.match(route,/reader.cancel\(\)/);assert.doesNotMatch(route,/publish|commit|git push|@vercel\/blob/);
 const page=await read('src/app/admin/yasuragi/equipment/page.tsx');assert.match(page,/validPracticeReturn\(params.returnDraft\)/);assert.match(page,/practiceWorkspaceHref\(returnDraft\)/);assert.match(page,/Ismeretlen eszközkulcs/);assert.match(page,/focused \?/);
 const ui=await read('src/features/yasuragi/components/YasuragiEquipmentEditor.tsx');assert.match(ui,/preview.plan.previewSha/);assert.match(ui,/onPaste=/);assert.match(ui,/image\/png/);assert.match(ui,/Elfogadom és helyben mentem/);
 for(const p of ['src/features/yasuragi/lib/practice-v2-authoring-kit-server.ts','src/app/api/admin/yasuragi/asanas/authoring/route.ts','src/app/api/admin/kcl/yasuragi/asana-authoring/route.ts'])assert.match(await read(p),/equipmentPolicy: await readEquipmentPolicy\(\)/);
});
