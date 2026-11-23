import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { inspectPracticeV2 } from '../src/features/yasuragi/lib/practice-v2-validator.ts';
import { evaluateV2EditorialGate, v2AttestationsComplete, v2ReviewReceiptCurrent } from '../src/features/yasuragi/lib/practice-v2-review.ts';

const txt = () => ({ full: 'Lassan es kenyelmesen mozogj.', mini: 'Lassan mozogj.' });
const script = () => ({
  format: 'yasuragi.practice.v2', status: 'draft', version: '2.0-fixture', practiceId: 'y1d_test', title: 'V2 próba', locale: 'hu-HU',
  catalogue: { summaryShort: 'Lassu, teljes jogú példagyakorlás.', intensity: 'gentle', primaryTimeOfDay: 'evening' },
  entry: { type: 'direct', nextNodeId: 'first' }, endNodeId: 'END',
  nodes: [{ id: 'first', type: 'hold', name: 'Tartás', poseId: 'pose_a', timing: { mode: 'fixed', durationSec: 60 },
    guidance: { t: txt(), cues: [] }, nextNodeId: 'END' }],
});
const canonical = () => ({ id: 'pose_a', name_hu: 'Próbapóz', slug: 'proba', status: 'active', validated: true,
  content_status: 'verified', mannequin_angled: { status: 'verified', asset_ref: '/yogi-images/ready.png' }, setup: 'Helyezkedj el.' });
const map = () => ({ pose_a: { id: 'pose_a', imageUrl: '/yogi-images/ready.png' } });
const gate = (s = script(), library = [canonical()], images = map(), equipmentKeys = []) => {
  const report = inspectPracticeV2(s, { poses: images, equipmentKeys }).report;
  return evaluateV2EditorialGate(s, report, library, images);
};
const source = async path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('Y1d-a: complete canonical editorial dependencies pass, while publication stays unconditionally disabled', () => {
  const g = gate();
  assert.equal(g.eligible, true, JSON.stringify(g.blockers));
  assert.equal(g.requiredPoseCount, 1);
  assert.equal(g.publication.eligible, false);
  assert.ok(g.publication.blockers.includes('V2_PUBLIC_PLAYER_NOT_IMPLEMENTED'));
  assert.match(g.librarySha256, /^[a-f0-9]{64}$/);
});

test('Y1d-a: missing, inactive, unvalidated, unchecked content or illustration blocks', () => {
  assert.ok(gate(script(), []).blockers.some(b => b.code === 'POSE_MISSING'));
  for (const [key, value] of [['status', 'draft'], ['validated', false], ['content_status', 'draft']]) {
    const p = canonical(); p[key] = value;
    assert.ok(gate(script(), [p]).blockers.some(b => b.code === 'POSE_REVIEW'), key);
  }
  const p = canonical(); p.mannequin_angled.status = 'generated';
  assert.ok(gate(script(), [p]).blockers.some(b => b.code === 'POSE_REVIEW'));
});

test('Y1d-a: image URL must be safe for public use; private proxy cannot be frozen', () => {
  const unsafe = { pose_a: { id: 'pose_a', imageUrl: '/api/yogi-knowledge/image-proxy?url=https%3A%2F%2Fevil.example%2Fsecret' } };
  assert.ok(gate(script(), [canonical()], unsafe).blockers.some(b => b.code === 'PUBLIC_IMAGE'));
  assert.ok(gate(script(), [canonical()], { pose_a: { id: 'pose_a', imageUrl: '/secret/private.png' } }).blockers.some(b => b.code === 'PUBLIC_IMAGE'));
});

test('Y1d-a: unresolved images and unknown equipment block even when script remains structurally draft-valid', () => {
  assert.ok(gate(script(), [canonical()], {}).blockers.some(b => b.code === 'PREVIEW'));
  const s = script(); s.catalogue.equipmentKeys = ['ismeretlen_eszköz'];
  assert.ok(gate(s, [canonical()], map(), []).blockers.some(b => b.code === 'EQUIPMENT'));
});

