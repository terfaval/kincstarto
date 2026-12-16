import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read = p => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
test('Workshop is protected and links only existing modules', async () => {
 const page = await read('src/app/admin/yasuragi/workshop/page.tsx');
 assert.match(page, /if \(!\(await isAdminRequest\(\)\)\) redirect\("\/login"\)/);
 assert.match(page, /repoMode \? null : "\/admin\/yasuragi\/asanas"/);
 assert.match(page, /repoMode \? null : "\/admin\/yasuragi\/equipment"/);
 assert.match(page, /title: "Hangstúdió"[^\n]+href: null/);
 assert.match(page, /title: "Minőségellenőrzés"[^\n]+href: null/);
 assert.match(page, /href \? <Link[^\n]+: <article/);
});
test('Authoring link selects existing import screen without mutating drafts', async () => {
 const route = await read('src/app/admin/yasuragi/practices/v2/page.tsx');
 const body = await read('src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx');
 assert.match(route, /initialAuthoring=\{params.view === "authoring"\}/);
 assert.match(body, /initialDraftId \? "work" : initialAuthoring \? "import" : "list"/);
 assert.match(route, /cloudDraftsRequired\(\) && !cloudDraftsEnabled\(\)/);
});
