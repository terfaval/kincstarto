import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {blankReview,reviewRows} from '../src/features/yasuragi/lib/asana-review-workspace.ts';
import {parseHistoricalDraft,makeReviewDraft,reconcileReviews,parseRegistry} from '../src/features/yasuragi/lib/asana-review-persistence.ts';
import {getReviewRegistry,saveReviewRegistry,ReviewRegistryConflict,ReviewRegistryInputError} from '../src/features/yasuragi/lib/asana-review-registry.ts';
import {localFamilyRegistryBackend} from '../src/features/yasuragi/lib/pose-family-registry.ts';
const base=JSON.parse(await readFile(new URL('../data/yogi/poses.json',import.meta.url),'utf8'))[0];
const pose=(id,ref)=>({...base,id,mannequin_front:undefined,mannequin_angled:{...base.mannequin_angled,asset_ref:ref}});
const poses=[pose('a','/yogi-images/a.png'),pose('b','/yogi-images/b.png'),pose('c',null),pose('d','/yogi-images/d.png')];
const rows=reviewRows(poses);const hash='a'.repeat(64);
const entries=rows.map(row=>({...blankReview(row,row.assetRef?hash:null),notes:'historic '+row.poseId}));
const draft=makeReviewDraft('r1',entries);
const catalogue=async()=>({poses,revision:'r1'});
function memory(){let state=null,n=0;return {kind:'local',read:async()=>state,compareAndSwap:async(raw,expected)=>{if((state?.version??null)!==expected)throw new ReviewRegistryConflict();state={raw,version:`v${++n}`};return state.version;}};}
test('historical v1 draft retains decisions, transform and source ID without current catalogue',()=>{
 const entry={...entries[0],role:'illustration',action:'rescale',sourceExportId:'32d31e6c-b0ba-4251-a46e-74dacc00b46f',proposedTransform:{scalePercent:85,offsetX:0,offsetY:0}};
 const input=makeReviewDraft('old',[entry]);assert.deepEqual(parseHistoricalDraft(input),input);
 for(const invalid of [makeReviewDraft('old',[entry,entry]),makeReviewDraft('old',[{...entry,key:'wrong'}]),makeReviewDraft('old',[{...entry,checksum:'x'}]),{...input,proposalOnly:false}])assert.throws(()=>parseHistoricalDraft(invalid));
});
test('rebase keeps identical image, expires reference, hash, missing transition and removed slots independently',async()=>{
 const newRows=reviewRows([poses[0],pose('b','/yogi-images/b-new.png'),pose('c','/yogi-images/c.png'),poses[3]]);
 const result=await reconcileReviews(draft,newRows,async row=>row.poseId==='d'?'b'.repeat(64):hash);
 assert.deepEqual(result.active,[entries[0]]);assert.deepEqual(result.stale.map(r=>r.reason),['reference_changed','reference_changed','checksum_changed']);
 const removed=await reconcileReviews(draft,rows.slice(0,3),async()=>hash);assert.equal(removed.active.length,3);assert.equal(removed.stale[0].reason,'slot_removed');
 assert.deepEqual(draft.reviews,entries);
});
test('unavailable is distinct from mismatch, never silently accepted; abort propagates',async()=>{
 const result=await reconcileReviews(draft,rows,async row=>{if(row.poseId==='a')throw Error('offline');return hash;});assert.equal(result.active.length,3);assert.equal(result.stale[0].reason,'unavailable');
 await assert.rejects(reconcileReviews(draft,rows,async()=>hash,AbortSignal.abort()));
});
test('first save and reload are CAS-protected and do not write canonical catalogue',async()=>{
 const backend=memory(),before=JSON.stringify(poses);assert.deepEqual(await getReviewRegistry(backend),{version:null,savedAt:null,draft:null});
 const saved=await saveReviewRegistry(backend,{expectedVersion:null,draft},catalogue);assert.deepEqual(saved,await getReviewRegistry(backend));assert.deepEqual(saved.draft,draft);assert.equal(JSON.stringify(poses),before);
 await assert.rejects(saveReviewRegistry(backend,{expectedVersion:null,draft},catalogue),ReviewRegistryConflict);
 const next=await saveReviewRegistry(backend,{expectedVersion:saved.version,draft:makeReviewDraft('r1',[entries[0]])},catalogue);assert.notEqual(saved.version,next.version);assert.equal(next.draft.reviews.length,1);
});
test('server rejects stale catalogue, wrong refs, invalid requests and writes nothing',async()=>{
 const backend=memory();await assert.rejects(saveReviewRegistry(backend,{expectedVersion:null,draft:{...draft,catalogueRevision:'old'}},catalogue),ReviewRegistryConflict);
 await assert.rejects(saveReviewRegistry(backend,{expectedVersion:null,draft:makeReviewDraft('r1',[{...entries[0],assetRef:'/yogi-images/other.png'}])},catalogue),ReviewRegistryInputError);
 await assert.rejects(saveReviewRegistry(backend,{expectedVersion:null,draft,publish:true},catalogue),ReviewRegistryInputError);
 let calls=0;await assert.rejects(saveReviewRegistry(backend,{expectedVersion:null,draft},async()=>++calls===1?catalogue():{poses:[],revision:'r1'}),ReviewRegistryConflict);
 assert.equal((await getReviewRegistry(backend)).version,null);
});
test('actual local private backend persists across instances and rejects stale concurrent save',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'asana-review-'));try{const path=join(dir,'private','qa.json');const a=localFamilyRegistryBackend(path),b=localFamilyRegistryBackend(path);
 const results=await Promise.allSettled([saveReviewRegistry(a,{expectedVersion:null,draft},catalogue),saveReviewRegistry(b,{expectedVersion:null,draft},catalogue)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected').length,1);
 const saved=await getReviewRegistry(b);assert.deepEqual(saved.draft,draft);assert.equal(parseRegistry(saved).version,saved.version);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('corrupt registry/readback uncertainty fail closed',async()=>{
 await assert.rejects(getReviewRegistry({kind:'local',read:async()=>({raw:'{}',version:'x'}),compareAndSwap:async()=>{throw Error('unexpected');}}));
 let reads=0;await assert.rejects(saveReviewRegistry({kind:'local',read:async()=>{reads++;return null;},compareAndSwap:async()=> 'v1'},{expectedVersion:null,draft},catalogue),/visszaolvasása/);assert.equal(reads,2);
 assert.throws(()=>parseRegistry({version:null,savedAt:null,draft}));
});
test('private route has admin/origin guards, independent CAS storage and no catalogue mutation',async()=>{
 const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');const route=await read('src/app/api/admin/yasuragi/asanas/review-registry/route.ts');const store=await read('src/features/yasuragi/lib/asana-review-registry-store.ts');const ui=await read('src/features/yasuragi/components/YasuragiAsanaReviewWorkspace.tsx');
 assert.match(route,/requireAdmin\(\)/);assert.match(route,/requireAdmin\(request\)/);assert.match(route,/readPoseSnapshot/);assert.doesNotMatch(route,/savePose|publishPose|uploadImage/);
 assert.match(store,/yasuragi\/asana-review-registry\/current-v1.json/);assert.match(store,/assertYasuragiPrivateBlobIsolation/);assert.match(store,/ifMatch: expectedVersion/);assert.match(store,/allowOverwrite: false/);assert.match(store,/NODE_ENV === "production"/);
 assert.match(ui,/readReviewRegistry\(task.signal\)/);assert.match(ui,/Korábbi audit letöltése/);assert.match(ui,/QA mentése/);
});
