import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';

// Fabricated IDs only. No real pose library, credentials, store, import or release is touched.
const t = (full = 'Lassan mozogj, es maradj kenyelmes tartomanyban.') => ({ full, mini: 'Lassan es kenyelmesen.' });
const guide = () => ({ t: t(), cues: [], equipment: [] });
const option = (id, nextNodeId) => ({ id, label: id, miniLabel: id, imagePoseId: `pose_${id}`, nextNodeId });
const fixed = (durationSec) => ({ mode: 'fixed', durationSec });
const source = () => ({
  format: 'yasuragi.practice.v2',
  status: 'draft',
  practiceId: 'test_y1a',
  version: '2.0-design',
  title: 'Talajhoz kozel',
  locale: 'hu-HU',
  catalogue: {
    summaryShort: 'Lassu mozgas es figyelem a talaj kozeleben.',
    intensity: 'gentle',
    primaryTimeOfDay: 'evening',
    secondaryTimes: ['late_evening'],
    focusTags: ['nyugalom', 'mobilizalas'],
    equipmentKeys: [],
    coverAssetId: 'cover_test',
    featuredPoseIds: ['pose_intro', 'pose_a', 'pose_b', 'pose_rest', 'pose_stand', 'pose_start2'],
  },
  entry: {
    type: 'prestart_choice',
    question: t('Hogyan kezdenel?'),
    defaultOptionId: 'normal',
    options: [option('normal', 'intro'), option('soft', 'soft_start')],
  },
  endNodeId: 'END',
  nodes: [
    { id: 'intro', type: 'hold', name: 'Megérkezés', poseId: 'pose_intro', timing: fixed(90), guidance: guide(), nextNodeId: 'flow' },
    { id: 'soft_start', type: 'hold', name: 'Finom indulás', poseId: 'pose_start2', timing: fixed(120), guidance: guide(), nextNodeId: 'flow' },
    {
      id: 'flow', type: 'sequence', name: 'Kitörés és félnyújtás', presentation: 'transition',
      poseIds: ['pose_a', 'pose_b'], substitutions: [{ atIndex: 0, poseIds: ['pose_a_alt'] }],
      timing: {
        mode: 'self_paced', maxActiveSec: 180, typicalActiveSec: 100,
        exit: { durationSec: 15, text: t('Kesz: gyere vissza stabil tamaszra.') },
      }, guidance: {
        t: t(), equipment: [{ catalogKey: 'block', tip: 'Tegyel stabil tamaszt a kezed ala.' }],
        cues: [{ id: 'breathe', atLocalSec: 20, latestStartLocalSec: 30,
          minVisibleSec: 10, maxVisibleSec: 20, text: t(), poseIds: ['pose_b'] }],
      }, nextNodeId: 'decision',
    },
    {
      id: 'decision', type: 'choice', name: 'Hogyan tovabb?', durationSec: 20,
      question: t('Talajon vagy allva?'), defaultOptionId: 'floor',
      options: [option('floor', 'rest'), option('standing', 'stand')],
    },
    { id: 'rest', type: 'hold', name: 'Földközeli zárás', poseId: 'pose_rest', timing: fixed(80), guidance: guide(), nextNodeId: 'END' },
    { id: 'stand', type: 'hold', name: 'Álló zárás', poseId: 'pose_stand', timing: fixed(100), guidance: guide(), nextNodeId: 'END' },
  ],
});
const invalid = (data, code) => {
  const report = inspectPracticeV2(data).report;
  assert.equal(report.ok, false, `Accepted invalid data; errors: ${JSON.stringify(report.errors)}`);
  assert.ok(report.errors.some((e) => e.code === code), `Expected ${code}; got ${JSON.stringify(report.errors)}`);
};

test('Y1a: v2 prestart, sequence, self-paced exit, dynamic paths and estimates', () => {
  const result = inspectPracticeV2(source());
  assert.equal(result.report.ok, true, JSON.stringify(result.report.errors));
  assert.equal(result.report.availableRouteCount, 4);
  assert.deepEqual(result.report.durationEstimate, { minSec: 205, typicalSec: 305, maxSec: 435 });
  assert.equal(result.report.previewImagesAvailable, null);
  assert.deepEqual(result.script.nodes[2].poseIds, ['pose_a', 'pose_b']);
  assert.equal(result.script.entry.type, 'prestart_choice');
});

test('Y1a: v1 document is rejected, never reinterpreted as v2', () => {
  const s = source(); s.format = 'yasuragi.practice.v1'; invalid(s, 'FORMAT');
});

