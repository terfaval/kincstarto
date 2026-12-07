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
export function validFamilyPalette(family: unknown, palette: unknown): boolean {
  return typeof family === "string" && typeof palette === "string" && Object.hasOwn(livingFamilies, family) && livingFamilies[family].includes(palette);
}
// Edition credit is presentation-only; never change the historical author or
// translator in the editorial catalogue. The scoped ISBN guard prevents reuse
// for a different edition. Explicit curated display names take precedence.
export function livingEditionCredit(book: {id:string; author:string; author_display_short?:unknown; isbn?:unknown}) {
  if (typeof book.author_display_short === "string" && book.author_display_short.trim()) return book.author_display_short;
  if (book.id === "a_het_taoista_mester" && typeof book.isbn === "string" && ["9638683902", "9789638683908"].includes(book.isbn.replace(/[-\s]/g, ""))) return "Eva Wong";
  return book.author;
}
export type ActiveCoverView = { revisionId: string; url: string; cloth?: string; text?: string; spineTone?: string; styleVersion?: string };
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
