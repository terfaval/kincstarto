import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cloudDraftsEnabled, cloudDraftsRequired, cloudPracticeBlockers } from '../../src/features/yasuragi/lib/kcl02-cloud-drafts.ts';

const source = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const env = values => ({ NODE_ENV: 'production', ...values });

test('pilot is off by default and cannot activate outside repo read mode', () => {
  assert.equal(cloudDraftsRequired(env({ KCL_YASURAGI_REPO_READ: '1' })), true);
  assert.equal(cloudDraftsEnabled(env({ KCL_YASURAGI_REPO_READ: '1' })), false);
  assert.equal(cloudDraftsEnabled(env({ KCL02_YASURAGI_CLOUD_DRAFTS: '1' })), false);
  assert.equal(cloudDraftsEnabled(env({ KCL_YASURAGI_REPO_READ: '1', KCL02_YASURAGI_CLOUD_DRAFTS: '1' })), true);
});

test('online save requires images, current equipment, and no cover', () => {
  const practice = { catalogue: { equipmentKeys: ['jógaszőnyeg'] } };
  const report = { previewImagesAvailable: true, warnings: [] };
  assert.deepEqual(cloudPracticeBlockers(practice, report), []);
  assert.match(cloudPracticeBlockers(practice, { ...report, previewImagesAvailable: false })[0], /kép/);
  assert.match(cloudPracticeBlockers({ catalogue: { equipmentKeys: ['fal'], coverAssetId: 'private' } }, report).join(' '), /eszköz.*borító/);
  assert.match(cloudPracticeBlockers(practice, { ...report, warnings: [{ code: 'LEGACY_EQUIPMENT' }] })[0], /legacy/);
});

test('online draft prefix is isolated and every pilot write guard precedes mutation', () => {
  const store = source('src/features/yasuragi/lib/practice-v2-draft-store.ts');
  assert.match(store, /const CLOUD_PREFIX = "kcl02\/yasuragi\/practice-v2-drafts\/v1\/"/);
  assert.match(store, /put\(`\$\{prefix\}\$\{id\}`/);
  assert.match(store, /list\(\{ prefix, limit/);
  assert.match(store, /get\(`\$\{prefix\}\$\{id\}`/);
  for (const [file, mutation] of [
    ['src/app/api/admin/yasuragi/practices/v2/authoring-projects/route.ts', 'saveV2AuthoringProject('],
    ['src/app/api/admin/yasuragi/practices/v2/pose-intake/route.ts', 'store.savePoses('],
    ['src/app/api/admin/yasuragi/covers/route.ts', 'savePrivateYasuragiCover('],
    ['src/app/api/admin/yasuragi/practices/route.ts', 'savePracticeDraft('],
    ['src/app/api/admin/yasuragi/practices/approval/route.ts', 'saveReviewReceipt('],
    ['src/app/api/admin/yasuragi/practices/publication/route.ts', 'publishPractice('],
  ]) {
    const text = source(file);
    assert.ok(text.indexOf('if (cloudDraftsEnabled())') > 0 && text.indexOf('if (cloudDraftsEnabled())') < text.indexOf(mutation), file);
  }
});

test('public catalogue has no cloud draft prefix', () => {
  const publicReader = source('src/features/yasuragi/lib/kcl-catalogue-source.ts');
  assert.doesNotMatch(publicReader, /kcl02\/yasuragi\/practice-v2-drafts/);
});

test('pilot API and pages check admin identity before reading cloud state', () => {
  for (const file of [
    'src/app/api/admin/yasuragi/practices/v2/route.ts',
    'src/app/api/admin/yasuragi/practices/v2/authoring-preflight/route.ts',
    'src/app/api/admin/yasuragi/authoring-kit/v2/route.ts',
    'src/app/admin/yasuragi/practices/v2/page.tsx',
    'src/app/admin/yasuragi/practices/v2/detail/[draftId]/page.tsx',
    'src/app/admin/yasuragi/practices/v2/preview/[draftId]/page.tsx',
  ]) {
    const text = source(file);
    const auth = text.includes('await requireAdmin') ? text.indexOf('await requireAdmin') : text.indexOf('await isAdminRequest');
    assert.ok(auth > 0 && auth < text.indexOf('cloudDraftsRequired()'), file);
  }
});

test('preflight accepts only direct native v2 in the online pilot', () => {
  const route = source('src/app/api/admin/yasuragi/practices/v2/authoring-preflight/route.ts');
  assert.match(route, /cloudDraftsEnabled\(\) && parsed\.kind === "unified"/);
  assert.match(route, /cloudPracticeBlockers\(script, report\)/);
  const save = source('src/app/api/admin/yasuragi/practices/v2/route.ts');
  assert.match(save, /cloudPracticeBlockers\(script, report\)/);
});
