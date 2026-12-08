import type { RoomGuideStep } from "./RoomCompass";

// Separate, optional public tours. No HOME-01 copy or catalogue edits.
export const shioriGuideSteps = [
  { id: "shelves", title: "A könyvtár polcai", text: "A polcon a gyűjtemény könyvei között nézhetsz körül. Asztalon a könyvgerincre kattintva jelenik meg a borító; mobilon szemből látható borítók között böngészhetsz, vagy átválthatsz a fekvő gerincekre.", anchors: ["shiori-spines", "shiori-book", "shiori-mobile-list", "shiori-mobile-book"] },
  { id: "collections", title: "Témák és olvasási utak", text: "A témák különböző válogatásokat nyitnak meg. Az olvasási utak egymáshoz kapcsolódó könyveket gyűjtenek össze; nem kell meghatározott sorrendben végigolvasni őket. Mobilon a Keresés és szűrés gomb mögött találod ezeket.", anchors: ["shiori-collections", "shiori-mobile-search"] },
  { id: "search", title: "Keresés és szűrés", text: "Cím, szerző vagy téma alapján is kereshetsz. A szűrők segítségével szűkítheted a válogatást, majd törölheted a feltételeket, ha ismét tágabban néznél körül.", anchors: ["shiori-desktop-search", "shiori-mobile-search"] },
  { id: "book", title: "A könyvadatlap", text: "Asztalon a kiválasztott könyv borítójára kattintva, mobilon a könyv borítójára vagy gerincére koppintva nyílik meg az adatlap. Itt ismertetőket, bibliográfiai adatokat és – ahol vannak – kapcsolódó könyveket is találhatsz.", anchors: ["shiori-cover", "shiori-book", "shiori-mobile-book"] },
] as const satisfies readonly RoomGuideStep[];

export const yasuragiGuideSteps = [
  { id: "featured", title: "A nap ritmusához", text: "Ha vannak elérhető gyakorlások, a katalógus elején a napszakhoz igazodó kiemelt gyakorlás jelenik meg. Ez csak egy lehetőség; a teljes kínálatból is szabadon választhatsz.", anchors: ["yasuragi-featured"] },
  { id: "duration", title: "Mennyi időd van?", text: "A gyakorlások között időtartam szerint is válogathatsz. A három időcsoport a katalógushoz visz; ugyanarra a csoportra kattintva megszüntetheted a szűrést.", anchors: ["yasuragi-duration"] },
  { id: "catalogue", title: "A gyakorlás-katalógus", text: "A keresővel és az időtartam szűrőjével szűkítheted a megjelenő gyakorlásokat. Ha nincs találat, törölheted a feltételeket. Nem kell egy adott sorrendben haladnod.", anchors: ["yasuragi-controls", "yasuragi-card"] },
  { id: "practice", title: "A gyakorlás megnyitása", text: "A Megnézem gomb az adott gyakorlás oldalára visz. Ott előzetesen tájékozódhatsz róla, és külön dönthetsz az indításról. A lejátszóban te döntesz arról, mikor kezded el.", anchors: ["yasuragi-card", "yasuragi-featured"] },
] as const satisfies readonly RoomGuideStep[];

export const kaoriGuideSteps = [
  { id: "box", title: "A teásdoboz", text: "A rekeszekben a gyűjtemény teái kaptak helyet. A kártyákra kattintva megismerheted az adott teát. Ha több oldal van, a doboz alatt lapozhatsz.", anchors: ["kaori-box", "kaori-tea", "kaori-pagination"] },
  { id: "search", title: "Tea és ízjegyek", text: "A keresőben tea vagy alapanyag szerint is kereshetsz, az ízjegyekkel pedig szűkítheted a válogatást. A Mindegyik választás megszünteti az ízjegy szerinti szűrést.", anchors: ["kaori-tools"] },
  { id: "details", title: "Egy tea megismerése", text: "A kiválasztott tea adatlapján az összetevőket, az ízvilágot és az elérhető elkészítési módokat találod. Ha csak körülnéznél, az adatlapról visszatérhetsz a teásdobozhoz.", anchors: ["kaori-tea"] },
  { id: "preparation", title: "A tea elkészítése", text: "Ha van elkészítési mód, a Tea elkészítése gombbal választhatsz módszert és mennyiséget. Ezután az előkészítés és az elkészítés lépései következnek; az időzített műveleteket külön indíthatod. A végén visszatérhetsz a teásdobozhoz.", anchors: [] },
] as const satisfies readonly RoomGuideStep[];
