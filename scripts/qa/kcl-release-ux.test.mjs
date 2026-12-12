import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { localPoseSummary, moduleReleaseStatus, releaseStateLabel, releaseModuleName } from '../../src/lib/kclReleaseUx.ts';

test('standalone pose catalogue counts actual records and distinct referenced illustrations, not practice projections', () => {
  const slot = asset_ref => ({ asset_ref });
  const rows = Array.from({length:88}, (_,i) => ({mannequin_angled:slot(i<73 ? `local-image-${i}` : null)}));
  rows[0].mannequin_front = slot('local-image-1');
  assert.deepEqual(localPoseSummary(rows),{poses:88,imageRefs:73,linkedSlots:74});
  assert.deepEqual(localPoseSummary([]),{poses:0,imageRefs:0,linkedSlots:0});
});
test('empty, blocked, unreadable and ready states are distinct; a populated local collection is not release permission', () => {
  assert.equal(moduleReleaseStatus(false,true,true).label,'Még nincs kiadható tartalom');
  assert.equal(moduleReleaseStatus(false,true,false).label,'Előkészítés szükséges');
  assert.equal(moduleReleaseStatus(false,true,false,true).label,'Átnézés szükséges');
  assert.equal(moduleReleaseStatus(false,false,true).label,'Ellenőrzés szükséges');
  assert.equal(moduleReleaseStatus(true,true,false).label,'Kiválasztható');
  assert.equal(releaseModuleName('yasuragi'),'Yasuragi');
  assert.match(releaseStateLabel('pushed'),/telepítés nem igazolt/);
  assert.equal(releaseStateLabel('unknown'),'Ismeretlen állapot');
});
test('owner overview comes before advanced diagnostics; state and exact existing API confirmations are preserved', async () => {
  const page = await readFile('src/app/admin/kiadasok/page.tsx','utf8');
  const freeze = await readFile('src/app/admin/kcl-release/KclReleaseFreeze.tsx','utf8');
  const journal = await readFile('src/app/admin/kcl-release/KclReleaseJournalControls.tsx','utf8');
  assert.ok(page.indexOf('await isAdminRequest()')<page.indexOf('listKclReleaseHistory(root, repo)'));
  assert.ok(page.indexOf('module="shiori"') < page.indexOf('Haladó beállítások és diagnosztika'));
  assert.ok(page.indexOf('Haladó beállítások és diagnosztika') < page.indexOf('Jelölt SHA <input'));
  assert.match(page, /<details className=\{styles.diagnostic\}>/);
  assert.match(page, /readKclPoseCatalogue\(\).catch/);
  assert.match(page, /localPoseSummary\(poseCatalogue.poses\)/);
  assert.match(page, /disabled=\{!ready\}/);
  assert.match(page, /disabled=\{gitMismatch \|\| !git \|\| git.blockers.length > 0/);
  assert.match(freeze, /"X-KCL-Release-Confirmed": "freeze"/);
  assert.match(freeze, /expectedCandidateSha: candidateSha/);
  assert.match(freeze, /window.confirm/);
  assert.match(journal, /"X-KCL-Release-Confirmed": action/);
  assert.match(journal, /body.expectedCommit = action === "commit" \? journal.head : journal.commit/);
  assert.match(journal, /disabled=\{busy \|\| !journal.gitAvailable\}/);
  assert.match(journal, /window.confirm/);
});

test('admin-only logo entry, Hungarian route and compatible old query links; route scoped background', async () => {
  const [menu, home, admin, legacy, page, css, wreath, freeze, journal] = await Promise.all([
    'src/app/KincstartoMenu.tsx','src/app/page.tsx','src/app/admin/page.tsx','src/app/admin/kcl-release/page.tsx',
    'src/app/admin/kiadasok/page.tsx','src/app/admin/kcl-release/release.module.css','src/app/wreath.module.css',
    'src/app/admin/kcl-release/KclReleaseFreeze.tsx','src/app/admin/kcl-release/KclReleaseJournalControls.tsx',
  ].map(path => readFile(path,'utf8')));
  assert.match(menu,/adminMode \? \(!selected && <Link href="\/admin\/kiadasok"/);
  assert.match(menu,/: adminMode \? \(\s*<Link href="\/admin\/kiadasok"/);
  assert.match(menu,/<HiddenAdminEntry \/>/);
  assert.match(home,/<KincstartoMenu\s*\/>/);
  assert.match(admin,/<KincstartoMenu adminMode \/>/);
  assert.doesNotMatch(admin,/KCL Kiadáskezelő|<nav/);
  assert.match(wreath,/\.adminLogoLink \{[\s\S]*?pointer-events: auto/);
  assert.match(legacy,/await isAdminRequest\(\)/);
  assert.match(legacy,/\["modules", "submitted", "candidateSha"\]/);
  assert.match(legacy,/params\.append\(key, item\)/);
  assert.match(legacy,/redirect\(suffix \? `\/admin\/kiadasok\?\$\{suffix\}`/);
  assert.match(page,/\{ready && <label className=\{styles.pick\}/);
  assert.match(page,/styles.moduleRow/);
  assert.match(css,/:global\(body\):has\(\.page\) \{ background:/);
  assert.match(css,/@media \(max-width:620px\)/);
  for (const source of [page, freeze, journal]) assert.doesNotMatch(source,/\/admin\/kcl-release(?:\?|["`])/);
});


test('failed or pending sends show readback before retry and long operations have visible feedback', async () => {
  const [page, form, journal, freeze] = await Promise.all([
    'src/app/admin/kiadasok/page.tsx','src/app/admin/kcl-release/KclReleasePreviewForm.tsx',
    'src/app/admin/kcl-release/KclReleaseJournalControls.tsx','src/app/admin/kcl-release/KclReleaseFreeze.tsx',
  ].map(path => readFile(path,'utf8')));
  assert.match(journal, /journal.state === "push-failed" \? \(retryChecked \? \["push", "reconcile"\] : \["reconcile"\]\)/);
  assert.match(journal, /const current = await refresh\(\).catch/);
  assert.match(journal, /current\?\.state === "pushed"/);
  assert.match(journal, /aria-busy=\{busy\}/);
  assert.match(form, /method="get" action="\/admin\/kiadasok#kiadas-elonezet"/);
  assert.match(form, /disabled=\{busy\}/);
  assert.match(page, /id="kiadas-elonezet"/);
  assert.match(page, /yasuragi.counts.cataloguePoses/);
  assert.match(page, /fileStats.added\} új fájl · \{fileStats.modified\} módosítás · \{fileStats.removed\} törlés/);
  assert.match(freeze, /if \(saved\?\.state\) setState\(saved.state\)/);
});
