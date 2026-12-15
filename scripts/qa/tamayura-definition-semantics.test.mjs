import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inspectDefinitionSemantics } from '../../src/features/tamayura/lib/definition-semantics.ts';
import { definitionJsonGuard } from '../../src/features/tamayura/lib/definition-json-boundary.ts';

// Only this suite bypasses structural parsing: all test mutations preserve shape
// unless explicitly passed to the JSON guard. No real catalogue or storage IO.
const raw = readFileSync(new URL('./fixtures/tamayura/metta.test-only.json', import.meta.url), 'utf8');
const fixture = () => JSON.parse(raw);
const node = (d, id) => d.score.nodes.find(n => n.id === id);
const profile = (d, id) => d.variants.durationProfiles.find(p => p.id === id);
const check = d => inspectDefinitionSemantics(d);
function rejected(name, change, code) {
  test(name, () => {
    const d = fixture(); change(d);
    const result = check(d);
    assert.ok(result.issues.some(i => i.code === code), JSON.stringify(result.issues));
    assert.deepEqual(result.routes, []);
  });
}

test('metta: five route configurations, seven complete paths, 600/1200/1800 seconds, immutable and deterministic', () => {
  const d = fixture(), before = JSON.stringify(d);
  const r = check(d);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.routes.map(x => [x.durationProfileId, x.routeOverrideIds.join(','), x.normalPathCount, x.minTimedSeconds, x.maxTimedSeconds]), [
    ['short', '', 1, 600, 600], ['standard', '', 2, 1200, 1200], ['standard', 'replace-with-friendly', 1, 1200, 1200],
    ['extended', '', 2, 1800, 1800], ['extended', 'replace-with-friendly', 1, 1800, 1800],
  ]);
  assert.equal(r.routes.reduce((sum, x) => sum + x.normalPathCount, 0), 7);
  assert.equal(JSON.stringify(d), before);
  assert.deepEqual(check(d), r);
  assert.equal(d.editorial.sourceVerification, 'pending');
  assert.equal(d.audio.verification, 'pending');
});
test('node array order is not practice order', () => {
  const a = fixture(), b = fixture(); b.score.nodes.reverse();
  assert.deepEqual(check(a), check(b));
});
rejected('duplicate section ID', d => d.score.nodes.push(structuredClone(node(d, 'self'))), 'duplicate');
rejected('unknown anchor', d => { node(d, 'self').attentionState.anchors[0].anchorRef = 'unknown'; }, 'unknown-ref');
rejected('unknown next', d => { node(d, 'self').next = 'missing'; }, 'unknown-ref');
rejected('unknown choice target', d => { node(d, 'difficult-choice').choices[0].target = 'missing'; }, 'unknown-ref');
rejected('entry requires confirmation', d => { node(d, 'setting').intro = null; }, 'entry');
rejected('normal closure cannot have outgoing edge', d => { node(d, 'closure').next = 'self'; }, 'closure-shape');
rejected('early closure is not a normal target', d => { node(d, 'all').next = 'early-closure'; }, 'route-target');
rejected('unbounded cycle', d => { node(d, 'all').next = 'self'; }, 'cycle');
rejected('omitted closure', d => { profile(d, 'short').omitSections.push('closure'); }, 'omit-boundary');
rejected('short path must explicitly reconnect omitted choice', d => { profile(d, 'short').edgeOverrides = {}; }, 'route-target');
rejected('never-reached active node', d => { d.score.nodes.push({...structuredClone(node(d, 'self')), id: 'stray', events: []}); }, 'unreachable-node');
rejected('essential element not covered', d => { d.editorial.essentialElements.push({ id: 'missing-essential', description: 'Fixture only' }); }, 'essential-omission');
rejected('required instruction not auto-dismissed', d => { node(d, 'self').intro.advance = 'auto'; node(d, 'self').intro.visibilitySeconds = 12; }, 'intro-advance');
rejected('optional event cannot bear essential refs', d => { node(d, 'self').events[0].essentialRefs = ['benevolent-intention']; }, 'optional-essential');
rejected('required text must pause and confirm', d => { node(d, 'self').events[0].required = true; }, 'required-event');
rejected('fraction rounds to zero on short route', d => { node(d, 'self').events[0].at = { fractionOfPractice: .001 }; }, 'event-offset');
rejected('event at end of short hold', d => { node(d, 'self').events[0].at = { seconds: 120 }; }, 'event-offset');
rejected('overlapping reminder', d => { const e = node(d, 'self').events[0]; node(d, 'self').events.push({...e, id:'overlap',at:{seconds:65}}); }, 'event-overlap');
rejected('event overruns hold', d => { node(d, 'self').events[0].at = {seconds: 115}; }, 'event-overlap');
rejected('missing duration', d => { delete profile(d, 'short').practiceSeconds.self; }, 'duration-missing');
rejected('incorrect advertised time', d => { profile(d, 'short').expectedPracticeSeconds = 601; }, 'duration-total');
rejected('bad cue ID', d => { d.audio.cueRoles.reminder.cueId = 'imaginary'; }, 'cue-id');
rejected('missing role binding', d => { delete d.audio.cueRoles.reminder; }, 'cue-role');
rejected('unverified sources cannot be promoted by empty evidence', d => { d.editorial.sourceVerification = 'verified'; }, 'sources');
rejected('missing universal phrase form', d => { delete d.variants.phraseSets[0].forms.universal; }, 'phrase-form');
rejected('phrase must match active anchor form', d => { node(d, 'all').persistentContent.form = 'self'; }, 'phrase-anchor');
rejected('custom option must have an explicit policy', d => { delete d.preferences.phraseSet.customPolicy; }, 'custom-policy');
rejected('notApplicable is not a permitted default', d => { d.preferences.difficultRecipient.default = 'notApplicable'; }, 'preference-default');
rejected('cyclic preference dependency', d => { d.preferences.durationProfile.appliesWhen = { difficultRecipient: ['offer-at-entry'] }; }, 'preference-cycle');
rejected('unreachable override', d => { d.variants.routeOverrides[0].appliesWhen.durationProfile = 'short'; }, 'unreachable-override');
rejected('conflicting route overrides', d => { d.variants.routeOverrides.push({id:'conflict',appliesWhen:{difficultRecipient:'replace-with-friendly'},omitSections:[],edgeOverrides:{neutral:'difficult'}}); }, 'edge-conflict');
rejected('unknown coverage pair', d => { d.attention.coveragePairs.push({domain:'sight',operation:'repeat'}); }, 'coverage-pair');
rejected('during-practice transfer fails closed until time semantics are defined', d => { node(d, 'difficult-choice').choices.forEach(c => {c.when='duringPractice';}); }, 'unsupported-choice');
rejected('required reminder cannot be skipped by early advance', d => { const n=node(d,'self'); n.practice.allowEarlyAdvance=true; Object.assign(n.events[0],{required:true,advance:'confirm',pausePracticeClock:true}); delete n.events[0].visibilitySeconds; }, 'early-essential');
rejected('self-paced estimate is not a fractional clock', d => { node(d, 'self').practice={mode:'selfPaced',estimatedSeconds:120,advanceLabel:'Tovább'}; }, 'event-offset');
test('bounded timed sequence is real practice time, not breath sensing; no manual counting', () => {
  const d = fixture(), n = node(d,'arrival');
  n.practice = {mode:'sequence',items:Array.from({length:10},(_,i)=>({text:String(i+1),seconds:6})),repeatCount:2};
  for(const p of d.variants.durationProfiles){ const old=p.practiceSeconds.arrival; delete p.practiceSeconds.arrival; p.expectedPracticeSeconds += 120-old; }
  assert.deepEqual(check(d).issues,[]);
});
test('open silent practice needs no anchor; self-paced estimate not added to timed total', () => {
  const d = fixture(), n = node(d,'arrival');
  n.attentionState.anchors = []; n.practice={mode:'selfPaced',estimatedSeconds:180,advanceLabel:'Tovább'};
  for(const p of d.variants.durationProfiles){ p.expectedPracticeSeconds -= p.practiceSeconds.arrival; delete p.practiceSeconds.arrival; }
  const r=check(d); assert.deepEqual(r.issues,[]); assert.ok(r.routes.every(x=>x.hasSelfPaced));
});
test('JSON boundary rejects cycles, non-finite numbers, getters, dangerous keys, oversized strings and sparse arrays', () => {
  assert.equal(definitionJsonGuard(fixture()),null);
  const c={};c.c=c;
  const getter={};Object.defineProperty(getter,'x',{enumerable:true,get(){throw new Error('never call');}});
  for(const invalid of [c,{x:NaN},{x:Infinity},{x:undefined},getter,JSON.parse('{"__proto__":{}}'),{x:'é'.repeat(300_000)},new Array(3)]) assert.ok(definitionJsonGuard(invalid));
});

rejected('guided reading cannot be skipped by early advance', d => { node(d, 'self').practice.allowEarlyAdvance = true; }, 'guided-intro');
rejected('guided reading requires at least fifteen seconds', d => { node(d, 'self').intro.visibilitySeconds = 14; }, 'guided-intro');
rejected('guided reading cannot occupy the whole hold', d => { node(d, 'self').intro.visibilitySeconds = 120; }, 'guided-intro');
rejected('guided reading cannot overlap an event', d => { node(d, 'self').events[0].at = {seconds: 10}; }, 'event-overlap');
