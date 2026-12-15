import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { CUSTOM_CUES } from '../../src/features/meditations/lib/custom-meditation-types.ts';
import { MeditationDefinitionSchema, exportMeditationDefinitionSchema } from '../../src/features/tamayura/lib/meditation-definition.ts';
import { validateMeditationDefinition } from '../../src/features/tamayura/lib/validate-definition.ts';
import { SessionConfigurationSchema, exportSessionConfigurationSchema, resolveSession } from '../../src/features/tamayura/lib/resolve-session.ts';
import { definitionContentSha256, SESSION_SCHEMA } from '../../src/features/tamayura/lib/session-resolution-core.ts';
import { validatePlaybackPlan, PlaybackPlanSchema, exportPlaybackPlanSchema } from '../../src/features/tamayura/lib/playback-plan.ts';
const names=['breath-count','wang','shikantaza','zuowang','metta','japa','analytical','body-scan','defusion','sensory'];
const fixture=n=>JSON.parse(readFileSync(new URL(`./fixtures/tamayura/${n}.test-only.json`,import.meta.url),'utf8'));
const cues=CUSTOM_CUES.map(c=>c.id),cat={cueIds:cues,openingAvailable:false,backgroundAssetIds:[]};
const ajv=new Ajv({strict:false});
const defCheck=ajv.compile(exportMeditationDefinitionSchema()),sessionCheck=ajv.compile(exportSessionConfigurationSchema()),planCheck=ajv.compile(exportPlaybackPlanSchema());
const custom={self:['Legyek békében.'],singular:['Légy békében.'],plural:['Legyenek békében.'],universal:['Legyen minden élőlény békében.']};
function* combinations(prefs,values={}){
 const key=Object.keys(prefs).find(k=>!Object.hasOwn(values,k)&&Object.keys(prefs[k].appliesWhen??{}).every(dep=>Object.hasOwn(values,dep)));
 if(!key){assert.equal(Object.keys(values).length,Object.keys(prefs).length);yield Object.fromEntries(Object.entries(values).filter(([,v])=>v!==null));return;}
 const p=prefs[key],active=Object.entries(p.appliesWhen??{}).every(([dep,allowed])=>allowed.includes(values[dep]));
 for(const v of active?p.allowed:[null])yield* combinations(prefs,{...values,[key]:v});
}
for(const name of names)test(`native schema parity and public resolution: ${name}`,async()=>{
 const d=fixture(name),checked=validateMeditationDefinition(d);assert.equal(checked.ok,true,JSON.stringify(checked.issues));assert.deepEqual(checked.definition,d);assert.equal(defCheck(d),true,JSON.stringify(defCheck.errors));
 const bad={...d,schema:'tamayura.meditation.v2'};assert.equal(MeditationDefinitionSchema.safeParse(bad).success,false);assert.equal(defCheck(bad),false);
 const rev={revision:1,definitionSha256:await definitionContentSha256(d)};
 // Test defaults through the public trust boundary, then each finite configuration.
 for(const preferences of [{},...combinations(d.preferences)]){
  const cfg={schema:SESSION_SCHEMA,meditationId:d.identity.id,meditationRevision:1,definitionSha256:rev.definitionSha256,preferences,...(preferences.phraseSet==='custom'?{customPhraseForms:custom}:{})};
  assert.equal(sessionCheck(cfg),true,JSON.stringify(sessionCheck.errors));assert.equal(SessionConfigurationSchema.safeParse(cfg).success,true);
  const r=await resolveSession(d,cfg,rev,cues);assert.equal(r.ok,true,`${name} ${JSON.stringify(preferences)} ${JSON.stringify(r.issues)}`);assert.equal(validatePlaybackPlan(r.plan,cat).ok,true);assert.equal(planCheck(r.plan),true,JSON.stringify(planCheck.errors));assert.equal(PlaybackPlanSchema.safeParse(r.plan).success,true);
 }
});
