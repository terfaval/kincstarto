export const LIVING_STYLE = "shiori-cover-living-v2";
export const CLASSIC_STYLE = "shiori-cover-classic-v1";
export const livingPalettes: Record<string, {cloth: string; text: string}> = {
  "jade": {
    "cloth": "#3F8171",
    "text": "#FFF9ED"
  },
  "indigo": {
    "cloth": "#465B83",
    "text": "#F4EFE4"
  },
  "night_blue": {
    "cloth": "#303E58",
    "text": "#F4EFE4"
  },
  "sage": {
    "cloth": "#8C9E88",
    "text": "#293330"
  },
  "terracotta": {
    "cloth": "#B87659",
    "text": "#293330"
  },
  "cinnabar": {
    "cloth": "#AD5244",
    "text": "#FFF9ED"
  },
  "plum": {
    "cloth": "#79617D",
    "text": "#F4EFE4"
  },
  "natural_linen": {
    "cloth": "#E4DBCA",
    "text": "#293330"
  }
};
export const livingFamilies: Record<string, string[]> = {
  "taoist_classics": [
    "jade",
    "sage",
    "natural_linen"
  ],
  "taoist_inner_alchemy": [
    "night_blue",
    "jade",
    "cinnabar"
  ],
  "chan_zen": [
    "natural_linen",
    "indigo",
    "night_blue"
  ],
  "tibetan": [
    "cinnabar",
    "indigo",
    "plum"
  ],
  "indian_philosophy_yoga": [
    "terracotta",
    "cinnabar",
    "natural_linen"
  ],
  "meditation_presence": [
    "sage",
    "natural_linen",
    "jade"
  ],
  "psychology_self_knowledge": [
    "plum",
    "night_blue",
    "sage"
  ],
  "literature_myth": [
    "night_blue",
    "terracotta",
    "plum"
  ]
};
// Natural linen is a shared neutral option in the illustration-first style only.
export function familyPalettes(family:string, styleVersion:string=LIVING_STYLE): string[] {
  const values=Object.hasOwn(livingFamilies,family)?livingFamilies[family]:[];
  if(styleVersion===FINISHED_STYLE) return values.length?Object.keys(livingPalettes):[];
  return styleVersion===ILLUSTRATION_STYLE && values.length && !values.includes("natural_linen")?[...values,"natural_linen"]:values;
}
export function validFamilyPalette(family: unknown, palette: unknown, styleVersion:string=LIVING_STYLE): boolean {
  return typeof family === "string" && typeof palette === "string" && familyPalettes(family,styleVersion).includes(palette);
}
// Edition credit is presentation-only; never change the historical author or
// translator in the editorial catalogue. The scoped ISBN guard prevents reuse
// for a different edition. Explicit curated display names take precedence.
export function livingEditionCredit(book: {id:string; author:string; author_display_short?:unknown; isbn?:unknown}) {
  if (typeof book.author_display_short === "string" && book.author_display_short.trim()) return book.author_display_short;
  if (book.id === "a_het_taoista_mester" && typeof book.isbn === "string" && ["9638683902", "9789638683908"].includes(book.isbn.replace(/[-\s]/g, ""))) return "Eva Wong";
  return book.author;
}
// A known edition credit can still be displayed for an anonymous original.
export function visibleSpineCredit(credit:string,styleVersion?:string):string {
  return (styleVersion===ILLUSTRATION_STYLE||styleVersion===FINISHED_STYLE) && /^(ismeretlen|unknown)( szerző| author)?$/iu.test(credit.trim())?"":credit;
}
export type ActiveCoverView = { revisionId: string; url: string; thumbnailUrl?: string; cloth?: string; text?: string; spineTone?: string; styleVersion?: string };
export type RoomCoverPreview = { bookId:string; cover:ActiveCoverView };

