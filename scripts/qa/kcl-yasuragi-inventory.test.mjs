import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectKclV2Inventory, buildKclV2HoldSwitchGuides } from '../../src/features/yasuragi/lib/kcl-v2-inventory.ts';
import { activeV2HoldSwitchPoseIds } from '../../src/features/yasuragi/lib/practice-v2-hold-switch.ts';

const text = { full: 'Lassan mozdulj.', mini: 'Lassan.' };
const option = (id, imagePoseId, nextNodeId, availability) => ({ id, label: id, miniLabel: id, imagePoseId, nextNodeId, ...(availability ? { availability } : {}) });
const hold = (id, poseId) => ({ id, type: 'hold', name: id, poseId, timing: { mode: 'fixed', durationSec: 60 }, guidance: { t: text, cues: [], equipment: [{ catalogKey: 'takaró', tip: 'Támasz.' }] }, nextNodeId: 'END' });
const script = { format: 'yasuragi.practice.v2', status: 'draft', version: '2.0-fixture', practiceId: 'kcl_inventory', title: 'Próba', locale: 'hu-HU',
  catalogue: { summaryShort: 'Elkülönített próba.', intensity: 'gentle', primaryTimeOfDay: 'evening', equipmentKeys: ['jógaszőnyeg'] },
  entry: { type: 'prestart_choice', question: text, defaultOptionId: 'a', options: [option('a','pose_a','a'), option('b','pose_b','b'), option('later','pose_later','later','blocked_missing_pose')] }, endNodeId: 'END',
  nodes: [hold('a','pose_a'), { ...hold('b','pose_b'), alternatives: ['pose_alt'] }, hold('later','pose_later')] };
const pose = (id, validated = false) => ({ id, status: 'active', validated, content_status: 'verified', mannequin_angled: { status: 'verified', asset_ref: `/yogi-images/${id}.png` } });

test('all available routes and alternatives are inventoried; historical validated is preserved but not a new acceptance gate', () => {
  const library = ['pose_a','pose_b','pose_alt','pose_later'].map(id => pose(id));
  const inventory = inspectKclV2Inventory(script, library, new Set(['pose_a','pose_b','pose_alt']));
  assert.equal(inventory.routeCount, 2);
  assert.deepEqual(inventory.requiredPoseIds, ['pose_a','pose_b']);
  assert.deepEqual(inventory.alternativePoseIds, ['pose_alt']);
  assert.deepEqual(inventory.blockedFuturePoseIds, ['pose_later']);
  assert.deepEqual(inventory.equipmentKeys, ['jógaszőnyeg','takaró']);
  assert.equal(inventory.poses.find(item => item.id === 'pose_a').validatedLegacy, false);
  assert.equal(inventory.readyForOwnerReview, true);
});

test('a missing alternative image blocks acceptance, while blocked future routes stay separate', () => {
  const library = ['pose_a','pose_b','pose_alt','pose_later'].map(id => pose(id));
  library.find(item => item.id === 'pose_alt').mannequin_angled.asset_ref = '';
  const inventory = inspectKclV2Inventory(script, library, new Set(['pose_a','pose_b','pose_alt']));
  assert.equal(inventory.readyForOwnerReview, false);
  assert.ok(inventory.blockers.some(item => item.code === 'POSE_IMAGE' && item.poseId === 'pose_alt'));
  assert.ok(!inventory.blockers.some(item => item.poseId === 'pose_later'));
});

test('a valid image reference without verified bytes cannot pass owner review', () => {
  const library = ['pose_a','pose_b','pose_alt'].map(id => pose(id));
  const inventory = inspectKclV2Inventory(script, library);
  assert.equal(inventory.readyForOwnerReview, false);
  assert.ok(inventory.blockers.some(item => item.code === 'POSE_IMAGE' && item.poseId === 'pose_a'));
});

test('switch guides only include reachable holds, never blocked future hold alternatives', () => {
  const withAlternatives = { ...script, nodes: script.nodes.map(node => node.id === 'later'
    ? { ...node, alternatives: ['pose_future_alt'] } : node) };
  assert.deepEqual([...activeV2HoldSwitchPoseIds(withAlternatives)].sort(), ['pose_alt', 'pose_b']);
});

test('local verified poses keep native hold switches playable in the same trial snapshot', () => {
  const live = { ...script, entry: { type: 'direct', nextNodeId: 'b' } };
  const rows = ['pose_b', 'pose_alt'].map(id => ({ ...pose(id), name_hu: id, setup: 'Támasz.', entry: 'Belépés.', exit: 'Kilépés.', pain_notes: 'Figyelem.' }));
  const previews = Object.fromEntries(rows.map(row => [row.id, { id: row.id, name: row.name_hu, imageUrl: `/yogi-images/${row.id}.png` }]));
  const guides = buildKclV2HoldSwitchGuides(live, rows, previews, new Set(rows.map(row => row.id)));
  assert.deepEqual(Object.keys(guides).sort(), ['pose_alt', 'pose_b']);
});
