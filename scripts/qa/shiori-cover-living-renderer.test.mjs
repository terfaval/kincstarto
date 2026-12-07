import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import { renderCover,LIVING_RENDERER_VERSION,RENDERER_VERSION } from '../../src/features/shiori/covers/renderer.ts';
import {LIVING_STYLE,livingPalettes,livingFamilies,livingContrast,livingSpinePalette,validFamilyPalette} from '../../src/features/shiori/covers/styles.ts';
import {revisionId,sha256} from '../../src/features/shiori/covers/core.ts';
const display={title:'Az aranyvirág titka – őrzött fény és belső út',author:null,translator:'Hetényi Ernő; Pressing Lajos'};
const makeMaster=async color=>sharp({create:{width:1024,height:1536,channels:3,background:color}}).png().toBuffer();
const raw=async image=>sharp(image).removeAlpha().raw().toBuffer();

test('Living palette and family map match versioned spec; every spine has measured nominal contrast',async()=>{
  const spec=JSON.parse(await readFile(new URL('../../src/features/shiori/covers/resources/style-spec-living-v2.json',import.meta.url),'utf8'));
  assert.deepEqual(livingPalettes,spec.palettes);assert.deepEqual(livingFamilies,spec.visualFamilies);
  assert.equal(Object.keys(livingPalettes).length,8);assert.equal(Object.keys(livingFamilies).length,8);
  for(const [family,colors] of Object.entries(livingFamilies)){assert.equal(colors.length,3);for(const color of colors)assert.ok(validFamilyPalette(family,color));}
  assert.equal(validFamilyPalette('taoist_inner_alchemy','plum'),false);
  assert.equal(validFamilyPalette('__proto__','jade'),false);
  for(const key of Object.keys(livingPalettes)){const p=livingSpinePalette(key);assert.equal(p.cloth,livingPalettes[key].cloth);assert.ok(livingContrast(p.spineTone,p.text)>=4.6);}
});
test('Living B/D are deterministic, retain every art-zone pixel and have versioned renderer',async()=>{
  assert.notEqual(LIVING_RENDERER_VERSION,RENDERER_VERSION);
  const base=await makeMaster('#303E58');
  const patch=await sharp({create:{width:300,height:300,channels:3,background:'#D7AE8A'}}).png().toBuffer();
  const master=await sharp(base).composite([{input:patch,left:350,top:850}]).removeAlpha().png().toBuffer();
  for(const layout of ['B','D']) {
    const one=await renderCover(master,display,layout,'night_blue',LIVING_STYLE),two=await renderCover(master,display,layout,'night_blue',LIVING_STYLE);
    assert.deepEqual(one.composed,two.composed);
    for(const [image,w,h] of [[one.composed,1024,1536],[one.preview,640,960],[one.thumbnail,160,240]]){const m=await sharp(image).metadata();assert.equal(m.width,w);assert.equal(m.height,h);assert.equal(m.channels,3);}
    const before=await raw(master),after=await raw(one.composed);
    // Whole artwork area and outer border are unchanged (no generated or renderer frame).
    assert.deepEqual(after.subarray(660*1024*3,1350*1024*3),before.subarray(660*1024*3,1350*1024*3));
    for(let y=0;y<1536;y++){const off=y*1024*3;assert.deepEqual(after.subarray(off,off+90),before.subarray(off,off+90));}
    assert.notDeepEqual(after,before);
  }
});
test('all eight flat nominal palette targets render; difficult mixed title zone is rejected',async()=>{
  for(const [key,p] of Object.entries(livingPalettes)) {
    const master=await makeMaster(p.cloth);
    const out=await renderCover(master,display,'B',key,LIVING_STYLE);
    assert.equal((await sharp(out.composed).metadata()).channels,3);
    assert.deepEqual((await raw(out.composed)).subarray(700*1024*3,1350*1024*3),(await raw(master)).subarray(700*1024*3,1350*1024*3));
  }
  const base=await makeMaster('#FFFFFF');const half=await sharp({create:{width:512,height:1536,channels:3,background:'#000000'}}).png().toBuffer();const mixed=await sharp(base).composite([{input:half,left:0,top:0}]).removeAlpha().png().toBuffer();
  await assert.rejects(()=>renderCover(mixed,display,'B','jade',LIVING_STYLE),/kontraszt/);
  await assert.rejects(()=>renderCover(base,display,'B','__proto__',LIVING_STYLE),/palette/);
});
test('family contributes only to new style revision identity',()=>{
  const common={bookId:'árvíztűrő',artworkSha:'a'.repeat(64),coverInputSha:'b'.repeat(64),displaySha:'c'.repeat(64),layout:'B',palette:'night_blue',rendererVersion:'test'};
  const classic={...common,styleVersion:'shiori-cover-classic-v1'};
  assert.equal(revisionId(classic),revisionId({...classic,visualFamily:'taoist_inner_alchemy'}));
  const living={...common,styleVersion:LIVING_STYLE,visualFamily:'taoist_inner_alchemy'};
  assert.notEqual(revisionId(living),revisionId({...living,visualFamily:'chan_zen'}));
  assert.throws(()=>revisionId({...living,visualFamily:undefined}),/Unsupported/);
  assert.equal(sha256('shiori').length,64);
});

