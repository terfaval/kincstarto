import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('U06: normal Yasuragi admin entry is the unified Műhely, old draft and fixture links kept', async () => {
  const source=await read('src/app/admin/yasuragi/page.tsx');
  assert.match(source, /if \(!draft && fixture !== "1"\) \{/);
  assert.match(source, /catalogueLanding/);
  assert.match(source, /readPracticeDraft\(draft\)/);
  assert.match(source, /process.env.NODE_ENV === "production"/);
});

test('U06: main navigation has two authoring areas and current kit, no old format navigation', async () => {
  const source=await read('src/features/yasuragi/components/YasuragiWorkshopNav.tsx');
  for (const path of ['/admin/yasuragi/workshop','/admin/yasuragi/practices/v2','/admin/yasuragi/asanas','/api/admin/yasuragi/authoring-kit/v2']) assert.ok(source.includes(path));
  assert.doesNotMatch(source, /V1 projektek|V2 tervezetek|href="\/admin\/yogis-choice"/);
});

test('U06: current overview is read-only and does not read historical v1 drafts', async () => {
  const source=await read('src/features/yasuragi/components/YasuragiWorkshopOverview.tsx');
  assert.match(source, /cache: "no-store", credentials: "same-origin"/);
  assert.match(source, /const API = "\/api\/admin\/yasuragi\/practices\/v2"/);
  assert.doesNotMatch(source, /"\/api\/admin\/yasuragi\/practices"|method: "POST"|publish\(|savePractice/);
  assert.match(source, /href="\/api\/admin\/yasuragi\/authoring-kit\/v2"/);
  assert.match(source, /encodeURIComponent\(item\.draftId\)/);
});

test('U06: a single protected asana route reuses both established editors', async () => {
  const source=await read('src/app/admin/yasuragi/asanas/page.tsx');
  assert.match(source, /await isAdminRequest\(\)/);
  assert.match(source, /redirect\("\/login"\)/);
  assert.match(source, /<YogiKnowledgeAdmin mode="admin" \/>/);
  assert.match(source, /<YogiIllustrationManager \/>/);
  assert.match(source, /view === "images"/);
  const images=await read('src/components/yogi/YogiIllustrationManager.tsx');
  assert.match(images, /MAX_FILE_BYTES = 4 \* 1024 \* 1024/);
  assert.match(images, /document.addEventListener\("paste"/);
  assert.match(images, /confirmed/);
});

test('U06: historical Yogi admin links route into the new asana workspace', async () => {
  const a=await read('src/app/admin/yogis-choice/page.tsx');
  const b=await read('src/app/admin/yogis-choice/illustrations/page.tsx');
  assert.match(a, /redirect\("\/admin\/yasuragi\/asanas"\)/);
  assert.match(b, /redirect\("\/admin\/yasuragi\/asanas\?view=images"\)/);
});

test('U06: import stays available with anchor, technical APIs and publication untouched', async () => {
  const admin=await read('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx');
  assert.match(admin, /id="import"/);
  assert.match(admin, /<YasuragiV2PoseIntake/);
  assert.match(admin, /<YasuragiV2ProjectCommit/);
  const kit=await read('src/app/api/admin/yasuragi/authoring-kit/v2/route.ts');
  assert.match(kit, /requireAdmin\(\)/);
  assert.match(kit, /Content-Disposition/);
  const nav=await read('src/features/yasuragi/styles/YasuragiWorkshopNav.module.css');
  const css=await read('src/features/yasuragi/styles/YasuragiAsanaWorkspace.module.css');
  assert.match(nav, /@media \(max-width: 420px\)/);
  assert.match(css, /@media \(max-width: 420px\)/);
  assert.match(nav, /min-height: 44px/);
});
