import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { releaseRecordChanges, releaseFileSummary, frozenFileSummary, releaseModuleLinks } from '../../src/lib/kclReleaseOverview.ts';
import { requestedKclModules } from '../../src/lib/kclReleaseSelection.ts';

test('record comparison distinguishes additions, removals and changed content; object ordering is immaterial', () => {
  const before = [{id:'a',title:'A',nested:{x:1,y:2}}, {id:'b',title:'B'}, {id:'c',title:'C',items:[1,2]}];
  const after = [{id:'a',title:'A',nested:{y:2,x:1}}, {id:'c',title:'C',items:[2,1]}, {id:'d',title:'D'}];
  assert.deepEqual(releaseRecordChanges(before,after,'Tea',row=>row.title), [
    {id:'b',kind:'Tea',label:'B',change:'removed'}, {id:'c',kind:'Tea',label:'C',change:'changed'}, {id:'d',kind:'Tea',label:'D',change:'added'},
  ]);
  assert.deepEqual(releaseRecordChanges(before,before,'Tea',row=>row.title),[]);
});
test('whole projection size and candidate diff counts are distinct', () => {
  assert.deepEqual(releaseFileSummary([{bytes:Buffer.alloc(10)},{bytes:Buffer.alloc(25)}]),{count:2,bytes:35});
  assert.deepEqual(frozenFileSummary([{change:'add',bytes:3},{change:'modify',bytes:5},{change:'same',bytes:7}],[{path:'removed'}]),{added:1,modified:1,unchanged:1,removed:1,bytes:15});
});
test('module selection never includes a blocked, duplicate or unrecognized module; explicit empty remains empty', () => {
  assert.deepEqual(requestedKclModules(['kaori','shiori','shiori','nope'],'1',['shiori']),['shiori']);
  assert.deepEqual(requestedKclModules(undefined,'1',['shiori']),[]);
  assert.deepEqual(requestedKclModules(undefined,undefined,[]),[]);
  assert.deepEqual(Object.keys(releaseModuleLinks),['shiori','yasuragi','kaori']);
});
test('read-only page uses native readiness, distinguishes missing baselines, drafts and local versus deployed state', async () => {
  const page=await readFile('src/app/admin/kiadasok/page.tsx','utf8');
  const shiori=await readFile('src/lib/kclShioriProjection.ts','utf8');
  const kaori=await readFile('src/lib/kclKaoriProjection.ts','utf8');
  const yasuragi=await readFile('src/lib/kclYasuragiProjection.ts','utf8');
  assert.ok(page.indexOf('await isAdminRequest()')<page.indexOf('reviewKclShiori(root).catch'));
  assert.match(page,/if \(!root\) return/);
  assert.match(page,/disabled=\{!ready\}/);
  assert.match(page,/shiori\?\.candidate\?\.readyForRelease && !shiori\.blocked/);
  assert.match(page,/if \(kaori\?\.readyForRelease\)/);
  assert.match(page,/if \(yasuragi\?\.readyForRelease\)/);
  assert.match(page,/freezeKclCandidate\(repo, selected\)/);
  assert.match(page,/changes === null/);
  assert.match(page,/draftPage\.hasMore/);
  assert.match(page,/Nincs ellenőrizve/);
  assert.doesNotMatch(page,/verifyKclGitReleaseBoundary\(|\bfetch\(|method="post"|writeFile\(/);
  assert.match(shiori,/removedActive\.length > 0/);
  assert.match(shiori,/item\.status === "staged" \|\| item\.status === "approved"/);
  // Closure introduced a separate verified owner-adoption path; preserve both gates.
  assert.match(kaori,/const adoption = await readKclOwnerAdoption\(root\)/);
  assert.match(kaori,/const ownerAdopted = !!adoption && !first.catalog.migrationBaseSha/);
  assert.match(kaori,/const readyForRelease = \(!!approval && sourceMatched && hasAcceptedGraph\) \|\| ownerAdopted/);
  assert.match(yasuragi,/readyForRelease: releaseBlockers.length === 0/);
  assert.match(yasuragi,/!kclFixtureSourceIdentity\(full.body.sourceIdentity\)/);
  assert.match(yasuragi,/!fullV1Matches/);
  assert.match(yasuragi,/unverifiedAcceptedIds.length/);
});