test('Y1a: no active/released input, unknown fields or direct v1 global clock', () => {
  const a = source(); a.status = 'published'; invalid(a, 'STATUS');
  const b = source(); b.durationSec = 3600; invalid(b, 'UNKNOWN_FIELD');
  const c = source(); c.nodes[0].startGlobalSec = 0; invalid(c, 'UNKNOWN_FIELD');
});

test('Y1a: direct entry has no choice and still calculates an active practice', () => {
  const s = source(); s.entry = { type: 'direct', nextNodeId: 'intro' };
  s.nodes.splice(1, 1); // remove soft_start entirely
  const r = inspectPracticeV2(s).report;
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.durationEstimate, { minSec: 205, typicalSec: 305, maxSec: 405 });
  assert.equal(r.availableRouteCount, 2);
});

test('Y1a: blocks missing default or blocked default, including prestart', () => {
  const a = source(); a.entry.defaultOptionId = 'absent'; invalid(a, 'DEFAULT_MISSING');
  const b = source(); b.entry.options[0].availability = 'blocked_missing_pose'; invalid(b, 'DEFAULT_BLOCKED');
  const c = source(); c.nodes[3].options[0].availability = 'blocked_missing_pose'; invalid(c, 'DEFAULT_BLOCKED');
});

test('Y1a: blocked optional route does not count or require images, yet stays in draft', () => {
  const s = source(); s.nodes[3].options[1].availability = 'blocked_missing_pose';
  const r = inspectPracticeV2(s).report;
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.availableRouteCount, 2);
  assert.deepEqual(r.durationEstimate, { minSec: 205, typicalSec: 305, maxSec: 415 });
  assert.ok(!r.requiredPoseIds.includes('pose_stand'));
  assert.ok(r.warnings.some((w) => w.code === 'SINGLE_ACTIVE_OPTION'));
});

test('Y1a: rejects duplicate nodes, missing targets, orphan, cycles on live and blocked routes', () => {
  const dup = source(); dup.nodes[1].id = 'intro'; invalid(dup, 'DUPLICATE_NODE');
  const missing = source(); missing.nodes[0].nextNodeId = 'nonexisting'; invalid(missing, 'DANGLING');
  const orphan = source(); orphan.nodes.push({ id: 'orphan', type: 'hold', name: 'Extra', poseId: 'pose_o', timing: fixed(90), guidance: guide(), nextNodeId: 'END' }); invalid(orphan, 'UNREACHABLE');
  const cycle = source(); cycle.nodes[4].nextNodeId = 'flow'; invalid(cycle, 'CYCLE');
  const blockedCycle = source(); blockedCycle.nodes[3].options[1].availability = 'blocked_missing_pose'; blockedCycle.nodes[5].nextNodeId = 'flow'; invalid(blockedCycle, 'CYCLE');
});

test('Y1a: missing or invalid ordered images, variations, and M pose targets are rejected', () => {
  const a = source(); a.nodes[2].poseIds = ['pose_a', 'pose_a']; invalid(a, 'DUPLICATE');
  const b = source(); b.nodes[2].poseIds = ['pose_a']; invalid(b, 'ARRAY');
  const c = source(); c.nodes[2].substitutions[0].atIndex = 4; invalid(c, 'INTEGER');
  const d = source(); d.nodes[2].guidance.cues[0].poseIds = ['pose_unknown']; invalid(d, 'CUE_POSE');
});

test('Y1a: self paced has positive exit, valid ceiling, and no forced minimum time', () => {
  const a = source(); a.nodes[2].timing.exit.durationSec = 0; invalid(a, 'INTEGER');
  const b = source(); delete b.nodes[2].timing.exit.text; invalid(b, 'OBJECT');
  const c = source(); c.nodes[2].timing.maxActiveSec = 2; invalid(c, 'TYPICAL_OVER_CEILING');
  const d = source(); d.nodes[2].timing.minActiveSec = 80; invalid(d, 'UNKNOWN_FIELD');
});

test('Y1a: late M cannot start beyond active window and no backlog queue is encoded', () => {
  const a = source(); a.nodes[2].guidance.cues[0].latestStartLocalSec = 180; invalid(a, 'CUE_OUT_OF_RANGE');
  const b = source(); b.nodes[2].guidance.cues[0].maxVisibleSec = 2; invalid(b, 'CUE_WINDOW');
});

test('Y1a: duplicate option and unsafe option availability rejected', () => {
  const a = source(); a.nodes[3].options[1].id = 'floor'; invalid(a, 'DUPLICATE_OPTION');
  const b = source(); b.nodes[3].options[1].availability = 'inactive'; invalid(b, 'AVAILABILITY');
});

