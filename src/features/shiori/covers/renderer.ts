import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import sharp from "sharp";
import { LIVING_STYLE, livingPalettes, defaultLivingTypography, validLivingTypography, type LivingTypography, type LivingContrastReport } from "./styles.ts";
import { sha256, type CoverDisplay } from "./core.ts";

const fontkit = createRequire(import.meta.url)("fontkit") as { create(bytes: Buffer): Font };
type Font = { unitsPerEm: number; hasGlyphForCodePoint(code: number): boolean; layout(text: string): { glyphs: { path: { toSVG(): string } }[]; positions: { xAdvance: number; xOffset: number; yOffset: number }[] } };
const root = join(process.cwd(), "src/features/shiori/covers/resources");
const latinBytes = readFileSync(join(root, "noto-serif-latin-400.woff"));
const extBytes = readFileSync(join(root, "noto-serif-latin-ext-400.woff"));
const fonts = [fontkit.create(latinBytes), fontkit.create(extBytes)];
// The repository SVG contains additional paths outside its 0–500 viewBox.
// The first path is the complete visible Shiori book/leaf mon; isolate it so
// no clipped, unrelated path can enter the final renderer.
const markSource = readFileSync(join(process.cwd(), "public/symbols/mon-shiori-ink.svg"), "utf8");
const firstMarkPath = markSource.match(/<path\b[^>]*\/>/)?.[0];
if (!firstMarkPath) throw new Error("Official Shiori mark is unavailable");
const mark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">${firstMarkPath}</svg>`;
const style = JSON.parse(readFileSync(join(root, "style-spec.json"), "utf8")) as {
  layouts: Record<"B" | "D", { titleZone: number[]; artZone: number[]; footerZone: number[] }>;
  palettes: Record<string, { cloth: string; text: string; ornament: string }>;
};
export const RENDERER_VERSION = `shiori-render-v1-${sha256(latinBytes).slice(0, 12)}-${sha256(extBytes).slice(0, 12)}-${sha256(mark).slice(0, 12)}`;

// Use the official Hanko artwork, clipped by its own viewBox, not a generated glyph.
const hankoSource = readFileSync(join(process.cwd(), "public/symbols/hanko-shiori.svg"), "utf8");
export const hanko = hankoSource.slice(hankoSource.indexOf("<svg")).replace(/#ED3E1A/gi, "#B44232");
export const LIVING_RENDERER_VERSION = RENDERER_VERSION.replace("shiori-render-v1", "shiori-render-living-v2-4") + "-" + sha256(hanko).slice(0,12);

function glyphFont(char: string) {
  const code = char.codePointAt(0)!;
  const font = fonts.find(f => f.hasGlyphForCodePoint(code));
  if (!font) throw new Error(`Missing cover font glyph: U+${code.toString(16).toUpperCase()}`);
  return font;
}
const advanceCache = new Map<string, number>();
function advance(char: string) {
  const cached = advanceCache.get(char); if (cached !== undefined) return cached;
  const font = glyphFont(char), width = font.layout(char).positions[0].xAdvance / font.unitsPerEm;
  advanceCache.set(char, width); return width;
}
function measure(text: string, size: number) { let width = 0; for (const char of text) width += advance(char) * size; return width; }
function glyphs(text: string, size: number) {
  const chars = Array.from(text); let width = 0; const paths: string[] = [];
  for (const char of chars) {
    const font = glyphFont(char);
    const shape = font.layout(char), glyph = shape.glyphs[0], position = shape.positions[0];
    const scale = size / font.unitsPerEm;
    if (glyph?.path && char !== " ") paths.push(`<path transform="translate(${(width + position.xOffset * scale).toFixed(3)},${(-position.yOffset * scale).toFixed(3)}) scale(${scale.toFixed(5)},${(-scale).toFixed(5)})" d="${glyph.path.toSVG()}"/>`);
    width += position.xAdvance * scale;
  }
  return { width, paths: paths.join("") };
}
function wrap(text: string, size: number, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/u); const lines: string[] = []; let line = "", lineWidth = 0;
  const pushWord = (word: string) => {
    const wordWidth = measure(word, size), candidateWidth = line ? lineWidth + measure(" ", size) + wordWidth : wordWidth;
    if (candidateWidth <= maxWidth) { line = line ? `${line} ${word}` : word; lineWidth = candidateWidth; return; }
    if (line) { lines.push(line); line = ""; lineWidth = 0; }
    if (wordWidth <= maxWidth) { line = word; lineWidth = wordWidth; return; }
    for (const char of Array.from(word)) {
      const width = advance(char) * size;
      if (line && lineWidth + width > maxWidth) { lines.push(line); line = ""; lineWidth = 0; }
      if (width > maxWidth) throw new Error("Cover title glyph exceeds zone");
      line += char; lineWidth += width;
    }
  };
  for (const word of words) pushWord(word);
  if (line) lines.push(line);
  return lines;
}
function textPaths(text: string, size: number, centerX: number, baseline: number, width: number, lineHeight: number, maxLines: number) {
  const lines = wrap(text, size, width);
  if (lines.length > maxLines) throw new Error("Cover title overflows");
  return { height: lines.length * lineHeight, svg: lines.map((line, i) => {
    const shape = glyphs(line, size);
    return `<g transform="translate(${(centerX - shape.width / 2).toFixed(3)},${(baseline + i * lineHeight).toFixed(3)})">${shape.paths}</g>`;
  }).join("") };
}
const px = (value: number, dimension: number) => Math.round(value * dimension);
function zone(values: number[]) { return { left: px(values[0], 1024), top: px(values[1], 1536), width: px(values[2], 1024), height: px(values[3], 1536) }; }
function luminance(hex: string) { const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722; }
function contrast(a: string, b: string) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }

