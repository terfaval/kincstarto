import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ALLOWED_PROPS, AUTHORING_PROPS, buildEquipmentAuthoringPolicy, getEquipmentAuthoringWarnings, normalizePropLabel, normalizePoseProps, propLabelToSlug } from '../src/lib/yogiPropCatalog.ts';
import { buildV2AuthoringKit } from '../src/features/yasuragi/lib/practice-v2-authoring-kit.ts';
import { createAsanaStartup } from '../src/features/yasuragi/lib/asana-authoring.ts';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';
import { YASURAGI_V2_UX_DEMO } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const basic = ['jógaszőnyeg','jóga tégla','takaró','párna','heveder','szék'];
const targeted = ['hengerpárna','habhenger'];
const legacy = ['fal','ék','törölköző','csuklótámasz'];
const policy = buildEquipmentAuthoringPolicy();
const rawPoses = JSON.parse(await read('data/yogi/poses.json'));
const pose = { ...rawPoses[0], props: ['Jógatégla a kezek alá','fal','ék','bolster','habhenger','törölköző'], modifications: ['Támaszd a tenyered a falra, ha szükséges.'] };
const now = '2026-11-29T15:00:00Z';

test('EQ01: exactly six preferred and two targeted tools; four prior keys remain readable', () => {
  assert.deepEqual(policy.preferredKeys, basic);
  assert.deepEqual(policy.targetedKeys, targeted);
  assert.deepEqual(policy.authoringKeys, [...basic,...targeted]);
  assert.deepEqual(AUTHORING_PROPS, policy.authoringKeys);
  assert.deepEqual(policy.legacyKeys, legacy);
  assert.deepEqual(new Set(ALLOWED_PROPS), new Set([...basic,...targeted,...legacy]));
  assert.equal(new Set(ALLOWED_PROPS).size, ALLOWED_PROPS.length);
  assert.equal(propLabelToSlug('hengerpárna'),'hengerparna');
  assert.match(policy.editorialRules.join(' '), /fal környezeti segítség/);
});
test('EQ01: explicit bolster separates from roller; key normalization preserves legacy aliases and does not turn hands into wedge', () => {
  for (const key of ALLOWED_PROPS) assert.equal(normalizePropLabel(key), key);
  for (const value of ['bolster', 'hengerpárna (bolster)', 'jóga henger párna']) assert.equal(normalizePropLabel(value), 'hengerpárna');
  assert.equal(normalizePropLabel('Habhenger a combok között szorításra'), 'habhenger');
  assert.equal(normalizePropLabel('Jógatégla a kezek alá belépésnél'), 'jóga tégla');
  assert.equal(normalizePropLabel('kezek alá'), '');
  assert.equal(normalizePropLabel('ékpárna'), 'ék');
  assert.equal(normalizePropLabel('Csúszásgátló törölköző a tenyerek alatt'), 'törölköző');
  assert.equal(normalizePropLabel('henger/párna'), 'habhenger'); // ambiguous, retained for review; not a new inference
  assert.deepEqual(normalizePoseProps(['bolster','hengerpárna','habhenger','fal']), ['hengerpárna','habhenger','fal']);
});
test('EQ01: both new authoring exports expose the same policy; hints keep legacy separate without modifying source', () => {
  const before = structuredClone(pose);
  const kit = buildV2AuthoringKit([pose], ALLOWED_PROPS, now);
  const asanas = createAsanaStartup([pose], 'test:1', now);
  assert.deepEqual(kit.equipmentPolicy, asanas.equipmentPolicy);
  assert.deepEqual(kit.equipmentKeys, ALLOWED_PROPS);
  assert.deepEqual(kit.poses[0].equipmentHints.catalogKeys, ['jóga tégla','hengerpárna','habhenger']);
  assert.deepEqual(kit.poses[0].equipmentHints.legacyKeys, ['fal','ék','törölköző']);
  assert.deepEqual(kit.poses[0].equipmentHints.modifications, before.modifications);
  assert.deepEqual(asanas.catalogue[0].fields.props, before.props);
  assert.deepEqual(pose,before);
  const subset = buildEquipmentAuthoringPolicy(['fal','heveder','custom_key']);
  assert.deepEqual(subset.authoringKeys,['heveder']);
  assert.deepEqual(subset.unclassifiedKeys,['custom_key']);
});
test('EQ01: editorial warnings do not break legacy practice compatibility; unknown keys stay distinct', () => {
  const script = structuredClone(YASURAGI_V2_UX_DEMO);
  script.catalogue.equipmentKeys = ['fal','ék','hengerpárna'];
  const rest = script.nodes.find(n=>n.id==='rest');
  rest.guidance.equipment = [{catalogKey:'fal',tip:'Régi támaszleírás.'},{catalogKey:'hengerpárna',tip:'Ténylegesen használt támasz.'}];
  const prior = inspectPracticeV2(script,{equipmentKeys:ALLOWED_PROPS}).report;
  assert.equal(prior.ok,true);
  assert.equal(prior.warnings.some(w=>w.code.includes('EQUIPMENT')),false);
  const review = inspectPracticeV2(script,{equipmentKeys:ALLOWED_PROPS,authoringEquipmentKeys:AUTHORING_PROPS}).report;
  assert.equal(review.ok,true);
  assert.equal(review.warnings.filter(w=>w.code==='LEGACY_EQUIPMENT').length,3);
  assert.equal(review.warnings.some(w=>w.code==='UNKNOWN_EQUIPMENT'),false);
  rest.guidance.equipment.push({catalogKey:'unknown',tip:'Unknown'});
  const unknown = inspectPracticeV2(script,{equipmentKeys:ALLOWED_PROPS,authoringEquipmentKeys:AUTHORING_PROPS}).report;
  assert.equal(unknown.warnings.filter(w=>w.code==='UNKNOWN_EQUIPMENT').length,1);
});
test('EQ01: new editor, model schema, preflight and artwork use the shared vocabulary', async()=>{
  const [editor, draft, preflight, image] = await Promise.all(['src/features/yasuragi/components/YasuragiV2VisualEditor.tsx','src/app/api/admin/yogi-knowledge/draft/route.ts','src/app/api/admin/yasuragi/practices/v2/authoring-preflight/route.ts','src/features/yasuragi/components/YasuragiEquipmentImage.tsx'].map(read));
  assert.match(editor,/!AUTHORING_PROPS\.includes\(tip\.catalogKey\)/);
  assert.match(editor,/optgroup label="Alapeszközök"/);
  assert.match(editor,/optgroup label="Célzott eszközök"/);
  assert.match(draft,/props: \{ type: "array", items: \{ type: "string", enum: AUTHORING_PROPS \} \}/);
  assert.match(preflight,/authoringEquipmentKeys: AUTHORING_PROPS/);
  assert.match(image,/"hengerpárna":/);
  assert.match(image,/ALLOWED_PROPS\.includes\(label\)/);
});

test('EQ01: asana review flags newly proposed noncanonical and old keys, but preserves retained keys', () => {
  assert.deepEqual(getEquipmentAuthoringWarnings(['fal','heveder'],['fal']),[]);
  assert.equal(getEquipmentAuthoringWarnings(['fal','ék','jógatégla','unknown','hengerpárna']).length,4);
  assert.deepEqual(getEquipmentAuthoringWarnings(['heveder','jóga tégla','hengerpárna']),[]);
});
