import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { assessV2ProjectDraftIntake, checkU04Baseline, u04ReviewFingerprint } from '../src/features/yasuragi/lib/practice-v2-project-commit.ts';
const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const norm = slug => slug.trim().toLowerCase().replaceAll(' ', '_');
const proposal = (id, slug) => ({poseId:id,record:{id,slug,name_hu:id},illustration:{brief:'Gyakorló képi brief részletes leírása.'}});
const old = {draftId:'1795452853074-7f31f211-d0b9-45fa-b562-4c18fe0a5642.json',sha256:'a'.repeat(64)};
const other = {draftId:'1795452853075-7f31f211-d0b9-45fa-b562-4c18fe0a5642.json',sha256:'b'.repeat(64)};

test('U04: a U03-ban átvett draft póz elismert, nem hamis slugütközés',()=>{
 const x=assessV2ProjectDraftIntake([proposal('uj_pose','UJ POSE')],[{id:'uj_pose',slug:'uj_pose',name_hu:'Új póz'}],['uj_pose'],[],norm);
 assert.equal(x.ready,true);assert.equal(x.proposals[0].state,'received');assert.deepEqual(x.missingRequiredIds,[]);
});
test('U04: át nem vett, ütköző vagy hibás póz nem enged mentést',()=>{
 assert.equal(assessV2ProjectDraftIntake([proposal('uj_pose','uj_pose')],[],['uj_pose'],[],norm).proposals[0].state,'missing');
 assert.equal(assessV2ProjectDraftIntake([proposal('uj_pose','uj_pose')],[{id:'más',slug:'uj_pose',name_hu:'más'}],[],[],norm).proposals[0].state,'collision');
 assert.equal(assessV2ProjectDraftIntake([proposal('uj_pose','egyeb')],[{id:'uj_pose',slug:'mas',name_hu:'más'}],[],[],norm).proposals[0].state,'collision');
 assert.equal(assessV2ProjectDraftIntake([proposal('uj_pose',null)],[],[],[],norm).proposals[0].state,'invalid');
});
test('U04: kötelező hiány blokkol, opcionális hiány nem változtatja meg az útvonalat',()=>{
 const a=assessV2ProjectDraftIntake([],[{id:'required',slug:'req',name_hu:'R'}],['required'],['optional'],norm);
 assert.equal(a.ready,true);assert.deepEqual(a.missingOptionalIds,['optional']);
 assert.equal(assessV2ProjectDraftIntake([],[],['required'],[],norm).ready,false);
});
test('U04: alapverzió egyezzen az utolsó, változatlan gyakorlásverzióval',()=>{
 assert.equal(checkU04Baseline(old,old,true),null);
 assert.match(checkU04Baseline(old,other,true),/alapverzió/);
 assert.match(checkU04Baseline(old,old,false),/másik gyakorlás/);
 assert.match(checkU04Baseline(null,old,true),/létezik tervezet/);
 assert.match(checkU04Baseline(old,null,true),/nem található/);
 assert.equal(checkU04Baseline(null,null,true),null);
});
test('U04: mentés előtti lenyomat változik katalógus- vagy előzményváltozáskor',()=>{
 const assessment=assessV2ProjectDraftIntake([],[],[],[],norm);
 const payload={projectSha256:'c'.repeat(64),catalogueRevision:'r1',latest:old,practiceSha256:'d'.repeat(64),assessment};
 const a=u04ReviewFingerprint(payload);
 assert.equal(a.length,64);assert.equal(a,u04ReviewFingerprint({...payload}));
 assert.notEqual(a,u04ReviewFingerprint({...payload,catalogueRevision:'r2'}));
 assert.notEqual(a,u04ReviewFingerprint({...payload,latest:other}));
 assert.notEqual(a,u04ReviewFingerprint({...payload,assessment:{...assessment,ready:false}}));
});
test('U04: privát endpoint kizárólag megőrzött projektből olvas és ment',async()=>{
 const api=await read('src/app/api/admin/yasuragi/practices/v2/authoring-commit/route.ts');
 assert.match(api,/requireAdmin\(request\)/);assert.match(api,/readV2AuthoringProject\(body.projectId\)/);
 assert.match(api,/project.sha256 !== body.projectSha256/);assert.match(api,/PoseSchema.safeParse/);
 assert.match(api,/readPoseSnapshot\(\)/);assert.match(api,/inspectPracticeV2/);
 assert.match(api,/checkU04Baseline/);assert.match(api,/latestForPractice/);
 assert.match(api,/u04ReviewFingerprint/);assert.match(api,/body.confirm !== true/);
 assert.match(api,/reviewSha256 !== body.reviewSha256/);assert.match(api,/savePracticeV2Draft\(script\)/);
 assert.doesNotMatch(api,/savePoses|saveV2AuthoringProject|savePracticeRelease|publishPractice|approval/);
 assert.match(api,/publication: "not_supported"/);
});
test('U04: történetlapozás hiányos vagy túl hosszú előzménynél zárva marad',async()=>{
 const api=await read('src/app/api/admin/yasuragi/practices/v2/authoring-commit/route.ts');
 assert.match(api,/MAX_HISTORY_PAGES/);assert.match(api,/if \(!page.hasMore\) return latest/);
 assert.match(api,/seen.has\(page.nextCursor\)/);assert.match(api,/throw new Error\("Túl sok privát tervezet/);
});
test('U04: külön előellenőrzés, megerősítés, állapotjelzés és mobil érintési cél',async()=>{
 const ui=await read('src/features/yasuragi/components/YasuragiV2ProjectCommit.tsx');
 const admin=await read('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx');
 const css=await read('src/features/yasuragi/styles/YasuragiV2DraftAdmin.module.css');
 assert.match(ui,/window.confirm/);assert.match(ui,/reviewSha256: review!/);assert.match(ui,/setApproved/);
 assert.match(ui,/onSaved\(data.draftId\)/);assert.match(ui,/review.ready/);
 assert.match(admin,/selectedProject && <YasuragiV2ProjectCommit/);
 assert.match(css,/\.projectCommit/);assert.match(css,/max-width:420px/);
});
test('U04: korábbi szerződések érintetlenek; csak új, privát mentési útvonal',async()=>{
 const oldApi=await read('src/app/api/admin/yasuragi/practices/v2/route.ts');
 const oldStore=await read('src/features/yasuragi/lib/practice-v2-draft-store.ts');
 const preflight=await read('src/app/api/admin/yasuragi/practices/v2/authoring-preflight/route.ts');
 assert.match(oldApi,/action !== "preview" && payload.action !== "save"/);
 assert.match(oldStore,/allowOverwrite: false/);assert.match(oldStore,/flag: "wx"/);
 assert.match(preflight,/Read-only/);
});
