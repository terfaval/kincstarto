import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = p => readFile(new URL(`../${p}`, import.meta.url), 'utf8');

test('UX02: read-only admin-only cross-format Műhely route', async () => {
  const page = await read('src/app/admin/yasuragi/workshop/page.tsx');
  const overview = await read('src/features/yasuragi/components/YasuragiWorkshopOverview.tsx');
  assert.match(page, /await isAdminRequest\(\)/);
  assert.match(page, /redirect\("\/login"\)/);
  assert.match(page, /dynamic = "force-dynamic"/);
  assert.match(page, /index: false, follow: false/);
  assert.match(overview, /\/api\/admin\/yasuragi\/practices"/);
  assert.match(overview, /\/api\/admin\/yasuragi\/practices\/v2"/);
  assert.match(overview, /credentials: "same-origin"/);
  assert.match(overview, /cache: "no-store"/);
  assert.doesNotMatch(overview, /method:\s*"POST"|publish\(|savePractice|revoke\(/);
});

test('UX02: version distinction, pagination, search, deep-link targets', async () => {
  const overview = await read('src/features/yasuragi/components/YasuragiWorkshopOverview.tsx');
  const nav = await read('src/features/yasuragi/components/YasuragiWorkshopNav.tsx');
  assert.match(overview, /format === "v1"/);
  assert.match(overview, /encodeURIComponent\(item\.draftId\)/);
  assert.match(overview, /item\.practiceId/);
  assert.match(overview, /cursor=\$\{encodeURIComponent\(after\)\}/);
  assert.match(overview, /aria-pressed=\{filter === value\}/);
  assert.match(overview, /privát tervezet/);
  assert.match(nav, /format="overview"|format === "overview"/);
  assert.match(nav, /href="\/admin\/yasuragi\/workshop"/);
});

test('UX02: both old versioned pages have guarded immutable draft deep links', async () => {
  for (const [page, component] of [
    ['src/app/admin/yasuragi/practices/page.tsx', 'src/features/yasuragi/components/YasuragiPracticeAdmin.tsx'],
    ['src/app/admin/yasuragi/practices/v2/page.tsx', 'src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx'],
  ]) {
    const route = await read(page);
    const body = await read(component);
    assert.match(route, /await isAdminRequest\(\)/);
    assert.match(route, /DRAFT_ID\.test\(rawDraft\)/);
    assert.match(route, /initialDraftId=\{initialDraftId\}/);
    assert.match(body, /void openDraft\(initialDraftId\)/);
    assert.match(body, /id="yasuragi-active-draft"/);
  }
});
