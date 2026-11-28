import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {durationCounts,filterPractices,visualVariant,durationMatches,orderPublicPractices} from '../src/features/yasuragi/lib/catalogue-ui.ts';

const source=(path)=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const practices=[
 {practiceId:'alpha',title:'Könnyű átmozgatás',durationSec:900},
 {practiceId:'beta',title:'Reggeli jóga',durationSec:901},
 {practiceId:'gamma',title:'Földön dolgozás',durationSec:1800},
 {practiceId:'delta',title:'Nyugodt este',durationSec:1801},
];

test('UI-02a: shortcut counts are exact, exclusive and source stays unchanged',()=>{
 const original=JSON.stringify(practices);
 assert.deepEqual(durationCounts(practices), {short:1,medium:2,long:1});
 assert.equal(JSON.stringify(practices),original);
 assert.equal(durationMatches(900,'short'),true);
 assert.equal(durationMatches(901,'medium'),true);
 assert.equal(durationMatches(1800,'medium'),true);
 assert.equal(durationMatches(1801,'long'),true);
});
test('UI-02a: stable art variant follows release ID, not sorted/filtered list position',()=>{
 const color=Object.fromEntries(practices.map(p=>[p.practiceId,visualVariant(p.practiceId)]));
 assert.ok(Object.values(color).every(v=>Number.isInteger(v)&&v>=0&&v<4));
 for (const item of orderPublicPractices(practices,'evening')) assert.equal(visualVariant(item.practiceId),color[item.practiceId]);
 for (const item of filterPractices(practices,'reggeli','all')) assert.equal(visualVariant(item.practiceId),color[item.practiceId]);
 assert.equal(visualVariant('alpha'),visualVariant('alpha'));
});
test('UI-02a: shortcut state and zero-result disabled behaviour visible, search is additive',()=>{
 const ui=source('src/features/yasuragi/components/YasuragiCatalogue.tsx');
 assert.match(ui,/aria-pressed=\{duration === "short"\}/);
 assert.match(ui,/disabled=\{counts\.short === 0\}/);
 assert.match(ui,/disabled=\{counts\.medium === 0\}/);
 assert.match(ui,/disabled=\{counts\.long === 0\}/);
 assert.match(ui,/setDuration\(\(previous\) => previous === next \? "all" : next\)/);
 assert.doesNotMatch(ui,/function selectDuration\([^)]*\)\s*\{\s*setQuery\(""\)/);
 assert.match(ui,/visualVariant\(practice\.practiceId\)/);
 assert.match(ui,/aria-live="polite"/);
});
test('UI-02a: day and night styling preserve contrast and do not load unapproved character',()=>{
 const ui=source('src/features/yasuragi/styles/YasuragiCatalogue.module.css');
 assert.match(ui,/\.heroScene \{[^}]*background-image: var\(--y-brand-image\)/);
 assert.match(ui,/\.primaryAction, \.cardLink \{[^}]*color: var\(--y-green\)/);
 assert.doesNotMatch(ui,/data-time-theme|data-yasuragi-preview-theme/);
 assert.match(ui,/\.quickCard:focus-visible/);
 assert.doesNotMatch(ui,/url\([^)]*(?:preview|mockup|screenshot)/i);
});
test('UI-02a: public catalogue still uses guarded release read, preview still admin-only',()=>{
 const publicRoute=source('src/app/yasuragi/page.tsx');
 const previewRoute=source('src/app/admin/yasuragi/ui-preview/page.tsx');
 assert.match(publicRoute,/listCurrentPublicPractices\(/);
 assert.match(previewRoute,/await isAdminRequest\(\)/);
 assert.match(previewRoute,/redirect\("\/login"\)/);
});
