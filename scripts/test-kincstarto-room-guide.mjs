import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { intersectGuideRect, placeGuidePanel } from '../src/components/guide/room-guide-layout.ts';
import { tamayuraGuideSteps } from '../src/features/meditations/lib/tamayura-guide-copy.ts';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const rect = (left, top, right, bottom) => ({left, top, right, bottom});
const bounds = rect(12, 12, 378, 832);
const panel = {width: 350, height: 240};

test('clip offscreen, partial and empty targets without fabricating a visible rectangle', () => {
  assert.deepEqual(intersectGuideRect(rect(-20, 50, 42, 140), bounds), rect(12, 50, 42, 140));
  assert.equal(intersectGuideRect(rect(400, 10, 450, 100), bounds), null);
  assert.equal(intersectGuideRect(rect(378, 10, 390, 100), bounds), null);
});
test('mobile: put the panel below a high target and above a low one', () => {
  const high = rect(80, 90, 310, 340), low = rect(40, 630, 350, 770);
  assert.deepEqual(placeGuidePanel(bounds, panel, [high]), {left:20,top:352,target:high});
  assert.deepEqual(placeGuidePanel(bounds, panel, [low]), {left:20,top:378,target:low});
});
test('desktop: place beside a large centered target when neither vertical direction fits', () => {
  const target = rect(450, 120, 950, 640);
  const result = placeGuidePanel(rect(12,12,1354,756), panel, [target]);
  assert.deepEqual(result, {left:962,top:260,target});
});
test('prefer whole element, then a smaller visible fallback, never cover the chosen spotlight', () => {
  const whole = rect(20,25,370,810), bead = rect(30,300,65,338);
  const result = placeGuidePanel(bounds,panel,[whole,bead]);
  assert.equal(result.target,bead);
  assert.ok(result.top >= bead.bottom + 12 || result.top + panel.height <= bead.top - 12);
  const fit = placeGuidePanel(bounds,panel,[bead,whole]);
  assert.equal(fit.target,bead);
});
test('no visible or fitting anchor: centered text-only mode; no misleading spotlight', () => {
  for (const targets of [[],[rect(12,12,378,832)]]) {
    assert.deepEqual(placeGuidePanel(bounds,panel,targets),{left:20,top:302,target:null});
  }
  assert.equal(placeGuidePanel(rect(12,12,200,150),panel,[]).target,null);
});
test('placement invariant for varied narrow, wide and short screens', () => {
  for (const [w,h] of [[320,568],[360,640],[390,844],[420,720],[844,390],[640,360],[1366,768],[160,180]]) {
    const b=rect(12,12,w-12,h-12);
    for (const ph of [100,220,Math.max(1,h-24)]) {
      const p={width:Math.min(360,w-24),height:Math.min(ph,h-24)};
      for (const t of [rect(0,0,44,44),rect(w/4,h/4,w*.75,h*.75),rect(w-50,h-50,w,h)]) {
        const r=placeGuidePanel(b,p,[t]);
        assert.ok(r.left>=b.left && r.top>=b.top && r.left+p.width<=b.right+1e-8 && r.top+p.height<=b.bottom+1e-8);
        if(r.target) assert.equal(intersectGuideRect(rect(r.left,r.top,r.left+p.width,r.top+p.height),r.target),null);
      }
    }
  }
});
test('Tamayura steps are unique, separate from HOME-01, mobile filter is explicitly scoped', () => {
  assert.deepEqual(tamayuraGuideSteps.map(s=>s.id),['beads','filters','preview','custom']);
  assert.equal(tamayuraGuideSteps.filter(s=>!('media' in s)).length,3);
  assert.equal(tamayuraGuideSteps[1].media,'(max-width: 600px)');
  for(const s of tamayuraGuideSteps) assert.ok(s.title.trim()&&s.text.trim()&&s.anchors.length);
});
test('public-only route flag, no guide during either player or custom editor, preserve preview on Escape', () => {
  const pub=read('src/app/tamayura/page.tsx'),admin=read('src/app/admin/tamayura/page.tsx'),space=read('src/features/meditations/components/MeditationSpace.tsx');
  assert.match(pub,/isAdmin=\{false\} showGuide/);
  assert.doesNotMatch(admin,/showGuide/);
  assert.match(space,/showGuide = false/);
  assert.match(space,/showGuide && !isAdmin && !readerOpen && !customDialog && !customPlayback/);
  assert.match(space,/if \(!selected \|\| readerOpen \|\| guideOpen\) return/);
  assert.match(space,/onOpenChange=\{setGuideOpen\}/);
});
test('every configured anchor exists; guide engine owns no meditation or storage commands', () => {
  const content=['MeditationSpace','MeditationRing','MeditationPreviewPanel'].map(n=>read(`src/features/meditations/components/${n}.tsx`)).join('\n');
  for(const step of tamayuraGuideSteps) for(const anchor of step.anchors) assert.ok(content.includes(`data-guide-anchor="${anchor}"`),anchor);
  const engine=read('src/components/guide/RoomCompass.tsx');
  assert.match(engine,/dialog\.showModal\(\)/);
  assert.match(engine,/event\.stopPropagation\(\)/);
  assert.match(engine,/observer\.disconnect\(\)/);
  assert.match(engine,/mutations\.disconnect\(\)/);
  assert.doesNotMatch(engine,/localStorage|sessionStorage|fetch\(|startCustomMeditation|setSelectedId|setActiveCategory|\.click\(\)/);
});
