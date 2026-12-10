import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { YASURAGI_V2_UX_DEMO } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';
import { buildV2AuthoringKit } from '../src/features/yasuragi/lib/practice-v2-authoring-kit.ts';
import { parseV2AuthoringSource, inspectV2AuthoringStructure, buildV2PoseDependencies, compareV2PracticeVersions } from '../src/features/yasuragi/lib/practice-v2-authoring-bridge.ts';
const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const script = () => structuredClone(YASURAGI_V2_UX_DEMO);
const wrapped = (practice = script(), proposals = []) => ({ format: 'yasuragi.authoring.v2', status: 'draft', projectId: 'v2_authoring_test', practice, poseProposals: proposals });
const proposal = (id = 'new_pose') => ({ poseId: id, record: { id, slug: id }, illustration: { brief: 'Részletes, eredeti ászanaillusztrációs brief a pózhoz.' } });

test('U01: direct v2 and unified v2 use the SAME real v2 structural validator', () => {
  const direct = inspectV2AuthoringStructure(script());
  const unified = inspectV2AuthoringStructure(wrapped());
  assert.equal(direct.parsed.kind, 'direct');
  assert.equal(unified.parsed.kind, 'unified');
  assert.equal(direct.validation.report.ok, true);
  assert.deepEqual(direct.validation.report.requiredPoseIds, unified.validation.report.requiredPoseIds);
  assert.equal(direct.validation.report.availableRouteCount, unified.validation.report.availableRouteCount);
});

test('U01: old v1 and an unrecognized format never auto-migrate into v2', () => {
  for (const value of [{ format: 'yasuragi.authoring.v1' }, { format: 'yasuragi.practice.v1' }, null]) {
    const result = inspectV2AuthoringStructure(value);
    assert.equal(result.parsed.kind, 'unsupported');
    assert.equal(result.validation.report.ok, false);
  }
});

test('U01: envelope is strict and cannot provide hidden publishing flags', () => {
  const invalid = wrapped(); invalid.publish = true;
  assert.ok(parseV2AuthoringSource(invalid).errors.some(error => error.code === 'UNKNOWN_FIELD'));
  const active = wrapped(); active.status = 'active';
  assert.ok(parseV2AuthoringSource(active).errors.some(error => error.code === 'STATUS'));
  const duplicate = wrapped(script(), [proposal(), proposal()]);
  assert.ok(parseV2AuthoringSource(duplicate).errors.some(error => error.code === 'POSE_ID'));
  const bad = wrapped(script(), [proposal('one')]); bad.poseProposals[0].illustration.brief = 'rövid';
  assert.ok(parseV2AuthoringSource(bad).errors.length);
});

test('U01: maximum 32 proposal documents, invalid ID and oversized envelope fail closed', () => {
  assert.equal(parseV2AuthoringSource(wrapped(script(), Array.from({ length: 32 }, (_, n) => proposal(`p_${n}`)))).errors.length, 0);
  assert.ok(parseV2AuthoringSource(wrapped(script(), Array.from({ length: 33 }, (_, n) => proposal(`p_${n}`)))).errors.length);
  assert.ok(parseV2AuthoringSource({ ...wrapped(), projectId: '../x' }).errors.length);
});

test('U01: dependency view separates illustrated active, image missing, draft, proposal and missing', () => {
  const result = buildV2PoseDependencies({ requiredPoseIds: ['a', 'b', 'c', 'd', 'e'], optionalPoseIds: ['f'] }, [
    { id:'a', name_hu:'A', status:'active', validated:false, imageUrl:'/a.webp' },
    { id:'b', name_hu:'B', status:'active', validated:false, imageUrl:null },
    { id:'c', name_hu:'C', status:'draft', validated:false, imageUrl:null },
    { id:'f', name_hu:'F', status:'active', validated:true, imageUrl:'/f.webp' },
  ], [{ poseId:'d', nameHu:'D javaslat' }]);
  assert.deepEqual(result.map(item => item.state), ['active_illustrated','active_no_image','inactive','proposed','missing','active_illustrated']);
  assert.equal(result[4].label, 'e');
  assert.equal(result[5].required, false);
  assert.equal(result[0].validated, false);
});

