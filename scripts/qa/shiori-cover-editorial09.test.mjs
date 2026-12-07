import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {renderIllustrationCover,illustrationRendererVersion,ILLUSTRATION_RENDERER_VERSION,EDITORIAL_RENDERER_VERSION} from '../../src/features/shiori/covers/illustration-renderer.ts';
import {editorialText} from '../../src/features/shiori/covers/renderer.ts';
import {defaultEditorialIllustrationDesign as editorial,defaultIllustrationDesign as centered,validIllustrationDesign,validFamilyPalette,visibleSpineCredit,LIVING_STYLE,ILLUSTRATION_STYLE,livingPalettes,encodeLivingContrastReport} from '../../src/features/shiori/covers/styles.ts';
import {projectCoverBook,revisionId,sha256} from '../../src/features/shiori/covers/core.ts';
const display={title:'A hét taoista mester',author:'Eva Wong',translator:'Kiss Zoltán'};
const art=await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="768" height="512"><path d="M40 380 L190 70 400 240 720 110 670 450Z" fill="#8c9e88"/><path d="M140 420Q440 350 470 160" stroke="#e4dbca" stroke-width="30" fill="none"/></svg>')).png().toBuffer();
test('09: optional editorial design validates strictly, old renderer identity preserved',()=>{
 assert.ok(validIllustrationDesign(editorial));assert.ok(validIllustrationDesign(centered));
 assert.ok(validIllustrationDesign({...editorial,emphasisWord:2}));
 for(const v of [{...centered,emphasisWord:2},{...editorial,emphasisWord:2.5},{...editorial,emphasisWord:-1},{...editorial,emphasisWord:128},{...editorial,titleLayout:'random'},{...editorial,extra:1}])assert.equal(validIllustrationDesign(v),false);
 assert.equal(illustrationRendererVersion(centered),ILLUSTRATION_RENDERER_VERSION);assert.equal(illustrationRendererVersion(editorial),EDITORIAL_RENDERER_VERSION);assert.notEqual(EDITORIAL_RENDERER_VERSION,ILLUSTRATION_RENDERER_VERSION);
 const rev={bookId:'pilot',artworkSha:sha256(art),coverInputSha:'a'.repeat(64),displaySha:'b'.repeat(64),layout:'B',palette:'jade',styleVersion:ILLUSTRATION_STYLE,rendererVersion:EDITORIAL_RENDERER_VERSION,visualFamily:'taoist_classics',illustrationDesign:editorial};assert.notEqual(revisionId(rev),revisionId({...rev,illustrationDesign:{...editorial,emphasisWord:2}}));
});
test('09: natural linen only extends v3 family rules and schemas',()=>{
 for(const family of ['taoist_inner_alchemy','tibetan','psychology_self_knowledge','literature_myth']){
  assert.equal(validFamilyPalette(family,'natural_linen',LIVING_STYLE),false);assert.equal(validFamilyPalette(family,'natural_linen',ILLUSTRATION_STYLE),true);
 }
 assert.equal(validFamilyPalette('unknown','natural_linen',ILLUSTRATION_STYLE),false);assert.equal(validFamilyPalette('taoist_classics','night_blue',ILLUSTRATION_STYLE),false);
 for(const name of ['cover-startup-v3.schema.json','cover-illustration-direct.schema.json']){
  const schema=JSON.parse(readFileSync(`src/features/shiori/covers/resources/${name}`,'utf8'));assert.match(JSON.stringify(schema),/natural_linen/);
 }
});
test('09: unknown author disappears; explicit translation credit and title are retained',()=>{
 const p=projectCoverBook({id:'arany',title:'Az aranyvirág titka',author:'Ismeretlen szerző',translator:'Hetényi Ernő'},ILLUSTRATION_STYLE);
 assert.equal(p.display.author,null);assert.equal(p.display.translator,'Hetényi Ernő');assert.equal(visibleSpineCredit('Ismeretlen szerző',ILLUSTRATION_STYLE),'');assert.equal(visibleSpineCredit('Eva Wong',ILLUSTRATION_STYLE),'Eva Wong');assert.equal(visibleSpineCredit('Ismeretlen szerző',LIVING_STYLE),'Ismeretlen szerző');
 const a=editorialText({...p.display,translator:null}),b=editorialText({...p.display,translator:null,author:'Ismeretlen szerző'});assert.deepEqual(a,b);assert.equal(a.secondary,'');assert.equal(a.dash,'');assert.ok(a.title);assert.ok(editorialText(p.display).secondary);
 assert.throws(()=>editorialText(display,4),/címszó/);assert.notEqual(editorialText(display,1).title,editorialText(display,2).title);
});
test('09: deterministic editorial renders, source unchanged, distinct backgrounds and actual contrast',async()=>{
 const before=sha256(art),a=await renderIllustrationCover(art,display,'B','natural_linen',editorial),b=await renderIllustrationCover(art,display,'B','jade',editorial);
 assert.deepEqual(await renderIllustrationCover(art,display,'B','natural_linen',editorial),a);assert.notEqual(sha256(a.composed),sha256(b.composed));assert.equal(sha256(art),before);
 const old=await renderIllustrationCover(art,display,'B','natural_linen',centered);assert.notEqual(sha256(a.composed),sha256(old.composed));
 for(const v of [a,b]){assert.equal(v.contrastReport.correction,0);encodeLivingContrastReport(v.contrastReport);const m=await sharp(v.composed).metadata();assert.equal(m.width,1024);assert.equal(m.height,1280);assert.equal(m.hasAlpha,false);}
 assert.equal(a.contrastReport.warning,false);
});
test('09: editorial fits single, accented, long and multiline titles; all palette options work',async()=>{
 const titles=['Út','Az aranyvirág titka','Az ember és szimbólumai','Tao Te King – A változások könyve és a belső út művészete'];
 for(const [i,palette] of Object.keys(livingPalettes).entries()){
  const d={title:titles[i%titles.length],author:i%2?null:'Őri Árpád',translator:i%2?null:'Kiss Zoltán'};
  const r=await renderIllustrationCover(art,d,i%2?'D':'B',palette,{...editorial,scalePct:i%2?45:85,verticalAlign:i%2?'upper':'lower'});encodeLivingContrastReport(r.contrastReport);assert.ok(r.composed.length);
 }
});
test('09: new single-book UI selects editorial or legacy centered and word; existing gates retained',()=>{
 const source=readFileSync('src/components/spirit/ShioriCoverStudio.tsx','utf8');assert.match(source,/useState<IllustrationDesign>\(defaultEditorialIllustrationDesign\)/);assert.match(source,/Kiemelt címszó/);assert.match(source,/Klasszikus · középre zárt/);assert.match(source,/setDesign\(revision.illustrationDesign\)/);assert.match(source,/singleIllustrationManifest\(startup,digest,single,design\)/);assert.match(source,/action: "activate"/);
});
