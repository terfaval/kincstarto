import test from 'node:test';
import assert from 'node:assert/strict';
import { describeStartup, startupHash, startupJson } from '../../src/lib/kclStartupManifest.ts';
import { shioriTaskScope, assertShioriTaskResult } from '../../src/lib/kclShioriAuthoringCore.ts';
import { planUnified } from '../../src/lib/shioriUnified.ts';

const baseSha = 'a'.repeat(64);
const context = { taskId:'fixture-task', module:'shiori', task:'edit_books', createdAt:'2026-12-09T00:00:00Z', baseSha, targetIds:['a','b'], relatedIds:['c'], context:'full', nativeFormat:'shiori.startup.v1', resultFormat:'shiori.result.v1', imageSlots:[], limitations:[] };
const books = [{id:'a',related:['c'],title:'A'},{id:'b',title:'B'},{id:'c',related:['a'],title:'C'}];
const result = changes => ({format:'shiori.result.v1',baseSha,changes});
const scope = (task, targetIds=[]) => ({...context,task,targetIds});
const check = (task, changes) => assertShioriTaskResult(task,result(changes),books.map(book=>book.id));

test('Startup manifest has exact byte lengths and hashes, and refuses unsafe/reserved paths', () => {
  const bytes = startupJson({name:'Árvíztűrő tükörfúrógép'});
  const manifest = describeStartup(context,[{path:'startup.json',role:'native-startup',bytes}]);
  assert.equal(manifest.format,'kcl.startup.v1');
  assert.deepEqual(manifest.files,[{path:'startup.json',role:'native-startup',bytes:bytes.length,sha256:startupHash(bytes)}]);
  for(const path of ['../file','a/../file','/abs','a\\b','MANIFEST.JSON','a//b']) assert.throws(()=>describeStartup(context,[{path,role:'native-startup',bytes}]),/path/i);
  assert.throws(()=>describeStartup(context,[{path:'a',role:'x',bytes},{path:'A',role:'x',bytes}]),/path/i);
  assert.throws(()=>describeStartup({...context,baseSha:'bad'},[]),/revision/i);
});
test('single/bulk scope validates stable IDs and identifies related reference records', () => {
  assert.deepEqual(shioriTaskScope('edit_books',['a','b'],books),{kind:'edit_books',targetIds:['a','b'],relatedIds:['c']});
  assert.deepEqual(shioriTaskScope('audit',[],books).targetIds,[]);
  for(const targets of [[],['missing'],['a','a'],[1]]) assert.throws(()=>shioriTaskScope('bibliography',targets,books));
  assert.throws(()=>shioriTaskScope('new_book',['a'],books));
});
test('task Result is scoped in addition to the native planner, untouched records remain', () => {
  const source=result({books:[{id:'a',summary_short:'Javított ismertető'},{id:'b',publisher:'Kiadó'}]});
  assert.doesNotThrow(()=>assertShioriTaskResult(context,source,['a','b','c']));
  const plan=planUnified({books,thematic_pills:[],library_version:'1'},source,baseSha);
  assert.equal(plan.changeCount,2);
  assert.deepEqual(plan.candidate.books[2],books[2]);
  assert.throws(()=>check(context,{books:[{id:'c',title:'más'}]}));
  assert.throws(()=>check(context,{tag_labels:{x:'X'}}));
  assert.throws(()=>check(context,{books:[{id:'a',notes:'privát'}]}));
  assert.throws(()=>assertShioriTaskResult(context,{...source,baseSha:'b'.repeat(64)},['a','b','c']));
});
test('bibliography/new book/organization each enforce their advertised boundary', () => {
  assert.doesNotThrow(()=>check(scope('bibliography',['a']),{books:[{id:'a',page_count:100,publisher:null}]}));
  assert.throws(()=>check(scope('bibliography',['a']),{books:[{id:'a',summary_short:'x'}]}));
  assert.doesNotThrow(()=>check(scope('new_book'),{books:[{id:'new_book',title:'Új'}]}));
  assert.throws(()=>check(scope('new_book'),{books:[{id:'a'}]}));
  assert.throws(()=>check(scope('new_book'),{books:[{id:'new_a'},{id:'new_b'}]}));
  assert.doesNotThrow(()=>check(scope('organize'),{books:[{id:'a',related:['b']}],tag_labels:{x:'X'}}));
  assert.throws(()=>check(scope('organize'),{books:[{id:'new_book',related:['a']}]}));
  assert.throws(()=>check(scope('organize'),{books:[{id:'a',summary_short:'x'}]}));
});
