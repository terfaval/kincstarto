// Iránytű copy is intentionally independent of the approved HOME-01 previews.
export const homeGuideCopy = {
  titles: ["A Kincstartóról", "A belső béke keresése", "A Kincstartó terei"],
  introduction: "A Kincstartót eredetileg magamnak kezdtem építeni. Szerettem volna egy helyen összegyűjteni és rendszerezni azokat a könyveket, gondolatokat és gyakorlatokat, amelyek a belső béke keresésében és önmagam jobb megismerésében kísérnek.",
  philosophy: [
    "Számomra ez nemcsak arról szól, hogy időnként megtaláljam a nyugalmat, hanem arról is, hogy idővel olyan viszonyulást alakítsak ki az élethez, amelyben a belső békének természetesebb helye van.",
    "A Kincstartó a teljesség igénye nélkül, a saját érdeklődésem és tapasztalataim mentén formálódik. A meglévő terek tartalma változik, és idővel új terek is születhetnek.",
  ],
  roomsIntroduction: "A különböző terek a személyes keresésem egy-egy részéhez kapcsolódnak. Ha van kedved, nézz körül közöttük.",
  rooms: {
    shiori: "Könyvek és gondolatok, amelyekhez szívesen visszatérek. Egy gyűjtemény, amelyben különböző nézőpontok kapnak helyet.",
    tamayura: "Meditációk és a csendben töltött idő. Az üveggyöngyök egy-egy ilyen pillanatnak adnak helyet.",
    yasuragi: "Jóga és figyelem a testre, a hétköznapok ritmusához igazodva.",
    kagami: "Egy készülő tér az írásos önreflexióhoz.",
    kaori: "Teák és elkészítésük apró részletei. Egy hétköznapi rítus, amelyhez szívesen visszatérek.",
  },
  closing: "Talán találsz itt valamit, ami számodra is érdekes vagy kedves lehet.",
} as const;

export type HomeGuideRoom = {
  key: keyof typeof homeGuideCopy.rooms;
  title: string;
  kanji: string;
  href: string | null;
};
