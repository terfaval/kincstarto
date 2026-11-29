import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';
import { createV2Session, reduceV2Session, viewV2Session } from '../src/features/yasuragi/lib/practice-v2-runtime.ts';

// Fabricated IDs only. No live catalog, credentials, Blob, or user data.
const txt = (full = 'Csendes gyakorlasi instrukcio.') => ({ full, mini: 'Rovid instrukcio.' });
const practice = () => ({
  format: 'yasuragi.practice.v2', status: 'draft', version: '2.0-proposal',
  practiceId: 'y1c_fixture', title: 'Teszt gyakorlás', locale: 'hu-HU',
  catalogue: { summaryShort: 'Lassu, talajkozeli gyakorlasi proba.', intensity: 'gentle', primaryTimeOfDay: 'evening' },
  entry: { type: 'direct', nextNodeId: 'begin' }, endNodeId: 'END',
  nodes: [
    { id: 'begin', type: 'hold', name: 'Megérkezés', poseId: 'p_begin',
      timing: { mode: 'fixed', durationSec: 60 }, guidance: { t: txt(), cues: [] }, nextNodeId: 'flow' },
    { id: 'flow', type: 'sequence', name: 'Mozgás két képpel', presentation: 'standard', poseIds: ['p_one', 'p_two'],
      timing: { mode: 'self_paced', maxActiveSec: 100, typicalActiveSec: 50, exit: { durationSec: 10, text: txt('Biztonsagos atvezetes') } },
      guidance: { t: txt(), cues: [] }, nextNodeId: 'END' },
  ],
});
const images = () => ({ p_begin: { imageUrl: '/fake/start.png' }, p_one: { imageUrl: '/fake/one.png' }, p_two: { imageUrl: '/fake/two.png' } });
const source = async relative => readFile(new URL(`../${relative}`, import.meta.url), 'utf8');

test('Y1c: valid v2 allows draft; image inventory separately gates admin simulation', () => {
  const data = practice();
  const structural = inspectPracticeV2(data);
  assert.equal(structural.report.ok, true);
  assert.equal(structural.report.previewImagesAvailable, null);
  const missing = inspectPracticeV2(data, { poses: { p_begin: images().p_begin }, equipmentKeys: [] });
  assert.equal(missing.report.ok, true);
  assert.equal(missing.report.previewImagesAvailable, false);
  assert.ok(missing.report.warnings.some(item => item.code === 'REQUIRED_IMAGE_MISSING'));
  const available = inspectPracticeV2(data, { poses: images(), equipmentKeys: [] });
  assert.equal(available.report.ok, true);
  assert.equal(available.report.previewImagesAvailable, true);
  assert.deepEqual(available.report.requiredPoseIds, ['p_begin', 'p_one', 'p_two']);
});

test('Y1c: runtime preview uses only virtual clock; Kesz preserves exit phase', () => {
  const script = practice();
  let state = createV2Session(script);
  state = reduceV2Session(script, state, { type: 'start' });
  for (let i = 0; i < 60; i++) state = reduceV2Session(script, state, { type: 'tick', deltaMs: 1000 });
  assert.deepEqual(viewV2Session(script, state).visiblePoseIds, ['p_one', 'p_two']);
  state = reduceV2Session(script, state, { type: 'finish' });
  assert.equal(viewV2Session(script, state).text.kind, 'exit');
  for (let i = 0; i < 10; i++) state = reduceV2Session(script, state, { type: 'tick', deltaMs: 1000 });
  assert.equal(state.phase, 'completed');
});

test('Y1c: cannot silently interpret v1 as v2', () => {
  const old = practice(); old.format = 'yasuragi.practice.v1';
  assert.equal(inspectPracticeV2(old).report.ok, false);
});

test('Y1c: v2 API has separate private guard, strictly bounded operations and no publication endpoint', async () => {
  const route = await source('src/app/api/admin/yasuragi/practices/v2/route.ts');
  assert.match(route, /requireAdmin\(request\)/);
  assert.match(route, /requireAdmin\(\)/);
  assert.match(route, /MAX_REQUEST_BYTES = 600_000/);
  assert.match(route, /payload\.action !== "preview" && payload\.action !== "save"/);
  assert.match(route, /publication: "not_supported"/);
  assert.doesNotMatch(route, /\b(action === "publish"|savePracticeRelease|saveReviewReceipt)\b/);
  assert.match(route, /readPracticeV2Draft/);
  assert.match(route, /savePracticeV2Draft/);
});

test('Y1c: v2 store uses a new immutable namespace, private token and integrity checks', async () => {
  const store = await source('src/features/yasuragi/lib/practice-v2-draft-store.ts');
  assert.match(store, /import "server-only"/);
  assert.match(store, /const PREFIX = "yasuragi\/practice-v2-drafts\/"/);
  assert.match(store, /YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN/);
  assert.match(store, /assertYasuragiPrivateBlobIsolation/);
  assert.match(store, /allowOverwrite: false/);
  assert.match(store, /flag: "wx"/);
  assert.match(store, /createHash\("sha256"\)/);
  assert.match(store, /digest\(validation\.script\) !== item\.sha256/);
  assert.match(store, /HISTORY_PAGE_SIZE/);
  assert.doesNotMatch(store, /practice-release(s)?\//);
});

test('Y1c: separate admin page, v1 navigation, no public route or persistent session', async () => {
  const page = await source('src/app/admin/yasuragi/practices/v2/page.tsx');
  const panel = await source('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx');
  const old = await source('src/features/yasuragi/components/YasuragiPracticeAdmin.tsx');
  assert.match(page, /isAdminRequest\(\)/);
  assert.match(page, /redirect\("\/login"\)/);
  const nav = await source('src/features/yasuragi/components/YasuragiWorkshopNav.tsx');
  assert.match(old, /<YasuragiWorkshopNav format="v1"/);
  assert.match(nav, /href="\/admin\/yasuragi\/practices\/v2"/);
  assert.match(panel, /createV2Session/);
  assert.match(panel, /reduceV2Session/);
  assert.match(panel, /report\.previewImagesAvailable === true/);
  assert.doesNotMatch(panel, /localStorage|sessionStorage|savePracticeRelease|\/api\/admin\/yasuragi\/practices\/publication/);
});
