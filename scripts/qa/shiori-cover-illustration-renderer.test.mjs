import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {renderIllustrationCover,inspectIllustration,ILLUSTRATION_RENDERER_VERSION} from '../../src/features/shiori/covers/illustration-renderer.ts';
import {ILLUSTRATION_STYLE,defaultIllustrationDesign,validIllustrationDesign,livingPalettes} from '../../src/features/shiori/covers/styles.ts';
import {revisionId,sha256,projectCoverBook} from '../../src/features/shiori/covers/core.ts';
const display={title:'A hét taoista mester',author:'Eva Wong',translator:'Kiss Zoltán'};
const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="768" height="512"><path d="M50 400 Q210 90 365 250T720 130L680 420Q340 490 50 400Z" fill="#8c9e88"/><path d="M180 420Q290 280 450 330T650 170" stroke="#e4dbca" stroke-width="30" fill="none"/></svg>');
const art=await sharp(svg).png().toBuffer();
const opaque=await sharp(art).flatten({background:'#d9cdb6'}).png().toBuffer();
const empty=await sharp({create:{width:512,height:512,channels:4,background:{r:0,g:0,b:0,alpha:0}}}).png().toBuffer();
test('08: illustration design validates bounded integer settings and is revision identity',()=>{
 for(const v of [{...defaultIllustrationDesign,scalePct:72.5},{...defaultIllustrationDesign,scalePct:44},{...defaultIllustrationDesign,verticalAlign:'any'},{...defaultIllustrationDesign,ink:'red'},{...defaultIllustrationDesign,extra:true}])assert.equal(validIllustrationDesign(v),false);
 assert.equal(validIllustrationDesign(defaultIllustrationDesign),true);
 const rev={bookId:'pilot',artworkSha:sha256(art),coverInputSha:'a'.repeat(64),displaySha:'b'.repeat(64),layout:'B',palette:'jade',styleVersion:ILLUSTRATION_STYLE,rendererVersion:ILLUSTRATION_RENDERER_VERSION,visualFamily:'taoist_classics',illustrationDesign:defaultIllustrationDesign};
 for(const d of [{...defaultIllustrationDesign,scalePct:55},{...defaultIllustrationDesign,verticalAlign:'lower'},{...defaultIllustrationDesign,ink:'#293330'}])assert.notEqual(revisionId(rev),revisionId({...rev,illustrationDesign:d}));
 assert.equal(projectCoverBook({id:'a_het_taoista_mester',title:display.title,author:'Ismeretlen szerző',translator:display.translator,isbn:'9638683902'},ILLUSTRATION_STYLE).display.author,'Eva Wong');
});
test('08: B requires transparent outer pixels, D permits opaque painting; corrupt/empty/oversize input rejected',async()=>{
 const checked=await inspectIllustration(art,'B');assert.ok(checked.bounds.width<768);assert.ok(checked.bounds.height<512);
 await assert.rejects(()=>inspectIllustration(opaque,'B'),/átlátszó/);await inspectIllustration(opaque,'D');
 await assert.rejects(()=>inspectIllustration(empty,'B'),/átlátszó/);await assert.rejects(()=>inspectIllustration(empty,'D'),/átlátszó/);
 await assert.rejects(()=>inspectIllustration(Buffer.from('not PNG'),'D'));await assert.rejects(()=>inspectIllustration(art.subarray(0,art.length-10),'B'));
 await assert.rejects(()=>inspectIllustration(Buffer.concat([art,Buffer.from('extra')]),'B'));
 const small=await sharp(art).resize(256,256).png().toBuffer();await assert.rejects(()=>inspectIllustration(small,'B'));
 const badRatio=await sharp(art).resize(2048,512,{fit:'fill'}).png().toBuffer();await assert.rejects(()=>inspectIllustration(badRatio,'D'));
});
test('08: same master renders two distinct deterministic 4:5 covers with no title-zone wash',async()=>{
 const before=sha256(art),a=await renderIllustrationCover(art,display,'B','jade',defaultIllustrationDesign);
 const b=await renderIllustrationCover(art,display,'B','natural_linen',{scalePct:55,verticalAlign:'lower',ink:'auto'});
 assert.deepEqual(await renderIllustrationCover(art,display,'B','jade',defaultIllustrationDesign),a);assert.notEqual(sha256(a.composed),sha256(b.composed));assert.equal(sha256(art),before);
 for(const [rendered,color] of [[a,'#3F8171'],[b,'#E4DBCA']]){
  for(const [key,w,h] of [['composed',1024,1280],['preview',640,800],['thumbnail',160,200]]){const m=await sharp(rendered[key]).metadata();assert.equal(m.width,w);assert.equal(m.height,h);assert.equal(m.hasAlpha,false);}
  const {data,info}=await sharp(rendered.composed).raw().toBuffer({resolveWithObject:true});const pixel=(x,y)=>Array.from(data.subarray((y*info.width+x)*3,(y*info.width+x)*3+3));const expected=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));assert.deepEqual(pixel(1,1),expected);assert.deepEqual(pixel(1,601),expected);assert.equal(rendered.contrastReport.correction,0);
 }
});
test('08: all palettes and B/D positions render; geometry changes only illustration zone',async()=>{
 for(const palette of Object.keys(livingPalettes)){const result=await renderIllustrationCover(opaque,display,'D',palette,{...defaultIllustrationDesign,scalePct:45});assert.equal(result.contrastReport.correction,0);}
 const make=(scalePct,verticalAlign)=>renderIllustrationCover(art,display,'B','jade',{scalePct,verticalAlign,ink:'auto'});
 const a=await make(45,'upper'),b=await make(85,'lower');assert.notEqual(sha256(a.composed),sha256(b.composed));
 const ar=await sharp(a.composed).raw().toBuffer(),br=await sharp(b.composed).raw().toBuffer();assert.deepEqual(ar.subarray(0,538*1024*3),br.subarray(0,538*1024*3));assert.deepEqual(ar.subarray(1100*1024*3),br.subarray(1100*1024*3));
});