export async function inspectMaster(bytes: Uint8Array) {
  if (bytes.length > 20_000_000) throw new Error("Master exceeds 20 MB");
  const image = sharp(bytes, { failOn: "error", limitInputPixels: 1024 * 1536 });
  const meta = await image.metadata();
  if (meta.format !== "png" || meta.width !== 1024 || meta.height !== 1536 || meta.channels !== 3 || (meta.pages ?? 1) !== 1 || meta.hasAlpha || meta.depth !== "uchar") throw new Error("Master must be 1024×1536 single-frame RGB PNG");
  await image.raw().toBuffer();
  return meta;
}
export async function inspectImportedPreview(bytes: Uint8Array) {
  if (bytes.length > 20_000_000) throw new Error("Preview exceeds 20 MB");
  const image = sharp(bytes, { failOn: "error", limitInputPixels: 640 * 960 }); const meta = await image.metadata();
  if (meta.format !== "webp" || meta.width !== 640 || meta.height !== 960 || meta.channels !== 3 || (meta.pages ?? 1) !== 1 || meta.hasAlpha) throw new Error("Preview must be 640×960 single-frame RGB WebP");
  await image.raw().toBuffer(); return meta;
}
// Living Cloth uses a title-led hierarchy with independently wrapped secondary lines.
export function livingText(display: CoverDisplay, z:ReturnType<typeof zone>) {
  const title=display.title?.trim(); if(!title) throw new Error("Missing cover title");
  const translator = display.translator ? `Fordította: ${display.translator}` : null;
  // Author/edition credit above the title, explicit translation credit below.
  // Fit every line before contrast sampling; title remains the largest element.
  for(let size=108;size>=44;size-=2) for(const secondary of [42,38,34,30,26]) {
    try {
      let titleSvg="", secondarySvg="", cursor=z.top+8;
      function line(text:string, fontSize:number, maxLines:number, isTitle=false) {
        const baseline=cursor+fontSize;
        const fitted=textPaths(text,fontSize,512,baseline,z.width-16,fontSize*1.17,maxLines);
        if(isTitle) titleSvg+=fitted.svg; else secondarySvg+=fitted.svg; cursor=baseline+fitted.height-fontSize*1.17+fontSize*.36;
      }
      if(display.author) { line(display.author,secondary,3); cursor+=14; }
      line(title,size,8,true);
      if(translator) { cursor+=16; line(translator,secondary,3); }
      if(cursor<=z.top+z.height-8) return {title:titleSvg,secondary:secondarySvg};
    } catch(error) {if(String(error).includes("Missing cover font glyph")) throw error;}
  }
  throw new Error("Living Cloth: a cím és a szerzői adatok nem férnek el a szövegzónában.");
}
// Use the very same fitted glyph paths for contrast measurement and composition.
// Compare the nominal ink colour with the background under every nonzero-alpha
// glyph pixel (including antialiased edges); not the blended edge colour itself.
function livingTextOverlay(paths: string, text: string) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536" viewBox="0 0 1024 1536"><g fill="${text}">${paths}</g></svg>`);
}
async function livingTitleBackground(master: Uint8Array, titleZone: ReturnType<typeof zone>, preferred: string, paths: {title:string;secondary:string}, typography: LivingTypography) {
  const raw = await sharp(master).toColourspace("srgb").removeAlpha().raw().toBuffer();
  const {left, top, width, height} = titleZone;
  let lastGlyphY=top;
  async function occupied(paths:string) {
    const result:number[]=[];
    if(!paths) return result;
    const mask=await sharp(livingTextOverlay(paths,"#FFFFFF")).ensureAlpha().raw().toBuffer();
    for(let pixel=0;pixel<1024*1536;pixel++) {
      if(mask[pixel*4+3]===0) continue;
      const x=pixel%1024,y=Math.floor(pixel/1024);
      if(y<top || y>=top+height || x<left || x>=left+width) throw new Error("Living Cloth: a felirat kilép a szövegzónából.");
      result.push(pixel*3); lastGlyphY=Math.max(lastGlyphY,y);
    }
    return result;
  }
  const title=await occupied(paths.title),secondary=await occupied(paths.secondary);
  if(!title.length) throw new Error("Living Cloth: üres címmaszk.");
  const colors = typography.ink==="auto" ? [preferred,...["#F4EFE4","#FFF9ED","#293330"].filter(x=>x!==preferred)] : [typography.ink];
  const linear = Array.from({length:256}, (_,i) => {const v=i/255; return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
  const mix=(v:number,target:number,amount:number)=>Math.round(v*(1-amount)+target*amount);
  function measure(indices:number[], ink:string, amount:number, target:number) {
    const l=luminance(ink); let min=21;
    for(const i of indices) {
      const b=.2126*linear[mix(raw[i],target,amount)]+.7152*linear[mix(raw[i+1],target,amount)]+.0722*linear[mix(raw[i+2],target,amount)];
      min=Math.min(min,(Math.max(l,b)+.05)/(Math.min(l,b)+.05));
    }
    return min;
  }
  // Artwork guidance, not a WCAG certification: large title and smaller credits
  // have different targets. Measure the actual glyph background, not the whole zone.
  type Candidate={report:LivingContrastReport;score:number;target:number};
  let best:Candidate|undefined;
  for(const amount of typography.toneCorrection?[0,.025,.05,.075,.10,.125,.15,.175,.20,.225,.25]:[0]) {
    let atAmount:Candidate|undefined;
    for(const ink of colors) {
      const target=ink==="#293330"?255:0;
      const t=measure(title,ink,amount,target), c=secondary.length?measure(secondary,ink,amount,target):null;
      const score=Math.min(t/3,c===null?Infinity:c/4.5);
      const candidate={report:{ink,title:t,secondary:c,correction:amount,warning:t<3||(c!==null&&c<4.5)},score,target};
      if(!atAmount || score>atAmount.score) atAmount=candidate;
    }
    if(!atAmount) throw new Error("Living Cloth: nincs betűszín.");
    if(!best || atAmount.score>best.score) best=atAmount;
    if(!atAmount.report.warning) {best=atAmount;break;}
  }
  if(!best) throw new Error("Living Cloth: nincs kontraszteredmény.");
  if(best.report.correction===0) return {base:master,report:best.report};
  // Explicit opt-in only. Preserve the artwork and fade out before its zone.
  const fadeStart=lastGlyphY,fadeEnd=Math.max(top+height,fadeStart+28);
  for(let y=0;y<fadeEnd;y++) {
    const t=Math.max(0,Math.min(1,(fadeEnd-y)/(fadeEnd-fadeStart))),a=best.report.correction*t*t*(3-2*t);
    for(let x=0;x<1024;x++) {const i=(y*1024+x)*3;for(let k=0;k<3;k++)raw[i+k]=mix(raw[i+k],best.target,a);}
  }
  return {base:await sharp(raw,{raw:{width:1024,height:1536,channels:3}}).png().toBuffer(),report:best.report};
}
export async function renderCover(master: Uint8Array, display: CoverDisplay, layout: "B" | "D", paletteName: string, styleVersion = "shiori-cover-classic-v1", typography:LivingTypography=defaultLivingTypography) {
  await inspectMaster(master);
  const living = styleVersion === LIVING_STYLE;
  if (!living && styleVersion !== "shiori-cover-classic-v1") throw new Error("Unknown cover style");
  const palette = style.palettes[paletteName], livingPalette = livingPalettes[paletteName], spec = style.layouts[layout];
  if (!(living ? Object.hasOwn(livingPalettes,paletteName) : Object.hasOwn(style.palettes,paletteName)) || !spec) throw new Error("Invalid cover layout or palette");
  if (!living && contrast(palette.cloth, palette.text) < 4.5) throw new Error("Cover palette lacks text contrast");
  const titleZone = zone(spec.titleZone), artZone = zone(spec.artZone), footerZone = zone(spec.footerZone);
  if(living) {
    if(!validLivingTypography(typography)) throw new Error("Invalid Living Cloth typography");
    const paths = livingText(display,titleZone);
    const background = await livingTitleBackground(master,titleZone,livingPalette.text,paths,typography);
    const overlay = livingTextOverlay(paths.title+paths.secondary,background.report.ink);
    const icon = await sharp(Buffer.from(hanko)).resize(90,90).png().toBuffer();
    const composed=await sharp(background.base).composite([{input:overlay,left:0,top:0},{input:icon,left:467,top:footerZone.top+Math.floor((footerZone.height-90)/2)}]).removeAlpha().png({compressionLevel:9,adaptiveFiltering:false}).toBuffer();
    const preview=await sharp(composed).resize(640,960).webp({quality:90}).toBuffer();
    const thumbnail=await sharp(composed).resize(160,240).webp({quality:84}).toBuffer();
    return {composed,preview,thumbnail,contrastReport:background.report};
  }
  const title = display.title?.trim(); if (!title) throw new Error("Missing cover title");
  const extra = [display.author, display.translator].filter((x): x is string => !!x);
  let titleSvg = "", titleHeight = 0, titleSize = 0;
  for (let size = 94; size >= 43; size -= 2) {
    try {
      const fitted = textPaths(title, size, 512, titleZone.top + size, titleZone.width, size * 1.2, 8);
      if (fitted.height + extra.length * 52 + 24 <= titleZone.height) { titleSvg = fitted.svg; titleHeight = fitted.height; titleSize = size; break; }
    } catch (error) { if (String(error).includes("Missing cover font glyph")) throw error; }
  }
  if (!titleSvg) throw new Error("Cover title cannot fit at the minimum font size");
  const extraSvg = extra.map((line, index) => {
    const fitted = textPaths(line, 34, 512, titleZone.top + titleSize + titleHeight + 20 + index * 52, titleZone.width, 40, 1);
    return fitted.svg;
  }).join("");
  let art = await sharp(master).extract(artZone).png().toBuffer();
  if (layout === "B") {
    const fade = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${artZone.width}" height="${artZone.height}"><defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="white" stop-opacity="0"/><stop offset=".18" stop-color="white" stop-opacity="1"/><stop offset=".84" stop-color="white" stop-opacity="1"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#fade)"/></svg>`);
    art = await sharp(art).ensureAlpha().composite([{ input: fade, blend: "dest-in" }]).png().toBuffer();
  }
  const markBytes = Buffer.from(mark.replace(/fill="#FFFFFF"/g, `fill="${palette.ornament}"`));
  const icon = await sharp(markBytes).resize(72, 72).png().toBuffer();
  const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536" viewBox="0 0 1024 1536"><rect x="34" y="34" width="956" height="1468" fill="none" stroke="${palette.ornament}" stroke-width="3"/><rect x="45" y="45" width="934" height="1446" fill="none" stroke="${palette.ornament}" stroke-opacity=".42" stroke-width="1"/>${layout === "D" ? `<rect x="${artZone.left-8}" y="${artZone.top-8}" width="${artZone.width+16}" height="${artZone.height+16}" fill="none" stroke="${palette.ornament}" stroke-width="5"/>` : ""}<g fill="${palette.text}">${titleSvg}${extraSvg}</g><line x1="150" x2="874" y1="${footerZone.top}" y2="${footerZone.top}" stroke="${palette.ornament}" stroke-width="2"/><g fill="${palette.text}">${textPaths("SHIORI", 36, 512, footerZone.top + 61, 700, 42, 1).svg}</g></svg>`);
  const composed = await sharp({ create: { width: 1024, height: 1536, channels: 3, background: palette.cloth } })
    .composite([{ input: art, left: artZone.left, top: artZone.top }, { input: overlay, left: 0, top: 0 }, { input: icon, left: 476, top: footerZone.top - 95 }])
    .png({ compressionLevel: 9, adaptiveFiltering: false }).toBuffer();
  const preview = await sharp(composed).resize(640, 960).webp({ quality: 90 }).toBuffer();
  const thumbnail = await sharp(composed).resize(160, 240).webp({ quality: 84 }).toBuffer();
  return { composed, preview, thumbnail };
}

// COVER-09: editorial type, using the same bundled Hungarian-safe glyphs.
// This helper is independent of the legacy centered renderers.
export function editorialText(display: CoverDisplay, emphasisWord?: number) {
  const words=display.title.trim().split(/\s+/u);
  if(!display.title.trim()) throw new Error("Missing cover title");
  if(emphasisWord!==undefined && (!Number.isSafeInteger(emphasisWord)||emphasisWord<0||emphasisWord>=words.length)) throw new Error("A kiemelt címszó nem található a címben.");
  const focus=emphasisWord??words.reduce((best,w,i)=>Array.from(w).length>Array.from(words[best]).length?i:best,0);
  const author=display.author && !/^(ismeretlen|unknown)( szerző| author)?$/iu.test(display.author.trim())?display.author:null;
  const translator=display.translator?`Fordította: ${display.translator}`:null;
  // Fit to a bounded upper region; even long titles retain a separate art region.
  for(let pct=100;pct>=35;pct-=5) {
    const factor=pct/100;
    let cursor=46,title="",secondary="",ribbon="",dash="";
    function block(text:string,size:number,align:"left"|"right",kind:"title"|"secondary",width=864) {
      if(!text)return;
      const lines=wrap(text,size,width);
      for(const line of lines){const shape=glyphs(line,size),x=align==="left"?78:946-shape.width;cursor+=size;
        const svg=`<g transform="translate(${x.toFixed(3)},${cursor.toFixed(3)})">${shape.paths}</g>`;
        if(kind==="title")title+=svg;else secondary+=svg;
        cursor+=size*.23;
      }
    }
    if(author){block(author,Math.max(24,36*factor),"left","secondary",720);dash=`<path d="M78 ${cursor+4}h76v7h-76Z"/>`;cursor+=25;}
    block(words.slice(0,focus).join(" "),74*factor,"left","title");
    // The feature word is intentionally oblique and stepped relative to the other lines.
    // Use existing font outlines (no platform font lookup or new dependency).
    const nominal=205*factor;
    const size=Math.min(nominal,790/Math.max(1,measure(words[focus],1)));
    if(size<22)continue;
    const shape=glyphs(words[focus],size),x=100;
    const rise=Math.min(24,shape.width*.025);
    cursor+=size+rise;
    const baseline=cursor;
    const angle=-Math.atan2(rise,Math.max(1,shape.width))*180/Math.PI;
    title+=`<g transform="translate(${x},${baseline.toFixed(3)}) rotate(${angle.toFixed(3)}) skewX(-11)">${shape.paths}</g>`;
    // Cut paper is a separate, colour-adaptive graphic accent, not part of the PNG master.
    const right=Math.min(970,x+shape.width+68),top=baseline-size*.92-rise,bottom=baseline+size*.23;
    ribbon=`<path d="M42 ${bottom+13} L65 ${top+size*.35} Q${right*.43} ${top-8} ${right} ${top-2} L${right-35} ${top+size*.72} Q${right*.5} ${bottom+16} 42 ${bottom+13}Z"/>`;
    cursor+=size*.14+4;
    block(words.slice(focus+1).join(" "),88*factor,"right","title");
    if(translator){cursor+=7;block(translator,Math.max(24,32*factor),"left","secondary");}
    if(cursor<=528)return {title,secondary,ribbon,dash,artTop:Math.max(410,Math.ceil(cursor+24))};
  }
  // Very long or unusually segmented titles use the established fitting rule;
  // never drop words or silently invent abbreviations.
  const fitted=livingText({...display,author},{left:78,top:36,width:868,height:492});
  return {...fitted,ribbon:"",dash:"",artTop:552};
}
