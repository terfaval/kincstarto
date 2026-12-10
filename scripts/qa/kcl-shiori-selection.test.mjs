import test from 'node:test';
import assert from 'node:assert/strict';
import { planUnified } from '../../src/lib/shioriUnified.ts';
import { shioriSelectionUnits, selectShioriResult, shioriSelectionPreviewSha } from '../../src/lib/kclShioriSelection.ts';
import { readFileSync } from 'node:fs';

const baseSha='a'.repeat(64), baseEtag='"old"';
const current={library_version:'1',books:[{id:'a',title:'A',publisher:'Old',summary_short:'Old text',related:['b'],status:'folyamatban',notes:'private note'},{id:'b',title:'B'}],thematic_pills:[{slug:'t',label:'Old theme'}],tag_labels:{x:'Old label'},paths:[{id:'p',title:'Old path',items:[{book_id:'a',comment:'private comment'}],progress:25}]};
const source={format:'shiori.result.v1',baseSha,changes:{books:[{id:'a',publisher:null,summary_short:'New text',related:['b','c']},{id:'b',title:'B'},{id:'c',title:'C',summary_short:'New book',status:'olvasatlan'}],tag_labels:{x:null,y:'Y'},thematic_pills:[{slug:'t',label:'New theme'}],paths:[{id:'p',title:'New path',items:[{book_id:'a'},{book_id:'c'}]}]}};
const full=planUnified(current,source,baseSha);
const units=shioriSelectionUnits(current,full);
const find=(group,id,field=null)=>units.find(u=>u.group===group&&u.recordId===id&&u.field===field).id;

test('native effective units are field-level for existing books and atomic for new/related records, with private preview fields removed',()=>{
  assert.equal(units.length,8);
  assert.equal(units.filter(u=>u.recordId==='b').length,0);
  assert.equal(units.filter(u=>u.recordId==='c').length,1);
  assert.equal(units.find(u=>u.field==='publisher').after,null);
  assert.doesNotMatch(JSON.stringify(units),/private note|private comment|"status"|"progress"/);
});
test('selected subset preserves explicit null, skips unrelated fields and records, and retains native planner',()=>{
  const chosen=[find('books','a','publisher'),find('tag_labels','x')];
  const picked=selectShioriResult(source,units,chosen);
  assert.deepEqual(picked.source.changes,{books:[{id:'a',publisher:null}],tag_labels:{x:null}});
  const plan=planUnified(current,picked.source,baseSha);
  assert.equal(plan.candidate.books[0].publisher,undefined);
  assert.equal(plan.candidate.books[0].summary_short,'Old text');
  assert.equal(plan.candidate.books[0].notes,'private note');
  assert.deepEqual(plan.candidate.books[1],current.books[1]);
  assert.equal(plan.candidate.books.length,2);
  assert.deepEqual(plan.candidate.paths,current.paths);
  assert.equal(plan.candidate.tag_labels.x,undefined);
});
test('all/default, empty and atomic selection preserve native semantics and canonical order',()=>{
  const all=selectShioriResult(source,units,undefined);
  assert.deepEqual(planUnified(current,all.source,baseSha).candidate,full.candidate);
  const empty=selectShioriResult(source,units,[]);
  assert.deepEqual(empty.source.changes,{});
  assert.equal(planUnified(current,empty.source,baseSha).changeCount,0);
  const chosen=[find('paths','p'),find('books','c'),find('books','a','related')];
  const picked=selectShioriResult(source,units,chosen);
  assert.deepEqual(picked.source.changes.books,[source.changes.books[0]&&{id:'a',related:['b','c']},source.changes.books[2]]);
  assert.deepEqual(picked.source.changes.paths,source.changes.paths);
  assert.deepEqual(picked.selectedIds,selectShioriResult(source,units,[...chosen].reverse()).selectedIds);
});
test('unknown, duplicate, malformed and forged partial-record selections fail closed',()=>{
  for(const selection of [null,'all',[1],['unknown'],[find('books','c'),find('books','c')],[JSON.stringify(['books','c','title'])]]) assert.throws(()=>selectShioriResult(source,units,selection),/kijelölése/);
});
test('preview identity binds original Result, selected IDs, task and both base revisions',()=>{
  const input={source,selectedIds:[find('books','a','publisher')],taskId:'task-a',baseSha,baseEtag};
  const sha=shioriSelectionPreviewSha(input);
  assert.equal(sha,shioriSelectionPreviewSha({...input}));
  for(const change of [{selectedIds:[]},{taskId:'task-b'},{baseSha:'b'.repeat(64)},{baseEtag:'"new"'},{source:{...source,changes:{}}},{coverReview:{covers:[]}}]) assert.notEqual(sha,shioriSelectionPreviewSha({...input,...change}));
});
test('route validates full and selected native plan, checks preview identity before write, UI requires re-preview',()=>{
  const route=readFileSync(new URL('../../src/app/api/admin/spirit/unified/route.ts',import.meta.url),'utf8');
  const ui=readFileSync(new URL('../../src/components/spirit/SpiritJsonTransfer.tsx',import.meta.url),'utf8');
  assert.match(route,/assertShioriTaskResult[\s\S]*?const fullPlan = planUnified/);
  assert.match(route,/validateSpiritLibrary\(fullPlan.candidate\)[\s\S]*?selectShioriResult[\s\S]*?validateSpiritLibrary\(plan.candidate\)/);
  assert.match(route,/payload.selectionPreviewSha !== selection.previewSha[\s\S]*?await writeKclShiori/);
  assert.match(ui,/!confirmed\|\|selectionDirty\|\|busy/);
  assert.match(ui,/Kijelölés újraellenőrzése/);
});
