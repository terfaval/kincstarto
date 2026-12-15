import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inspectDefinitionSemantics } from '../../src/features/tamayura/lib/definition-semantics.ts';
import { resolveValidatedSession, definitionContentSha256, SESSION_SCHEMA } from '../../src/features/tamayura/lib/session-resolution-core.ts';
import { CUSTOM_CUES } from '../../src/features/meditations/lib/custom-meditation-types.ts';
const cues = CUSTOM_CUES.map(c=>c.id);
const fixture = (name='metta')=>JSON.parse(readFileSync(new URL(`./fixtures/tamayura/${name}.test-only.json`,import.meta.url),'utf8'));
const node=(d,id)=>d.score.nodes.find(n=>n.id===id);
const pn=(r,id)=>r.plan.nodes.find(n=>n.id===id);
async function setup(d,preferences={},customPhraseForms) {
  const revision={revision:1,definitionSha256:await definitionContentSha256(d)};
  const config={schema:SESSION_SCHEMA,meditationId:d.identity.id,meditationRevision:1,definitionSha256:revision.definitionSha256,preferences,...(customPhraseForms===undefined?{}:{customPhraseForms})};
  return {d,config,revision};
}
async function resolve(d,preferences={},customPhraseForms,available=cues) {
  const checked=inspectDefinitionSemantics(d); assert.deepEqual(checked.issues,[]);
  const x=await setup(d,preferences,customPhraseForms);
  return resolveValidatedSession(d,x.config,x.revision,available);
}
function path(r,choices={}){const out=[];let id=r.plan.entryNodeId; while(id!==null){assert.ok(!out.includes(id));out.push(id);const n=pn(r,id);assert.ok(n);id=n.choices.length?choices[id]??n.choices[0].target:n.next;}return out;}
function reject(r,code){assert.equal(r.ok,false);assert.equal('plan' in r,false);assert.ok(r.issues.some(x=>x.code===code),JSON.stringify(r.issues));}
const groups=d=>d.variants.selectionGroups;

