import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
const studio=read('src/components/spirit/ShioriCoverStudio.tsx'), app=read('src/components/spirit/SpiritLibraryApp.tsx'), shelf=read('src/components/spirit/ShioriShelf.tsx'), transfer=read('src/components/spirit/SpiritJsonTransfer.tsx'), css=read('src/components/spirit/ShioriShelf.module.css'), route=read('src/app/api/admin/spirit/covers/route.ts');
test('06: one book is default, PNG-only UI derives manifest from exact server export bytes',()=>{
 assert.match(studio,/useState<"single" \| "export" \| "proposals" \| "active">\("single"\)/);
 assert.match(studio,/body:JSON\.stringify\(\{action:"export",styleVersion:singleStyle,transport:"json",selection:\[single\]\}\)/);
 assert.match(studio,/digest!==response\.headers\.get\("X-Shiori-Startup-Sha"\)/);
 assert.match(studio,/singleCoverManifest\(startup,digest,single,typography\)/);
 assert.match(studio,/new File\(\[image\],"s001.png"/);
 assert.match(studio,/draft\.key!==key/);
 assert.match(studio,/remembered\.sha === zipSha/);
 assert.match(studio,/exportStartup\("zip"\)/);
 assert.match(route,/const denied = await requireAdmin\(request\)/);
});
test('06: real room preview is admin-local, inert and returns to the mounted workshop',()=>{
 assert.match(app,/const preview=admin\?roomPreview:null/);
 assert.match(app,/onEditCover=\{admin \? editCover : undefined\}/);
 assert.match(app,/activeCovers=\{preview\?\{\.\.\.activeCovers,\[preview\.bookId\]:preview\.cover\}:activeCovers\}/);
 assert.match(shelf,/inert=\{!!previewBookId\}/);
 assert.match(shelf,/if\(previewGroup\) return previewGroup\.books/);
 assert.match(transfer,/style=\{roomPreviewActive\?\{display:"none"\}:undefined\}/);
 assert.match(app,/Vissza a Borítóműhelybe/);
 assert.match(studio,/url:p\.previewUrl/);
 assert.match(studio,/setPending\(\{ action: "import" \}\)/);
 assert.match(studio,/action: "approve"/);
 assert.match(studio,/action: "activate"/);
});
test('06: Living Cloth front keeps a 2:3 canvas and no legacy faux binding; Hanko mask on spines',()=>{
 assert.match(css,/\.bookCover\.bookCoverActive\.livingCover \{[^}]*aspect-ratio:2\/3[^}]*border:0/);
 assert.match(css,/\.bookCover\.livingCover::before,\.bookCover\.livingCover::after \{ display:none/);
 assert.match(css,/\.livingSpineMark \{[^}]*mask:url\('\/symbols\/hanko-shiori\.svg'\)/);
 assert.match(css,/\.spine\.livingSpine::before,\.spine\.livingSpine::after \{ display:none/);
});

test('07: preview-first UI retains explicit gates and offers opt-in typography',()=>{
 assert.match(studio,/useState<LivingTypography>\(defaultLivingTypography\)/);
 assert.match(studio,/checked=\{typography\.toneCorrection\}/);
 assert.match(studio,/p\.contrastReport\.warning/);
 assert.match(studio,/revisePreview\(p\)/);
 assert.match(studio,/className=\{styles\.heroPreview\}/);
 assert.match(studio,/className=\{styles\.colorTile\}/);
 assert.match(studio,/aria-pressed=\{single\.preferredLayout===layout\}/);
 assert.match(route,/contrastReport:p\.contrastReport/);
});

 test('08: illustration-only mode, bounded controls, source reuse and mobile front',()=>{
  assert.match(studio,/useState<string>\(FINISHED_STYLE\)/);
  assert.match(studio,/singleIllustrationManifest\(startup,digest,single,design\)/);
  assert.match(studio,/min=\{45\} max=\{85\}/);
  assert.match(studio,/fetch\(p\.masterUrl/);
  assert.match(studio,/Aktív illusztráció újrahasználata/);
  assert.match(css,/\.bookCover\.bookCoverActive\.livingCover\.illustrationCover \{[^}]*aspect-ratio:4\/5/);
  assert.match(css,/\.spine\.mobileSpine\.livingSpine::after \{display:block/);
  assert.match(app,/showPreviewFront/);
  assert.match(shelf,/activeCovers=\{activeCovers\}/);
 });

test('CL02: finished front is first-class but original compositor and gates remain',()=>{
 assert.match(studio,/\[FINISHED_STYLE,"Kész borító"\],\[ILLUSTRATION_STYLE,"Borító összeállítása"\]/);
 assert.match(studio,/singleFinishedManifest\(startup,digest,single,\{hanko:hankoMode,reviewed:true\}\)/);
 assert.match(studio,/expected\.title!==actual\.title\|\|expected\.author!==actual\.author\|\|expected\.translator!==actual\.translator/);
 assert.match(studio,/finished&&!frontReviewed/);assert.match(studio,/Gerincszín \(a front változatlan\)/);
 assert.match(studio,/Aktív kész borító újrahasználata/);assert.match(studio,/thumbnailUrl:p\.thumbnailUrl/);
 assert.match(route,/styleVersion!==FINISHED_STYLE/);assert.match(route,/requireAdmin\(request\)/);
 assert.match(css,/\.bookCover\.finishedCover \.activeCoverImage \{object-fit:contain;object-position:center bottom/);
});