test('Y1d-a: canonical record mutation or image URL mutation invalidates signoff fingerprint', () => {
  const before = gate();
  const p = canonical(); p.setup = 'Másik instrukció';
  assert.notEqual(gate(script(), [p]).librarySha256, before.librarySha256);
  assert.notEqual(gate(script(), [canonical()], { pose_a: { id: 'pose_a', imageUrl: '/yogi-images/new.png' } }).librarySha256, before.librarySha256);
  assert.equal(v2ReviewReceiptCurrent(before, { scriptSha256: 'a', librarySha256: before.librarySha256 }, 'a'), true);
  assert.equal(v2ReviewReceiptCurrent(gate(script(), [p]), { scriptSha256: 'a', librarySha256: before.librarySha256 }, 'a'), false);
  assert.equal(v2ReviewReceiptCurrent(before, { scriptSha256: 'a', librarySha256: before.librarySha256 }, 'b'), false);
});

test('Y1d-a: all three human statements must be exactly true', () => {
  assert.equal(v2AttestationsComplete({ scriptReviewed: true, movementReviewed: true, previewChecked: true }), true);
  assert.equal(v2AttestationsComplete({ scriptReviewed: true, movementReviewed: true, previewChecked: false }), false);
  assert.equal(v2AttestationsComplete({ scriptReviewed: 1, movementReviewed: true, previewChecked: true }), false);
});

test('Y1d-a: review API is admin-only, limited and contains no release operation', async () => {
  const route = await source('src/app/api/admin/yasuragi/practices/v2/review/route.ts');
  assert.match(route, /requireAdmin\(\)/);
  assert.match(route, /requireAdmin\(request\)/);
  assert.match(route, /body\.action !== "signoff"/);
  assert.match(route, /current\.draft\.sha256 !== body\.expectedSha256/);
  assert.match(route, /current\.gate\.librarySha256 !== body\.expectedLibrarySha256/);
  assert.match(route, /current\.gate\.eligible/);
  assert.match(route, /V2_PUBLIC_PLAYER_NOT_IMPLEMENTED/);
  assert.match(route, /private, no-store/);
  assert.doesNotMatch(route, /\b(publishPractice|revokePractice|createPublicRelease|YASURAGI_PUBLICATION_BLOB_TOKEN)\b/);
});

test('Y1d-a: receipts are immutable, isolated, private and fail closed in production', async () => {
  const store = await source('src/features/yasuragi/lib/practice-v2-review-store.ts');
  assert.match(store, /import "server-only"/);
  assert.match(store, /const PREFIX = "yasuragi\/practice-v2-reviews\/"/);
  assert.match(store, /YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN/);
  assert.match(store, /assertYasuragiPrivateBlobIsolation/);
  assert.match(store, /allowOverwrite: false/);
  assert.match(store, /flag: "wx"/);
  assert.match(store, /useCache: false/);
  assert.match(store, /receipt\.scriptSha256/);
  assert.match(store, /receipt\.librarySha256/);
  assert.doesNotMatch(store, /practice-releases\/|practice-v2-releases\/|YASURAGI_PUBLICATION_BLOB_TOKEN/);
});

test('Y1d-a: panel requires explicit manual checks; v1 and v2 public routes untouched', async () => {
  const panel = await source('src/features/yasuragi/components/YasuragiV2ReviewPanel.tsx');
  const admin = await source('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx');
  assert.match(panel, /scriptReviewed/); assert.match(panel, /movementReviewed/); assert.match(panel, /previewChecked/);
  assert.match(panel, /action: "signoff"/);
  assert.match(admin, /<YasuragiV2ReviewPanel/);
  assert.doesNotMatch(panel, /localStorage|sessionStorage|publishPractice|revokePractice/);
});
