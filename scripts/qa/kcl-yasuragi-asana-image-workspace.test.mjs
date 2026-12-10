import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { readKclReviewImage, assertKclReviewScaleOnly } from '../../src/lib/kclAsanaReviewImages.ts';
import { saveKclPoseImageAsset } from '../../src/lib/kclYasuragiImages.ts';
import { renderApplyImage } from '../../src/features/yasuragi/lib/asana-review-apply-images.ts';

test('local review correction reads actual workspace master, saves corrected bytes outside repo and blocks legacy publication',async()=>{
  const root=await mkdtemp(join(tmpdir(),'kcl-review-local-'));
  const old={mode:process.env.KCL_LOCAL_MODE,root:process.env.KCL_WORKSPACE_DIR};
  try{
    process.env.KCL_LOCAL_MODE='1';process.env.KCL_WORKSPACE_DIR=root;
    const pixels=Buffer.alloc(400*400*4);
    for(let y=100;y<300;y++)for(let x=100;x<300;x++){const i=(y*400+x)*4;pixels[i]=190;pixels[i+3]=255;}
    const original=await sharp(pixels,{raw:{width:400,height:400,channels:4}}).png().toBuffer();
    const saved=await saveKclPoseImageAsset(original,'png');
    assert.deepEqual(await readKclReviewImage(saved.url),original);
    const rendered=await renderApplyImage(original,{scalePercent:85,offsetX:0,offsetY:0});
    const correction=await saveKclPoseImageAsset(rendered.bytes,'png');
    assert.notEqual(correction.url,saved.url);
    assert.deepEqual(await readKclReviewImage(correction.url),rendered.bytes);
    assert.deepEqual(await readFile(join(root,'yasuragi/images',saved.url.split('/').at(-1))),original);
    assert.doesNotThrow(()=>assertKclReviewScaleOnly({operations:[{kind:'scale'}]}));
    for(const bad of [null,{operations:[]},{operations:[{kind:'publish'}]},{operations:[{kind:'scale'},{kind:'publish'}]}])assert.throws(()=>assertKclReviewScaleOnly(bad));
    await assert.rejects(readKclReviewImage('https://x.public.blob.vercel-storage.com/yogi/images/a.png'),/távoli/);
    await assert.rejects(readKclReviewImage('/api/admin/kcl/yasuragi/image/'+'0'.repeat(64)+'.png'));
    const route=await readFile(new URL('../../src/app/api/admin/yasuragi/asanas/review-apply/route.ts',import.meta.url),'utf8');
    assert.match(route,/if \(local\) \{\s*assertKclReviewScaleOnly\(body.result\);\s*await verifyKclAsanaImageResult/);
    assert.match(route,/local \? readKclReviewImage : readApplyImage/);
    assert.match(route,/local\?await saveKclPoseImageAsset\(bytes,"png"\):await saveYogiImageAsset/);
  }finally{
    if(old.mode===undefined)delete process.env.KCL_LOCAL_MODE;else process.env.KCL_LOCAL_MODE=old.mode;
    if(old.root===undefined)delete process.env.KCL_WORKSPACE_DIR;else process.env.KCL_WORKSPACE_DIR=old.root;
    await rm(root,{recursive:true,force:true});
  }
});
