import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { planAsanaResult, ASANA_AUTHORING_FORMAT, AsanaAuthoringError } from '../src/features/yasuragi/lib/asana-authoring.ts';
import { prepareAsanaResultApply } from '../src/features/yasuragi/lib/asana-authoring-apply.ts';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url),'utf8');
const base=JSON.parse(await read('data/yogi/poses.json')).slice(0,3);
const revision='sha256:test-u07c';
const result=(updates=[],poseProposals=[])=>({format:ASANA_AUTHORING_FORMAT,baseRevision:revision,updates,poseProposals});
const edit=(poseId,summary)=>({poseId,changes:{summary}});
const normalize=(slug)=>slug.toLowerCase();
const validate=(pose)=>pose.summary.includes('invalid')?['unsafe content']:[];
const proposal=(id,slug)=>({poseId:id,record:{...base[0],id,slug,status:'draft',content_status:'draft',validated:false,
  mannequin_angled:{prompt:'Original placeholder',asset_ref:null,status:'missing'}},illustration:{brief:'Original visual brief'}});
const prep=(source,selected,verifyNew=(item,current)=>({record:item.record,reasons:[]}))=>
  prepareAsanaResultApply(planAsanaResult(source,base,revision),base,selected,normalize,validate,verifyNew);

test('U07c: selected editorial update preserves source and all non-selected poses',()=>{
 const snapshot=structuredClone(base);
 const source=result([edit(base[0].id,'Javasolt, finomitott tanitasi szoveg.'),edit(base[1].id,'Masik javasolt szoveg.')]);
 const out=prep(source,[base[0].id]);
 assert.deepEqual(out.updated,[base[0].id]);assert.deepEqual(out.created,[]);
 assert.equal(out.poses[0].summary,'Javasolt, finomitott tanitasi szoveg.');
 assert.deepEqual(out.poses[1],base[1]); assert.deepEqual(out.poses[2],base[2]);assert.deepEqual(base,snapshot);
 for(const key of ['status','content_status','validated','mannequin_angled','mannequin_front','id','slug'])
   assert.deepEqual(out.poses[0][key],base[0][key]);
});
test('U07c: selected new pose appends one draft without overwriting originals',()=>{
 const p=proposal('pose_new_u07c','new_u07c');const out=prep(result([],[p]),[p.poseId]);
 assert.deepEqual(out.updated,[]);assert.deepEqual(out.created,[p.poseId]);
 assert.equal(out.poses.length,base.length+1);assert.deepEqual(out.poses.slice(0,base.length),base);
 assert.equal(out.poses.at(-1).status,'draft');assert.equal(out.poses.at(-1).validated,false);
 assert.equal(out.poses.at(-1).mannequin_angled.asset_ref,null);
});
test('U07c: selected mixed update and new draft are staged together, never separately committed',()=>{
 const p=proposal('pose_new_u07c','new_u07c');const out=prep(result([edit(base[0].id,'Finomitott bemutatas.')],[p]),[p.poseId,base[0].id]);
 assert.deepEqual(out.created,[p.poseId]);assert.deepEqual(out.updated,[base[0].id]);assert.equal(out.poses.length,base.length+1);
});
test('U07c: duplicate/unknown/empty/out-of-range selected ids are fail-closed',()=>{
 const r=result([edit(base[0].id,'A')]);
 for(const selected of [[],[base[0].id,base[0].id],['unknown'],[123],new Array(49).fill('x')])
  assert.throws(()=>prep(r,selected),AsanaAuthoringError);
});
test('U07c: invalid selected update aborts entire selection, but unselected invalid remains ignored',()=>{
 const r=result([edit(base[0].id,'invalid text'),edit(base[1].id,'Fine editorial update.')]);
 assert.throws(()=>prep(r,[base[0].id,base[1].id]),/unsafe content/);
 assert.deepEqual(prep(r,[base[1].id]).updated,[base[1].id]);
});
test('U07c: proposal collisions among selected records abort without side effects',()=>{
 const p=proposal('pose_new_u07c','new_u07c');const q=proposal('pose_second_u07c','new_u07c');
 const original=JSON.stringify(base);
 assert.throws(()=>prep(result([],[p,q]),[p.poseId,q.poseId]),/ütközik/);
 assert.equal(JSON.stringify(base),original);
 assert.throws(()=>prep(result([],[proposal(base[1].id,'fresh_u07c')]),[base[1].id]),/ütközik/);
});
test('U07c: canonical proposal assessment rejects unsafe and malformed draft',()=>{
 const p=proposal('pose_new_u07c','new_u07c');
 assert.throws(()=>prep(result([],[p]),[p.poseId],()=>({record:null,reasons:['unsafe'] })),/unsafe/);
 assert.throws(()=>planAsanaResult({...result(),baseRevision:'stale'},base,revision),/revíziója/);
});
test('U07c: protected route revalidates live result, has origin/auth, one CAS commit and no publication',async()=>{
 const route=await read('src/app/api/admin/yasuragi/asanas/authoring/apply/route.ts');
 const preflight=await read('src/app/api/admin/yasuragi/asanas/authoring/route.ts');
 assert.match(route,/requireAdmin\(request\)/);assert.match(route,/readPoseSnapshot\(\)/);
 assert.match(route,/revision !== body.expectedRevision/);
 assert.match(route,/planAsanaResult\(body.result, poses, revision\)/);
 assert.match(route,/prepareAsanaResultApply/);
 assert.match(route,/PoseSchema.safeParse/);assert.match(route,/validatePoseQuality/);
 assert.match(route,/assessV2PoseProposal/);assert.match(route,/store.savePoses\(staged.poses, revision\)/);
 assert.match(route,/PoseRevisionConflict/);assert.match(route,/body.confirm !== true/);
 assert.doesNotMatch(route,/savePracticeV2Draft|publishPractice|deletePose|writeCollection/);
 assert.doesNotMatch(preflight,/savePoses\(/);
});
test('U07c: user must select and confirm; busy, dirty and stale block submit',async()=>{
 const ui=await read('src/features/yasuragi/components/YasuragiAsanaAuthoring.tsx');
 const parent=await read('src/features/yasuragi/components/YasuragiAsanaStudio.tsx');
 const css=await read('src/features/yasuragi/styles/YasuragiAsanaAuthoring.module.css');
 assert.match(ui,/selected.length === 0 \|\| !acknowledge/);
 assert.match(ui,/window.confirm/);
 assert.match(ui,/disabled=\{busy \|\| !canApply \|\| entry.state !== "ready"\}/);
 assert.match(ui,/onApplied\(\)/);assert.match(ui,/expectedRevision: preview.baseRevision/);
 assert.match(parent,/canApply=\{!dirty && !imageFile && !busy && !loading\}/);
 assert.match(css,/max-width: 420px/);
});
