import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bibliographyInput, bibliographyPatch, bibliographyLine, BIBLIOGRAPHY_FIELDS } from '../../src/lib/shioriBibliography.ts';
import { planUnified, startup } from '../../src/lib/shioriUnified.ts';
import { planSpiritJsonImport, SpiritJsonImportError } from '../../src/lib/spiritJsonImport.ts';
import { publicShioriJson } from '../../src/lib/shioriPrivateState.ts';
const library = JSON.parse(readFileSync(new URL('../../data/spirit/library.json', import.meta.url), 'utf8'));
const id = library.books[0].id;
const fields = {publisher:'Gondolat',year:'1980',translator:'Teszt Elek',original_title:'Original title',original_year:'1900',edition:'Első kiadás',isbn:'963-280-353-1',page_count:469};
const result = (book) => ({format:'shiori.result.v1',baseSha:'test-sha',changes:{books:[{id,...book}]}});
test('all bibliographic fields are accepted, exported and preserved through public serialization', () => {
  const active = structuredClone(library);
  active.books[0].status = 'befejezett'; active.books[0].notes = 'private';
  const plan = planUnified(active,result(fields),'test-sha');
  const updated = plan.candidate.books[0];
  for(const [key,value] of Object.entries(fields)) assert.equal(updated[key],value);
  assert.equal(updated.status,'befejezett'); assert.equal(updated.notes,'private');
  assert.deepEqual(plan.candidate.books.slice(1),active.books.slice(1)); assert.deepEqual(plan.candidate.paths,active.paths);
  const kit = startup(plan.candidate,'new-sha');
  assert.deepEqual(kit.bibliography_fields.map(f=>f.key), BIBLIOGRAPHY_FIELDS.map(f=>f.key));
  for(const [key,value] of Object.entries(fields)) assert.equal(kit.library.books[0][key],value);
  assert.equal(kit.library.books[0].notes,undefined); assert.equal(kit.library.books[0].status,undefined);
  assert.equal(JSON.parse(publicShioriJson(plan.candidate)).books[0].publisher,'Gondolat');
  assert.ok(plan.summary.bookFields[0].bibliography.some(d=>d.field==='page_count'&&d.after===469));
  assert.throws(()=>planUnified(active,result(fields),'other-sha'),SpiritJsonImportError);
});
test('optional fields clear only on explicit null; older results leave new fields untouched', () => {
  const active=planUnified(library,result(fields),'test-sha').candidate;
  const plan=planUnified(active,result({publisher:null, tags:['test']}),'test-sha');
  assert.equal(plan.candidate.books[0].publisher,undefined);
  assert.equal(plan.candidate.books[0].translator,fields.translator);
  assert.equal(plan.summary.bookFields[0].bibliography[0].after,null);
  assert.deepEqual(planSpiritJsonImport(active,{books:[{id,tags:['test']}]},'upsert').candidate.books[0].publisher,fields.publisher);
});
test('invalid bibliographic types, blanks and nonpositive or fractional page counts fail', () => {
  for(const patch of [{page_count:'469'},{page_count:0},{page_count:2.5},{page_count:-1},{publisher:'   '},{isbn:123},{translator:[]}]) {
    assert.throws(()=>planUnified(library,result(patch),'test-sha'),SpiritJsonImportError);
  }
});
test('manual editing produces only changed fields, supports clearing, and rejects invalid pages', () => {
  const book={id,...fields}; const input=bibliographyInput(book);
  assert.deepEqual(bibliographyPatch(book,input),{id});
  assert.deepEqual(bibliographyPatch(book,{...input,publisher:'',page_count:'470'}),{id,publisher:null,page_count:470});
  assert.throws(()=>bibliographyPatch(book,{...input,page_count:'1.2'}));
  assert.equal(bibliographyLine(book),'Gondolat · 1980 · 469 oldal');
  assert.equal(bibliographyLine({}),'');
});
test('catalog schema preserves new fields and rejects invalid values', async (t) => {
  let validateSpiritLibrary;
  try { ({validateSpiritLibrary}=await import('../../src/lib/spiritSchema.ts')); }
  catch(error) { if(error.code==='ERR_MODULE_NOT_FOUND' && String(error.message).includes("'zod'")) {t.skip('Zod absent from dependency-free ZIP; rerun in installed checkout');return;} throw error; }
  const active=planUnified(library,result(fields),'test-sha').candidate;
  const parsed=validateSpiritLibrary(active);
  for(const [key,value] of Object.entries(fields)) assert.equal(parsed.books[0][key],value);
  assert.doesNotThrow(()=>validateSpiritLibrary(library));
  for(const invalid of [{page_count:0},{page_count:'469'},{publisher:'   '},{isbn:123}]) {
    const copy=structuredClone(active); Object.assign(copy.books[0],invalid);
    assert.throws(()=>validateSpiritLibrary(copy));
  }
});


test('06: editable edition display credit does not rewrite author or translator',()=>{
 const book=library.books[0];const input=bibliographyInput(book);
 const patch=bibliographyPatch(book,{...input,author_display_short:'Edition credit'});
 assert.deepEqual(patch,{id:book.id,author_display_short:'Edition credit'});
 const plan=planUnified(library,result({author_display_short:'Edition credit'}),'test-sha');
 assert.equal(plan.candidate.books[0].author,book.author);assert.equal(plan.candidate.books[0].translator,book.translator);
 assert.equal(plan.candidate.books[0].author_display_short,'Edition credit');
 assert.throws(()=>planUnified(library,result({author_display_short:'  '}),'test-sha'),SpiritJsonImportError);
});
