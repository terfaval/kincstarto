import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { MeditationDefinitionSchema, exportMeditationDefinitionSchema } from '../../src/features/tamayura/lib/meditation-definition.ts';
import { validateMeditationDefinition } from '../../src/features/tamayura/lib/validate-definition.ts';
const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/tamayura/metta.test-only.json', import.meta.url), 'utf8'));
const node = (d,id) => d.score.nodes.find(n=>n.id===id);

test('native Zod validation and semantic validation accept the test-only metta', () => {
  const d = fixture(), r = validateMeditationDefinition(d);
  assert.equal(r.ok,true,JSON.stringify(r.issues));
  assert.deepEqual(r.definition,d);
  assert.equal(r.routes.length,5);
});
test('generated JSON Schema matches native structural boundary on positive/negative fixture mutations', () => {
  const ajv = new Ajv({strict:false,allErrors:true});
  const validate = ajv.compile(exportMeditationDefinitionSchema());
  const mutations = [
    d=>d, d=>{d.schema='tamayura.meditation.v1-draft';}, d=>{d.identity.unknown=true;},
    d=>{d.attention.domains=['unknown'];}, d=>{node(d,'self').practice={mode:'timed',durationSeconds:-1};},
    d=>{node(d,'self').practice={mode:'timed',durationSeconds:1.5};}, d=>{node(d,'self').practice={mode:'timed',durationSeconds:60,durationKey:'self'};},
    d=>{node(d,'self').practice={mode:'timed',durationSeconds:null};},
    d=>{node(d,'self').events[0].at={seconds:60,fractionOfPractice:.5};},
    d=>{node(d,'self').intro.full='  ';}, d=>{d.variants.phraseSets[0].forms.unknown=['x'];},
    d=>{d.audio.cueRoles.reminder.repeat=9;}, d=>{d.score.nodes=[];},
    d=>{node(d,'arrival').practice={mode:'sequence',items:[{text:'1',seconds:6}],repeatCount:1};},
    d=>{node(d,'arrival').practice={mode:'selfPaced',estimatedSeconds:120,advanceLabel:'Tovább'};},
    d=>{d.audio.cueRoles={};},
  ];
  for(const [i,mutate] of mutations.entries()){
    const d=fixture();mutate(d);const zod=MeditationDefinitionSchema.safeParse(d).success;
    assert.equal(Boolean(validate(d)),zod,`case ${i}: ${JSON.stringify(validate.errors)}`);
    if(i===0 || i>=13) assert.equal(zod,true,`positive case ${i}`); else assert.equal(zod,false,`negative case ${i}`);
  }
});
test('combined validator rejects malformed JSON and semantic errors without returning partial definition', () => {
  for(const d of [null,{schema:'bad'}, {...fixture(),extra:1}]) {const r=validateMeditationDefinition(d);assert.equal(r.ok,false);assert.equal('definition' in r,false);}
  const d=fixture(); node(d,'self').next='missing'; const r=validateMeditationDefinition(d);
  assert.equal(r.ok,false);assert.ok(r.issues.some(i=>i.code==='unknown-ref'));assert.equal('routes' in r,false);
});

test('plain text fields reject HTML-like tags', () => {
  const d=fixture(); node(d,'self').intro.full='<b>Not plain text</b>';
  assert.equal(MeditationDefinitionSchema.safeParse(d).success,false);
});

test('native guided intro is explicit, exported, and rejects unsafe reading boundaries', () => {
  const d=fixture(), intro=node(d,'self').intro;
  assert.equal(intro.advance,'guided');
  const check=new Ajv({strict:false}).compile(exportMeditationDefinitionSchema());
  assert.equal(check(d),true);assert.equal(validateMeditationDefinition(d).ok,true);
  intro.advance='unknown';assert.equal(check(d),false);assert.equal(MeditationDefinitionSchema.safeParse(d).success,false);
  intro.advance='guided';intro.visibilitySeconds=14;const bad=validateMeditationDefinition(d);assert.equal(bad.ok,false);assert.ok(bad.issues.some(i=>i.code==='guided-intro'));
});