const textColors=["#F4EFE4","#FFF9ED","#293330"];
function rgb(hex:string){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));}
function luminance(hex:string){const c=rgb(hex).map(x=>{const v=x/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return .2126*c[0]+.7152*c[1]+.0722*c[2];}
export function livingContrast(a:string,b:string){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
// Nominal spine hue remains the palette cloth; use at most 20% tonal adjustment for legibility.
export function livingSpinePalette(key:string) {
  if(!Object.hasOwn(livingPalettes,key)) throw new Error("Unknown Living Cloth palette");
  const p=livingPalettes[key];
  for(const amount of [0,.025,.05,.075,.10,.125,.15,.175,.20]) for(const text of [p.text,...textColors.filter(x=>x!==p.text)]) {
    const target=text==="#293330"?255:0;
    const tone="#"+rgb(p.cloth).map(x=>Math.round(x*(1-amount)+target*amount).toString(16).padStart(2,"0")).join("");
    // Slight margin for the very fine dark woven CSS texture.
    const textured="#"+rgb(tone).map(x=>Math.round(x*.975).toString(16).padStart(2,"0")).join("");
    if(livingContrast(tone,text)>=4.6 && livingContrast(textured,text)>=4.5) return {cloth:p.cloth,text,spineTone:tone};
  }
  throw new Error("Living Cloth spine contrast failed");
}

// Cover-only settings; spine contrast remains independent. Old manifests omit this object.
export type LivingTypography = { ink: "auto" | "#F4EFE4" | "#FFF9ED" | "#293330"; toneCorrection: boolean };
export const defaultLivingTypography: LivingTypography = {ink:"auto",toneCorrection:false};
export function validLivingTypography(value: unknown): value is LivingTypography {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const v=value as Record<string,unknown>;
  return Object.keys(v).length===2 && ["auto","#F4EFE4","#FFF9ED","#293330"].includes(String(v.ink)) && typeof v.ink==="string" && typeof v.toneCorrection==="boolean";
}
export type LivingContrastReport = { ink:string; title:number; secondary:number|null; correction:number; warning:boolean };

// Private preflight storage uses the integer-only strict JSON parser. Encode
// measured ratios as canonical decimal strings, without rounding or changing
// the numeric renderer/API report. Never relax the shared JSON number policy.
export type StoredLivingContrastReport = { encoding:"decimal-v1"; ink:string; title:string; secondary:string|null; correction:string; warning:boolean };
export function decodeLivingContrastReport(value:unknown):LivingContrastReport {
  const invalid=()=>new Error("Corrupt preflight contrast report");
  if(!value || typeof value!=="object" || Array.isArray(value)) throw invalid();
  const v=value as Record<string,unknown>;
  if(Object.keys(v).length!==6 || v.encoding!=="decimal-v1" || typeof v.ink!=="string" || !textColors.includes(v.ink) || typeof v.warning!=="boolean") throw invalid();
  function decimal(raw:unknown,min:number,max:number):number {
    if(typeof raw!=="string" || raw.length>32 || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(raw)) throw invalid();
    const n=Number(raw);
    if(!Number.isFinite(n) || n<min || n>max || String(n)!==raw) throw invalid();
    return n;
  }
  const title=decimal(v.title,1,21),secondary=v.secondary===null?null:decimal(v.secondary,1,21),correction=decimal(v.correction,0,.25);
  if(v.warning!==(title<3 || (secondary!==null && secondary<4.5))) throw invalid();
  return {ink:v.ink,title,secondary,correction,warning:v.warning};
}
export function encodeLivingContrastReport(report:LivingContrastReport):StoredLivingContrastReport {
  const encoded:StoredLivingContrastReport={encoding:"decimal-v1",ink:report.ink,title:String(report.title),secondary:report.secondary===null?null:String(report.secondary),correction:String(report.correction),warning:report.warning};
  decodeLivingContrastReport(encoded);
  return encoded;
}

export const ILLUSTRATION_STYLE = "shiori-cover-living-v3";
export const FINISHED_STYLE = "shiori-cover-curated-v1";
export const isLivingStyle = (version: unknown) => version === LIVING_STYLE || version === ILLUSTRATION_STYLE || version === FINISHED_STYLE;
export type FinishedDesign = { hanko: "add" | "embedded"; reviewed: true };
export function validFinishedDesign(value:unknown):value is FinishedDesign {
  if(!value || typeof value!=="object" || Array.isArray(value))return false;
  const v=value as Record<string,unknown>;
  return Object.keys(v).length===2 && (v.hanko==="add"||v.hanko==="embedded") && v.reviewed===true;
}
export type IllustrationDesign = { scalePct:number; verticalAlign:"upper"|"center"|"lower"; ink:LivingTypography["ink"]; titleLayout?:"editorial"; emphasisWord?:number };
export const defaultIllustrationDesign:IllustrationDesign = {scalePct:72,verticalAlign:"center",ink:"auto"};
// Omission deliberately preserves the original v3 renderer and revision identity.
export const defaultEditorialIllustrationDesign:IllustrationDesign = {scalePct:85,verticalAlign:"center",ink:"auto",titleLayout:"editorial"};
export function validIllustrationDesign(value:unknown):value is IllustrationDesign {
  if(!value || typeof value!=="object" || Array.isArray(value)) return false;
  const v=value as Record<string,unknown>;
  return Object.keys(v).every(k=>["scalePct","verticalAlign","ink","titleLayout","emphasisWord"].includes(k)) && (!Object.hasOwn(v,"titleLayout") || v.titleLayout==="editorial") && (!Object.hasOwn(v,"emphasisWord") || (v.titleLayout==="editorial" && typeof v.emphasisWord==="number" && Number.isSafeInteger(v.emphasisWord) && v.emphasisWord>=0 && v.emphasisWord<=127)) && typeof v.scalePct==="number" && Number.isSafeInteger(v.scalePct) && v.scalePct>=45 && v.scalePct<=85 && ["upper","center","lower"].some(x=>x===v.verticalAlign) && ["auto",...textColors].some(x=>x===v.ink);
}
