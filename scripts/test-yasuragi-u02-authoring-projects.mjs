import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { YASURAGI_V2_UX_DEMO } from '../src/features/yasuragi/lib/practice-v2-ux-demo.ts';
import { createSavedV2AuthoringProject, parseSavedV2AuthoringProject, v2AuthoringProjectDigest,
  summarizeV2AuthoringProject } from '../src/features/yasuragi/lib/practice-v2-authoring-project.ts';
import { parseV2AuthoringSource } from '../src/features/yasuragi/lib/practice-v2-authoring-bridge.ts';
const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const practice = () => structuredClone(YASURAGI_V2_UX_DEMO);
const proposal = () => ({ poseId: 'new_pose_u02', record: { id:'new_pose_u02', slug:'new-pose-u02' },
  illustration: { brief: 'Eredeti ászana részletes illusztrációs briefje az állatfigurához.' } });
const source = () => ({ format: 'yasuragi.authoring.v2', status: 'draft', projectId: 'project_u02', practice: practice(), poseProposals: [proposal()] });
const baseline = () => ({ draftId: '1699999999999-aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa.json', sha256: 'a'.repeat(64) });

test('U02: entire v2 + pose proposals + baseline live in ONE immutable checked record', () => {
  const original = source();
  const stored = createSavedV2AuthoringProject(original, baseline(), '2026-11-26T20:00:00.000Z');
  const roundtrip = parseSavedV2AuthoringProject(JSON.stringify(stored), original.projectId);
  assert.deepEqual(roundtrip, stored);
  assert.equal(roundtrip.source.poseProposals.length, 1);
  assert.equal(roundtrip.baseline?.sha256, 'a'.repeat(64));
  assert.equal(summarizeV2AuthoringProject(roundtrip).proposalCount, 1);
  assert.equal(JSON.stringify(original), JSON.stringify(source()));
});

test('U02: content hash is stable across JSON whitespace and object key order', () => {
  const one = source(); const two = structuredClone(one);
  two.practice.catalogue = Object.fromEntries(Object.entries(two.practice.catalogue).reverse());
  two.practice.nodes[0] = Object.fromEntries(Object.entries(two.practice.nodes[0]).reverse());
  assert.equal(v2AuthoringProjectDigest(one, baseline()), v2AuthoringProjectDigest(two, baseline()));
  assert.notEqual(v2AuthoringProjectDigest(one, baseline()), v2AuthoringProjectDigest(one, null));
});

test('U02: tampering with a pose brief, script or baseline invalidates saved checksum', () => {
  const stored = createSavedV2AuthoringProject(source(), baseline(), '2026-11-26T20:00:00.000Z');
  for (const edit of [
    x => x.source.poseProposals[0].illustration.brief += 'Módosítás',
    x => x.source.practice.title += 'Másik',
    x => x.baseline.sha256 = 'b'.repeat(64),
    x => x.projectId = 'another_project',
  ]) {
    const changed = structuredClone(stored); edit(changed);
    assert.throws(() => parseSavedV2AuthoringProject(JSON.stringify(changed), stored.projectId));
  }
});

test('U02: rejects unsupported, invalid or zero-proposal bundles, and path traversal', () => {
  assert.throws(() => createSavedV2AuthoringProject({ ...source(), poseProposals: [] }, null, new Date().toISOString()));
  assert.throws(() => createSavedV2AuthoringProject({ ...source(), projectId: '../evil' }, null, new Date().toISOString()));
  assert.throws(() => createSavedV2AuthoringProject({ ...source(), status: 'published' }, null, new Date().toISOString()));
  assert.throws(() => createSavedV2AuthoringProject({ ...source(), practice: {format:'yasuragi.practice.v1'} }, null, new Date().toISOString()));
  assert.throws(() => createSavedV2AuthoringProject(source(), {draftId:'../old.json',sha256:'a'.repeat(64)}, new Date().toISOString()));
  assert.equal(parseV2AuthoringSource(source()).kind, 'unified');
});

test('U02: extra persisted fields, invalid timestamp and oversized stored content fail closed', () => {
  const stored = createSavedV2AuthoringProject(source(), null, new Date().toISOString());
  assert.throws(() => parseSavedV2AuthoringProject(JSON.stringify({...stored, published:true}), stored.projectId));
  assert.throws(() => parseSavedV2AuthoringProject(JSON.stringify({...stored, createdAt:'bogus'}), stored.projectId));
  assert.throws(() => parseSavedV2AuthoringProject(JSON.stringify(stored) + ' '.repeat(700_001), stored.projectId));
});

test('U02: storage uses separate private prefix, create-only writes, integrity reads and bounded pagination', async () => {
  const code = await read('src/features/yasuragi/lib/practice-v2-authoring-project-store.ts');
  assert.match(code, /yasuragi\/v2-authoring-projects\//);
  assert.match(code, /private", "yasuragi-v2-authoring-projects/);
  assert.match(code, /assertYasuragiPrivateBlobIsolation/);
  assert.match(code, /allowOverwrite: false/);
  assert.match(code, /flag: "wx"/);
  assert.match(code, /useCache: false/);
  assert.match(code, /parseSavedV2AuthoringProject/);
  assert.match(code, /readV2AuthoringProject/);
  assert.match(code, /HISTORY_PAGE_SIZE/);
  assert.doesNotMatch(code, /savePracticeV2Draft|savePoses|savePracticeRelease|YASURAGI_PUBLICATION_BLOB_TOKEN/);
});

test('U02: protected POST revalidates full current pose catalogue and explicit baseline before append-only write', async () => {
  const code = await read('src/app/api/admin/yasuragi/practices/v2/authoring-projects/route.ts');
  assert.match(code, /requireAdmin\(request\)/);
  assert.match(code, /MAX_BYTES = 600_000/);
  assert.match(code, /readPracticeV2Draft/);
  assert.match(code, /samePracticeId/);
  assert.match(code, /PoseSchema\.safeParse/);
  assert.match(code, /validatePoseQuality/);
  assert.match(code, /getYogiKnowledgeStore\(\)\.listPoses\(\)/);
  assert.match(code, /saveV2AuthoringProject/);
  assert.match(code, /readV2AuthoringProject/);
  assert.match(code, /created: false/);
  assert.match(code, /publication: "not_supported"/);
  assert.doesNotMatch(code, /savePracticeV2Draft|savePoses|savePracticeRelease|saveV2ReviewReceipt/);
});

test('U02: saved project is reloadable, while existing v2-only import/preview remains separate', async () => {
  const ui = await read('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx');
  assert.match(ui, /PROJECT_API/);
  assert.match(ui, /GPT projekt megőrzése/);
  assert.match(ui, /loadStoredProject/);
  assert.match(ui, /projectItems\.map/);
  assert.match(ui, /preflight\?\.canSavePracticeOnly/);
  assert.match(ui, /void inspect\("save"\)/);
  assert.doesNotMatch(ui, /savePoseProposal|savePracticeRelease/);
});
