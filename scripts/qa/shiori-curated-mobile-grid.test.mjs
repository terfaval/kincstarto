import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const shelf = read('src/components/spirit/ShioriShelf.tsx');
const css = read('src/components/spirit/ShioriShelf.module.css');
const workflow = read('src/features/shiori/covers/workflow.ts');
const guide = read('src/components/guide/g04-guide-copy.ts');
const app = read('src/components/spirit/SpiritLibraryApp.tsx');

test('CL03B: two-column cover shelf is mobile default; optional spine mode remains', () => {
  assert.match(shelf, /const \[mobileCoverGrid, setMobileCoverGrid\] = useState\(true\)/);
  assert.match(shelf, /const showMobileGrid = mobile && mobileCoverGrid/);
  assert.match(shelf, /if \(!mobile \|\| showMobileGrid \|\| !viewport\) return/);
  assert.match(shelf, /\{showMobileGrid \? <button[\s\S]*?<MobileCoverFace[\s\S]*?<\/button> : <button[\s\S]*?styles\.mobileSpine/);
  assert.match(shelf, /onClick=\{toggleMobileView\}/);
  assert.match(css, /\.mobileList\[data-cover-grid="true"\] \{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)[^}]*scroll-snap-type:none/);
  assert.match(css, /\.mobileBookItem::after \{[^}]*shelf-wood\.svg/);
});
test('CL03B: real front uses lazy thumbnail, contains aspect ratio and independent failure fallback', () => {
  assert.match(workflow, /if \(revision\) byId\[book\.id\] = \{[^\n]*thumbnailUrl:[^\n]*&size=thumbnail/);
  assert.match(shelf, /const src = cover\?\.thumbnailUrl \?\? cover\?\.url/);
  assert.match(shelf, /\(!loaded \|\| failed \|\| !src\) && <span/);
  assert.match(shelf, /loading="lazy" decoding="async" onLoad=\{\(\) => setLoaded\(true\)\} onError=\{\(\) => setFailed\(true\)\}/);
  assert.match(shelf, /<MobileCoverFace key=\{`\$\{book\.id\}:\$\{cover\?\.revisionId/);
  assert.match(css, /\.gridFront \{[^}]*object-fit:contain; object-position:center bottom/);
});
test('CL03B: existing catalog navigation, private status and room preview are retained', () => {
  assert.match(shelf, /shownBooks\.map\(\(book\) =>/);
  assert.match(shelf, /const status = coverStatusForBook\(book, canManagePrivate, localStatusPreview\)/);
  assert.match(shelf, /inert=\{!!previewBookId\}/);
  assert.match(shelf, /data-cover-preview=\{previewBookId===book\.id\?"true":undefined\}/);
  assert.match(shelf, /setDetailStack\(\[book\.id\]\)/);
  assert.match(shelf, /mobileSelectedRowRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(shelf, /target\.scrollIntoView\(\{ block: "start", inline: "nearest" \}\)/);
  assert.match(app, /const preview=admin\?roomPreview:null/);
  assert.match(guide, /mobilon szemből látható borítók/);
});