test('05E: unused title-zone highlights do not force correction, but a highlight under a glyph is rejected',async()=>{
  const width=1024,height=1536,base=await makeMaster('#303E58');
  const sample={title:'A hét taoista mester',author:null,translator:'Kiss Zoltán'};
  const plain=await renderCover(base,sample,'B','night_blue',LIVING_STYLE);
  const original=await raw(base), rendered=await raw(plain.composed);
  const glyphs=[];let unused=-1;
  for(let y=108;y<630;y++)for(let x=103;x<921;x++){
    const i=(y*width+x)*3;
    if(rendered[i]!==original[i]||rendered[i+1]!==original[i+1]||rendered[i+2]!==original[i+2])glyphs.push(i);
    else if(unused<0)unused=i;
  }
  assert.ok(glyphs.length>1000&&unused>=0);
  const encode=buf=>sharp(buf,{raw:{width,height,channels:3}}).png().toBuffer();
  const outside=Buffer.from(original);outside.fill(255,unused,unused+3);
  const out=await renderCover(await encode(outside),sample,'B','night_blue',LIVING_STYLE);
  const expected=Buffer.from(rendered);expected.fill(255,unused,unused+3);
  assert.deepEqual(await raw(out.composed),expected);
  const inside=Buffer.from(original);const i=glyphs[Math.floor(glyphs.length/2)];inside.fill(255,i,i+3);
  const insideMaster=await encode(inside);
  await assert.rejects(()=>renderCover(insideMaster,sample,'B','night_blue',LIVING_STYLE),/kontraszt/);
});

test('05E: textured jade accepts bounded correction with full-width smooth wash and preserves B/D art',async()=>{
  const width=1024,height=1536,source=Buffer.alloc(width*height*3);
  // Deterministic woven-like pattern.
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*3,variation=((x%5)+(y%3)-3)*3;
    source[i]=63+variation;source[i+1]=129+variation;source[i+2]=113+variation;
  }
  const master=await sharp(source,{raw:{width,height,channels:3}}).png().toBuffer();
  const sample={title:'A hét taoista mester',author:null,translator:'Kiss Zoltán'};
  for(const layout of ['B','D']){
    const out=await renderCover(master,sample,layout,'jade',LIVING_STYLE),after=await raw(out.composed);
    assert.deepEqual(out,await renderCover(master,sample,layout,'jade',LIVING_STYLE));
    const cutoff=layout==='B'?660:614;
    assert.deepEqual(after.subarray(cutoff*width*3,1350*width*3),source.subarray(cutoff*width*3,1350*width*3));
    // The correction does not stop at an arbitrary title-zone side edge.
    for(const y of [0,100,300]){
      const a=(y*width+0)*3,b=(y*width+100)*3;
      assert.deepEqual(after.subarray(a,a+3),after.subarray(b,b+3));
    }
    assert.notDeepEqual(after.subarray(0,3),source.subarray(0,3));
  }
});


test('06: Living Cloth Hanko equals official SVG in footer, and edition typography preserves artwork',async()=>{
 const master=await makeMaster('#303E58'),display={title:'A hét taoista mester',author:'Eva Wong',translator:'Kiss Zoltán'};
 const out=await renderCover(master,display,'B','night_blue',LIVING_STYLE);
 const source=await readFile(new URL('../../public/symbols/hanko-shiori.svg',import.meta.url),'utf8');
 const svg=source.slice(source.indexOf('<svg')).replace(/#ED3E1A/gi,'#B44232');
 const icon=await sharp(Buffer.from(svg)).resize(90,90).png().toBuffer();
 const top=Math.round(.90*1536)+Math.floor((Math.round(.065*1536)-90)/2);
 const expected=await sharp(master).composite([{input:icon,left:467,top}]).removeAlpha().raw().toBuffer();
 const rendered=await raw(out.composed),start=1360*1024*3;
 assert.deepEqual(rendered.subarray(start),expected.subarray(start));
 assert.deepEqual(rendered.subarray(660*1024*3,1350*1024*3),(await raw(master)).subarray(660*1024*3,1350*1024*3));
 assert.notDeepEqual(rendered.subarray(start),(await raw(master)).subarray(start));
});