test('Y1a: dynamic maximum and immediate-complete minimum must remain within bounds', () => {
  const a = source(); a.nodes[0].timing.durationSec = 1; a.nodes[1].timing.durationSec = 1;
  a.nodes[3].durationSec = 5; a.nodes[4].timing.durationSec = 1; a.nodes[5].timing.durationSec = 1;
  invalid(a, 'PRACTICE_DURATION');
  const b = source(); b.nodes[2].timing.maxActiveSec = 7200; b.nodes[0].timing.durationSec = 7200; invalid(b, 'PRACTICE_DURATION');
});

test('Y1a: inventory check separates structurally valid draft and missing required images', () => {
  const s = source();
  const only = { pose_a: { imageUrl: 'https://safe.example/a.png' } };
  const r = inspectPracticeV2(s, { poses: only, equipmentKeys: ['block'] }).report;
  assert.equal(r.ok, true);
  assert.equal(r.previewImagesAvailable, false);
  assert.ok(r.warnings.some((w) => w.code === 'REQUIRED_IMAGE_MISSING'));
  assert.ok(r.requiredPoseIds.includes('pose_standing'));
  assert.ok(r.optionalPoseIds.includes('pose_a_alt'));
  const all = Object.fromEntries(r.requiredPoseIds.map(id => [id, { imageUrl: `/mock/${id}.png` }]));
  const r2 = inspectPracticeV2(s, { poses: all }).report;
  assert.equal(r2.previewImagesAvailable, true);
  assert.equal(r2.ok, true);
});

test('Y1a: catalogue time, featured poses, and keys follow bounded design contract', () => {
  const a = source(); a.catalogue.primaryTimeOfDay = 'anytime'; invalid(a, 'ANYTIME');
  const b = source(); b.catalogue.featuredPoseIds = ['pose_intro']; invalid(b, 'ARRAY');
  const c = source(); c.catalogue.secondaryTimes = ['evening']; invalid(c, 'PERIOD');
  const d = source(); d.catalogue.coverAssetId = 'https://unverified.example/image'; invalid(d, 'ID');
  const e = source(); e.catalogue.equipmentKeys = ['stabil háttámla'];
  const r = inspectPracticeV2(e, { equipmentKeys: ['jógatégla'] }).report;
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => w.code === 'UNKNOWN_EQUIPMENT'));
});

test('Y1a: oversized JSON and unserializable source are rejected without side effects', () => {
  const a = source(); a.catalogue.summaryShort = 'x'.repeat(610_000); invalid(a, 'SIZE');
  const b = source(); b.loop = b; invalid(b, 'NON_JSON');
});

test('Y1a: no v2 API, release or v1 contract changes in this patch', () => {
  const data = source();
  assert.ok(data.nodes.every(n => !Object.hasOwn(n, 'startGlobalSec')));
  assert.equal(Object.hasOwn(data, 'durationSec'), false);
  assert.equal(inspectPracticeV2(data).script?.format, 'yasuragi.practice.v2');
});


test('Y1a: DAG path counting rejects a 512-route branching practice', () => {
  const s = source();
  s.entry = { type: 'direct', nextNodeId: 'branch_0' };
  s.nodes = [];
  for (let i = 0; i < 9; i++) {
    const next = i === 8 ? 'finish' : `branch_${i + 1}`;
    s.nodes.push({ id: `branch_${i}`, type: 'choice', name: 'Valasztas', durationSec: 10,
      question: t(), defaultOptionId: 'left',
      options: [option('left', `left_${i}`), option('right', `right_${i}`)],
    });
    for (const side of ['left', 'right']) s.nodes.push({
      id: `${side}_${i}`, type: 'hold', name: 'Rovid tartas',
      poseId: 'pose_sample', timing: fixed(10), guidance: guide(), nextNodeId: next,
    });
  }
  s.nodes.push({ id: 'finish', type: 'hold', name: 'Levezetes',
    poseId: 'pose_finish', timing: fixed(70), guidance: guide(), nextNodeId: 'END' });
  invalid(s, 'TOO_MANY_ROUTES');
});

test('Y1a: real-world Hungarian equipment key syntax is not constrained to ASCII IDs', () => {
  const s = source();
  s.catalogue.equipmentKeys = ['stabil háttámla', 'jóga tégla'];
  s.nodes[2].guidance.equipment[0].catalogKey = 'jóga tégla';
  const report = inspectPracticeV2(s, { equipmentKeys: ['stabil háttámla', 'jóga tégla'] }).report;
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  assert.ok(!report.warnings.some((issue) => issue.code === 'UNKNOWN_EQUIPMENT'));
});