test('metta resolver defaults, concrete cue/offset, choices not implicit, deterministic immutable plan',async()=>{
 const d=fixture(), before=JSON.stringify(d), x=await setup(d), cfgBefore=JSON.stringify(x.config);const r=resolveValidatedSession(d,x.config,x.revision,cues);
 assert.equal(r.ok,true);assert.equal(r.plan.durationSummary.minNominalTimedSeconds,1200);assert.equal(r.plan.durationSummary.maxNominalTimedSeconds,1200);assert.equal(r.plan.durationSummary.minGuaranteedTimedSeconds,1200);
 assert.equal(pn(r,'self').events[0].offsetSeconds,90);assert.equal(pn(r,'self').events[0].cue.cueId,'windchime');assert.equal(pn(r,'difficult-choice'),undefined);assert.equal(pn(r,'self').intro.advance,'guided');
 assert.equal(pn(r,'all').persistentContent.lines[0],'Legyen minden élőlény biztonságban.');assert.equal(r.plan.presentation.layout,'dual');assert.equal(r.plan.presentation.clock,'hidden');
 assert.ok(!path(r).includes('difficult'));assert.ok(path(r).includes('friendly-alternative'));assert.equal(path(r).at(-1),'closure');const offered=await resolve(d,{difficultRecipient:'offer-at-entry'});assert.equal(pn(offered,'difficult-choice').next,null);assert.equal(pn(offered,'difficult-choice').choices.length,2);
 assert.equal(JSON.stringify(d),before);assert.equal(JSON.stringify(x.config),cfgBefore);assert.deepEqual(resolveValidatedSession(d,x.config,x.revision,cues),r);
 for(const field of ['durationKey','phraseSet','sourceRefs','essentialRefs','soundRole','fractionOfPractice','routeOverrides','attentionState'])assert.ok(!JSON.stringify(r.plan).includes(`"${field}"`),field);
 pn(r,'self').persistentContent.lines[0]='mutated';assert.equal(JSON.stringify(d),before);
});
test('all finite metta preference combinations resolve, every normal branch closes',async()=>{
 const d=fixture();let count=0;
 const custom={self:['Legyek békében.'],singular:['Légy békében.'],plural:['Legyenek békében.'],universal:['Legyen minden élőlény békében.']};
 const rev={revision:1,definitionSha256:await definitionContentSha256(d)};
 for(const dur of ['short','standard','extended'])for(const guide of ['full','short','independent'])for(const display of ['single','dual'])for(const phraseSet of ['classic-adapted','simple','custom'])for(const diff of dur==='short'?[null]:['offer-at-entry','replace-with-friendly'])for(const reminders of ['all','essential'])for(const clock of ['hidden','subtle','exact']){
  const p={durationProfile:dur,guidance:guide,display,phraseSet,reminders,clock,...(diff?{difficultRecipient:diff}:{})};const cfg={schema:SESSION_SCHEMA,meditationId:d.identity.id,meditationRevision:1,definitionSha256:rev.definitionSha256,preferences:p,...(phraseSet==='custom'?{customPhraseForms:custom}:{})};
  const r=resolveValidatedSession(d,cfg,rev,cues);assert.equal(r.ok,true,JSON.stringify(r.issues));const expected={short:600,standard:1200,extended:1800}[dur];assert.equal(r.plan.durationSummary.minNominalTimedSeconds,expected);assert.equal(r.plan.durationSummary.maxNominalTimedSeconds,expected);assert.equal(path(r).at(-1),'closure');
  if(diff==='offer-at-entry')assert.equal(path(r,{'difficult-choice':'friendly-alternative'}).at(-1),'closure');if(diff==='replace-with-friendly')assert.ok(!pn(r,'difficult'));
  if(dur==='short'){assert.ok(!('difficultRecipient' in r.effectivePreferences));assert.ok(r.inactivePreferenceKeys.includes('difficultRecipient'));assert.ok(!pn(r,'difficult-choice'));}count++;
 }
 assert.equal(count,540);
});
test('independent default removes optional events but explicit all wins; required text remains',async()=>{const d=fixture();let r=await resolve(d,{guidance:'independent'});assert.equal(r.effectivePreferences.reminders,'essential');assert.equal(pn(r,'self').events.length,0);assert.equal(pn(r,'self').intro.text,node(d,'self').intro.short);assert.equal(r.plan.durationSummary.minNominalTimedSeconds,1200);r=await resolve(d,{guidance:'independent',reminders:'all'});assert.equal(pn(r,'self').events.length,1);});
test('missing short variant falls back to full, independent variant wins when provided',async()=>{const d=fixture();delete node(d,'self').intro.short;node(d,'friendly').intro.independent='Kedves személy.';const r=await resolve(d,{guidance:'independent'});assert.equal(pn(r,'self').intro.text,node(d,'self').intro.full);assert.equal(pn(r,'friendly').intro.text,'Kedves személy.');});
test('custom forms are trimmed, all active forms required, no automatic grammar',async()=>{const d=fixture(),forms={self:['  Legyek békében. '],singular:['Légy békében.'],plural:['Legyenek békében.'],universal:['Legyen minden élőlény békében.']};const r=await resolve(d,{phraseSet:'custom'},forms);assert.equal(r.ok,true);assert.deepEqual(pn(r,'self').persistentContent.lines,['Legyek békében.']);assert.deepEqual(pn(r,'all').persistentContent.lines,forms.universal);assert.equal(forms.self[0],'  Legyek békében. ');delete forms.universal;reject(await resolve(d,{phraseSet:'custom'},forms),'custom-form');reject(await resolve(d,{phraseSet:'custom'},{...forms,universal:['<b>x</b>']}),'custom-form');reject(await resolve(d,{},forms),'unexpected-custom');});
test('unknown, inapplicable and disallowed settings fail closed',async()=>{const d=fixture();reject(await resolve(d,{bogus:'x'}),'unknown-preference');reject(await resolve(d,{durationProfile:'short',difficultRecipient:'offer-at-entry'}),'inactive-preference');reject(await resolve(d,{guidance:'notApplicable'}),'preference-value');reject(await resolve(d,{phraseSet:'custom'}),'custom-forms');});
test('session is bound to meditation id, revision and canonical digest',async()=>{const d=fixture(), x=await setup(d);for(const patch of [{meditationId:'other'},{meditationRevision:2},{definitionSha256:'0'.repeat(64)}])reject(resolveValidatedSession(d,{...x.config,...patch},x.revision,cues),'stale-session');const sorted=Object.fromEntries(Object.entries(d).reverse());assert.equal(await definitionContentSha256(sorted),x.revision.definitionSha256);node(d,'self').intro.full+='!';assert.notEqual(await definitionContentSha256(d),x.revision.definitionSha256);});
test('selected audio dependencies must be available; filtered optional cue is not needed',async()=>{const d=fixture(),available=cues.filter(c=>c!=='windchime');reject(await resolve(d,{},undefined,available),'unavailable-cue');assert.equal((await resolve(d,{reminders:'essential'},undefined,available)).ok,true);reject(await resolve(d,{reminders:'essential'},undefined,[]),'unavailable-cue');});
test('required event retained in all guidance modes; explicit offsets and time flags preserved',async()=>{const d=fixture(),e=node(d,'self').events[0];Object.assign(e,{required:true,advance:'confirm',pausePracticeClock:true,at:{seconds:30}});delete e.visibilitySeconds;const r=await resolve(d,{guidance:'independent',reminders:'essential'});assert.equal(r.ok,true);assert.equal(pn(r,'self').events[0].offsetSeconds,30);assert.equal(pn(r,'self').events[0].pausePracticeClock,true);assert.equal(pn(r,'self').events[0].advance,'confirm');});
test('15 nonempty sensory subsets preserve selected order, authored integration and actual time',async()=>{const d=fixture('sensory');const g=groups(d)[0];assert.equal(inspectDefinitionSemantics(d).routes.length,15);for(const o of g.options){const r=await resolve(d,{senses:o.id});assert.equal(r.ok,true);const p=path(r);assert.deepEqual(p.filter(id=>g.members.includes(id)),o.selectedNodeIds);assert.ok(p.includes(o.integrationNodeId??g.integrationNodeId));assert.ok(!p.includes(o.integrationNodeId?'integration':'single-integration'));assert.equal(r.plan.durationSummary.minNominalTimedSeconds,180+60*o.selectedNodeIds.length);assert.equal(r.plan.presentation.layout,'single');}});
test('body scan: authored broader and detailed paths, actual timing, no generated text',async()=>{const d=fixture('body-scan');const a=await resolve(d,{resolution:'broad'}),b=await resolve(d,{resolution:'detailed'});assert.deepEqual(path(a),['setting','feet','legs','integration','closure']);assert.deepEqual(path(b),['setting','toes','soles','ankles','thighs','integration','closure']);assert.equal(a.plan.durationSummary.maxNominalTimedSeconds,360);assert.equal(b.plan.durationSummary.maxNominalTimedSeconds,600);assert.equal(pn(b,'soles').intro.text,node(d,'soles').intro.full);});
for(const [name,mutate,code] of [
 ['unmapped selection option',d=>groups(d)[0].options.pop(),'selection-options'],
 ['selection count',d=>groups(d)[0].minimumSelected=2,'selection-count'],
 ['invalid selected order',d=>groups(d)[0].options.find(o=>o.selectedNodeIds.length===4).selectedNodeIds.reverse(),'selection-order'],
 ['unknown selected node',d=>groups(d)[0].options[0].selectedNodeIds=['missing'],'unknown-ref'],
 ['invalid integration',d=>groups(d)[0].options[0].integrationNodeId='sight','selection-integration'],
 ['selection route mismatch',d=>d.variants.routeOverrides[0].omitSections.pop(),'unreachable-node'],
 ['selected node silently omitted',d=>{const o=d.variants.routeOverrides[0];o.omitSections.push('sight');o.edgeOverrides={arrival:'single-integration','single-integration':'closure'};},'selection-route'],
 ['wrong integration before selected',d=>{const o=d.variants.routeOverrides[0];o.edgeOverrides={arrival:'single-integration','single-integration':'sight',sight:'closure'};},'selection-path'],
 ['invalid conditional custom default',d=>{d.preferences.phraseSet.defaultOverrides={'guidance:independent':'custom'};},'phrase-preference']
])test(name,()=>{const d=fixture(name.includes('custom default')?'metta':'sensory');mutate(d);const r=inspectDefinitionSemantics(d);assert.ok(r.issues.some(i=>i.code===code),JSON.stringify(r.issues));assert.deepEqual(r.routes,[]);});
test('self-paced estimates separate from timed and early advance is not guaranteed',async()=>{const d=fixture();node(d,'arrival').practice={mode:'selfPaced',estimatedSeconds:120,advanceLabel:'Tovább'};node(d,'friendly').practice.allowEarlyAdvance=true;node(d,'friendly').intro.advance='confirm';delete node(d,'friendly').intro.visibilitySeconds;for(const p of d.variants.durationProfiles){p.expectedPracticeSeconds-=p.practiceSeconds.arrival;delete p.practiceSeconds.arrival;}const r=await resolve(d);assert.equal(r.plan.durationSummary.minNominalTimedSeconds,1080);assert.equal(r.plan.durationSummary.minGuaranteedTimedSeconds,840);assert.equal(r.plan.durationSummary.hasSelfPaced,true);assert.equal(r.plan.durationSummary.minKnownSelfPacedEstimateSeconds,120);assert.equal(pn(r,'arrival').practice.mode,'selfPaced');});
test('bounded timed sequence carries automatic items and duration without unresolved key',async()=>{const d=fixture();node(d,'arrival').practice={mode:'sequence',items:[{text:'1',seconds:6},{text:'2',seconds:6}],repeatCount:2};for(const p of d.variants.durationProfiles){p.expectedPracticeSeconds+=24-p.practiceSeconds.arrival;delete p.practiceSeconds.arrival;}const r=await resolve(d);assert.equal(pn(r,'arrival').practice.durationSeconds,24);assert.equal(pn(r,'arrival').practice.repeatCount,2);assert.equal(r.plan.durationSummary.minNominalTimedSeconds,1104);});
