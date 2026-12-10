import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('KCL bound cover upload reuses original native export; direct and batch compatibility stay available',()=>{
 const studio=read('src/components/spirit/ShioriCoverStudio.tsx'),route=read('src/app/api/admin/spirit/covers/route.ts');
 assert.match(studio,/boundExport \? await fetch\(`\$\{API\}\?view=single-startup/);
 assert.match(studio,/startup\.exportId!==boundExport/);
 assert.match(studio,/singleFinishedManifest\(startup,digest,single/);
 assert.match(studio,/setBoundExport\(id\)/);
 assert.match(route,/if \(!root\) return json\(\{error:"Csak helyi tartalommódban érhető el\."\},403\)/);
 assert.match(route,/const denied = await requireAdmin\(request\)/);
 assert.match(route,/await singleCoverStartupPackage\(store,ledger\)/);
 assert.match(route,/kind === "startup-zip"/);
});
test('KCL task closure is part of the one catalogue write and closed task is blocked before planning',()=>{
 const route=read('src/app/api/admin/spirit/unified/route.ts'),store=read('src/lib/kclShioriStore.ts'),ui=read('src/components/spirit/ShioriAuthoringTasks.tsx');
 assert.ok(route.indexOf('taskReceipts.some')<route.indexOf('const fullPlan'));
 assert.match(route,/writeKclShiori\(localRoot,[^\n]+validated, completion\)/);
 assert.match(store,/library: JSON\.parse\(publicShioriJson\(library\)\), taskReceipts/);
 assert.match(store,/cas\(KEY, previous\.workspaceSha, bytes\)/);
 assert.match(ui,/disabled=\{completed\(task\)\}/);
});
