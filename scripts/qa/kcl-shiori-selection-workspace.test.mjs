import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeKclShiori, readKclShiori, writeKclShiori } from '../../src/lib/kclShioriStore.ts';
import { publicShioriJson } from '../../src/lib/shioriPrivateState.ts';
import { validateSpiritLibrary } from '../../src/lib/spiritSchema.ts';
import { planUnified } from '../../src/lib/shioriUnified.ts';
import { shioriSelectionUnits, selectShioriResult, shioriSelectionPreviewSha } from '../../src/lib/kclShioriSelection.ts';
import { previewKclShioriEdit } from '../../src/lib/kclShioriProjection.ts';

test('selected plan checks real catalogue dependencies, recomputes cover diff and preserves CAS',async()=>{
  const root=await mkdtemp(join(tmpdir(),'kcl-selection-'));
  try {
    const raw=JSON.parse(await readFile(new URL('../../data/spirit/library.json',import.meta.url),'utf8'));
    const initial=await initializeKclShiori(root,JSON.parse(publicShioriJson(raw)),'fixture');
    const original=initial.library.books[0];
    const newId='kcl_selection_fixture_new';
    assert.ok(!initial.library.books.some(b=>b.id===newId));
    const {status,notes,...editorial}=original;
    // Use only fields recognized by the native import planner. A new record must be complete.
    const newBook={id:newId,title:'Fixture new book',author:editorial.author,tradition:editorial.tradition,level:editorial.level,summary_short:editorial.summary_short,recommendation:editorial.recommendation,themes:editorial.themes,language:editorial.language,format:editorial.format};
    const result={format:'shiori.result.v1',baseSha:initial.sha256,changes:{books:[{id:original.id,title:original.title+' — fixture',summary_short:'Fixture: kiválasztott ismertető.',related:[...(original.related??[]),newId]},newBook]}};
    const full=planUnified(initial.library,result,initial.sha256);
    const units=shioriSelectionUnits(initial.library,{...full,candidate:validateSpiritLibrary(full.candidate)});
    const pick=(field)=>units.find(u=>u.recordId===original.id&&u.field===field).id;
    const missing=selectShioriResult(result,units,[pick('related')]);
    assert.throws(()=>validateSpiritLibrary(planUnified(initial.library,missing.source,initial.sha256).candidate),/missing related id/);
    assert.equal((await readKclShiori(root)).workspaceSha,initial.workspaceSha);
    const selected=selectShioriResult(result,units,[pick('summary_short')]);
    const candidate=validateSpiritLibrary(planUnified(initial.library,selected.source,initial.sha256).candidate);
    const review=await previewKclShioriEdit(root,initial.library,candidate);
    assert.deepEqual(review.diff.map(row=>[row.bookId,row.fields]),[[original.id,['summary_short']]]);
    assert.equal(review.covers.length,1);
    assert.equal((await readKclShiori(root)).workspaceSha,initial.workspaceSha);
    const identity={source:result,selectedIds:selected.selectedIds,baseSha:initial.sha256,baseEtag:initial.etag,coverReview:review};
    assert.notEqual(shioriSelectionPreviewSha(identity),shioriSelectionPreviewSha({...identity,coverReview:{...review,covers:[]}}));
    await writeKclShiori(root,initial,candidate);
    const after=await readKclShiori(root);
    assert.equal(after.library.books[0].title,original.title);
    assert.equal(after.library.books[0].summary_short,'Fixture: kiválasztott ismertető.');
    assert.equal(after.library.books.length,initial.library.books.length);
    assert.equal(after.source,'fixture');
    await assert.rejects(()=>writeKclShiori(root,initial,candidate),/revision conflict/i);
    assert.equal((await readKclShiori(root)).sha256,after.sha256);
  } finally { await rm(root,{recursive:true,force:true}); }
});
