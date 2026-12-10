import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createAsanaStartup, planAsanaResult } from '../../src/features/yasuragi/lib/asana-authoring.ts';
import { createAsanaTask, asanaTaskFiles, assertAsanaTaskScope } from '../../src/lib/kclAsanaTaskCore.ts';
import { describeStartup } from '../../src/lib/kclStartupManifest.ts';
const read = p => readFile(new URL(`../../${p}`, import.meta.url), 'utf8');
const poses = JSON.parse(await read('data/yogi/poses.json')).slice(0,2);
const revision = 'fixture:revision';
const startup = {...createAsanaStartup(poses,revision,'2026-12-09T12:00:00Z'),poseSchema:{type:'object'}};
const meta = {taskId:'1796817600000-00000000-0000-4000-8000-000000000001',createdAt:startup.generatedAt,kind:'edit',targetId:poses[0].id,label:'Selected pose',revision};
const result = (updates=[],poseProposals=[])=>({...startup.resultTemplate,updates,poseProposals});
const edit = id=>({poseId:id,changes:{summary:'A changed editorial summary'}});
test('scoped Startup keeps exact native schema, revision and complete reference catalogue',()=>{
 const task=createAsanaTask(meta,startup);const {context,files}=asanaTaskFiles(task);const manifest=describeStartup(context,files);
 assert.deepEqual(manifest.targetIds,[poses[0].id]);assert.equal(manifest.nativeFormat,startup.format);
 assert.deepEqual(JSON.parse(files.find(f=>f.path==='startup.json').bytes),JSON.parse(JSON.stringify(startup)));
 assert.equal(files.length,3);assert.equal(context.imageSlots.length,0);
 const tampered=structuredClone(task);tampered.meta.targetId=poses[1].id;assert.throws(()=>asanaTaskFiles(tampered));
 assert.throws(()=>createAsanaTask({...meta,targetId:'missing_pose'},startup));
});
test('native plan and bound task reject wrong pose, new proposal, and stale revision',()=>{
 const task=createAsanaTask(meta,startup);const correct=result([edit(poses[0].id)]);planAsanaResult(correct,poses,revision);assert.doesNotThrow(()=>assertAsanaTaskScope(task,correct,revision));
 const wrong=result([edit(poses[1].id)]);planAsanaResult(wrong,poses,revision);assert.throws(()=>assertAsanaTaskScope(task,wrong,revision),/hatókör/);
 assert.throws(()=>assertAsanaTaskScope(task,result([],[{}]),revision),/hatókör/);
 assert.throws(()=>assertAsanaTaskScope(task,correct,'changed'),/revíziója/);
 const fresh=createAsanaTask({...meta,kind:'new',targetId:null},startup);assert.doesNotThrow(()=>assertAsanaTaskScope(fresh,result([],[{}]),revision));assert.throws(()=>assertAsanaTaskScope(fresh,correct,revision),/hatókör/);
});
test('both native HTTP handlers verify bound task after native plan and before any save',async()=>{
 const pre=await read('src/app/api/admin/yasuragi/asanas/authoring/route.ts');const apply=await read('src/app/api/admin/yasuragi/asanas/authoring/apply/route.ts');
 for(const source of [pre,apply]){assert.match(source,/requireAdmin\(request\)/);assert.ok(source.indexOf('const plan = planAsanaResult')<source.indexOf('await verifyAsanaTask'));assert.match(source,/request.headers.get\("X-KCL-Asana-Task"\)/);}
 assert.ok(apply.indexOf('await verifyAsanaTask')<apply.indexOf('await store.savePoses'));
 const ui=await read('src/features/yasuragi/components/YasuragiAsanaAuthoring.tsx');assert.equal((ui.match(/\.\.\.taskHeaders/g)||[]).length,2);assert.match(ui,/function selectTask[\s\S]*setPreview\(null\)/);
 for(const path of ['pose-family-registry-store','asana-review-registry-store']){const source=await read(`src/features/yasuragi/lib/${path}.ts`);assert.ok(source.indexOf('if (root) return kclYasuragiRegistry')<source.indexOf('const token = process.env'));}
});