test('U01: immutable baseline comparison returns only changed node IDs and metadata flags', () => {
  const original = script(); const modified = script();
  modified.version = 'u01-draft'; modified.title += ' új'; modified.nodes[0].name += ' módosított';
  const delta = compareV2PracticeVersions(modified, original, '1699999999999-aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa.json');
  assert.equal(delta.changed, true);
  assert.equal(delta.samePracticeId, true);
  assert.equal(delta.changedNodeIds.length, 1);
  assert.equal(delta.addedNodeIds.length, 0);
  assert.equal(delta.versionChanged, true);
  assert.equal(JSON.stringify(original), JSON.stringify(script()));
});

test('U01: JSON object key reordering alone is not reported as a semantic change', () => {
  const first = script();
  const next = structuredClone(first);
  next.catalogue = Object.fromEntries(Object.entries(next.catalogue).reverse());
  next.nodes[0] = Object.fromEntries(Object.entries(next.nodes[0]).reverse());
  const delta = compareV2PracticeVersions(next, first, '1699999999999-aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa.json');
  assert.equal(delta.changed, false);
  assert.equal(delta.changedNodeIds.length, 0);
  assert.equal(delta.metadataChanged, false);
});

test('U01: protected preflight is read-only, bounded, no saved proposals or release', async () => {
  const route = await read('src/app/api/admin/yasuragi/practices/v2/authoring-preflight/route.ts');
  assert.match(route, /requireAdmin\(request\)/);
  assert.match(route, /MAX_BYTES = 600_000/);
  assert.match(route, /PoseSchema\.safeParse/);
  assert.match(route, /compareV2PracticeVersions/);
  assert.match(route, /buildYasuragiPosePreviews\(library\)/);
  assert.match(route, /publication: "not_supported"/);
  assert.match(route, /!comparison \|\| comparison\.samePracticeId/);
  assert.doesNotMatch(route, /savePracticeV2Draft|savePoses|put\s*\(|savePracticeRelease|saveV2ReviewReceipt/);
});

test('U01: the exported v2 Kit includes a structurally valid full practice example and editable envelope', () => {
  const kit = buildV2AuthoringKit([], ['parna'], '2026-11-26T20:00:00Z');
  assert.equal(kit.format, 'yasuragi.authoring-kit.v2');
  assert.deepEqual(kit.equipmentKeys, ['parna']);
  assert.equal(kit.outputFormats.envelope.format, 'yasuragi.authoring.v2');
  assert.equal(inspectPracticeV2(kit.examplePractice).report.ok, true);
  assert.equal(parseV2AuthoringSource(kit.outputFormats.envelope).errors.length, 0);
});

test('U01: v2 kit is additive; legacy authoring kit remains available and canonical PoseSchema is exported', async () => {
  const v2 = await read('src/app/api/admin/yasuragi/authoring-kit/v2/route.ts');
  const v1 = await read('src/app/api/admin/yasuragi/authoring-kit/route.ts');
  const helper = await read('src/features/yasuragi/lib/practice-v2-authoring-kit.ts');
  assert.match(v2, /requireAdmin\(\)/);
  assert.match(v2, /readNativeV2AuthoringKit\(\)/);
  const serverKit = await read('src/features/yasuragi/lib/practice-v2-authoring-kit-server.ts');
  assert.match(serverKit, /z\.toJSONSchema\(PoseSchema\)/);
  assert.match(v1, /buildYasuragiAuthoringKit/);
  assert.match(helper, /yasuragi\.authoring-kit\.v2/);
  assert.match(helper, /"hold", "sequence", "choice"/);
});

test('U01: preflight and comparison are visible in v2 admin but proposal package cannot be saved directly', async () => {
  const ui = await read('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx');
  assert.match(ui, /PREFLIGHT_API/);
  assert.match(ui, /compareDraftId/);
  assert.match(ui, /preflight\?\.canSavePracticeOnly/);
  assert.match(ui, /const practiceSource = unified/);
  assert.match(ui, /authoring-kit\/v2/);
  assert.match(ui, /Mentés nem elérhető/);
  assert.doesNotMatch(ui, /savePracticeRelease|savePoseProposal|\/api\/admin\/yasuragi\/practices\/pose/);
});
