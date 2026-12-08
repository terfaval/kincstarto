# G02–G03 — Iránytű: közös helyi útmutató és Tamayura pilot

Állapot: helyi implementációs jelölt, 2026-12-07. G01 operátori visszajelzés: teljes telepített TypeScript, scope-olt ESLint és manuális elfogadási lista sikeres; helyi `main` commit `6ae3b8c`, push nem történt. A friss forrás ZIP tartalmazza a G01 komponenseket és dokumentációt. A G02–G03 patch nem módosítja őket.

## Hatókör és élmény

A publikus `/tamayura` térben a jobb felső Iránytűből opcionális, rövid, valódi felületelemekre épülő bejárás indul. A gyöngygyűrű, az előnézet és a saját meditáció lehetősége asztalon három lépés; mobilon a tematikus szűrők külön lépésként jelennek meg. A lépések a megnyitáskori viewporthoz igazodnak; elforgatás/átméretezés közben a lépések sorrendje megmarad, a kiemelés újramérődik, az esetleg eltűnt cél esetén szöveges fallback működik. Újranyitáskor a lépéslista újra a viewport alapján áll össze.

A guide nem nyílik meg automatikusan, nem tárol olvasottságot, bármikor bezárható. Nem kezdi meg a meditációt, nem állítja át a szűrőt, nem választ gyöngyöt, nem változtat a saját gyakorlatokon. Az aktív olvasó, saját meditációs lejátszó és saját meditációs szerkesztő alatt nincs guide-gomb. Az admin route explicit opt-in nélkül marad, akkor is, ha az auth állapot false. A főoldali HOME-01 szöveg és G01 változatlan.

### Szöveg és kiemelés

A publikus copy egyetlen külön forrása `src/features/meditations/lib/tamayura-guide-copy.ts`. A lépéscímek: Az üveggyöngyök; Tematikus szűrők (mobil); A meditáció előnézete; Saját meditáció. Rövid, műveletleíró mondatok, lelkiállapotot nem értékelnek.

- A gyöngygyűrű tényleges határa vagy egy látható gyöngy kiemelése. Nem fedi el a megjelölt elemet az olvasópanel.
- A szűrő ikon külön kiemelése mobilon. A meglévő szűrőgomb egy ikonszélességgel balra kerül csak a publikus térben; az admin elhelyezés változatlan.
- Az előnézet lépés meglévő, látható előnézetet használ, ennek hiányában a gyűrű/gyöngy mutatja a választás helyét. Nincs automatikus demóválasztás.
- A saját meditációs lépés az aktuálisan látható vezérlőcsoportot emeli ki. Ha nincs cél (pl. nyitott előnézet, offscreen elem, vagy nincs megfelelő hely), középre kerülő szöveges mód marad. Nem jelenik meg üres vagy kitalált kiemelés. A guide alatt a háttér nem interaktív; a meglévő felületet bezárás után használhatjuk.

## G02 szerződés

`RoomCompass.tsx` kis, térenként konfigurálható, kliensoldali natív modális dialógus. A lépéshez rendelt `data-guide-anchor` attribútumokat csak a kapott scope-on belül keresi; nincs route- vagy katalógusismerete, nem kezeli a szoba állapotát. A `room-guide-layout.ts` determinisztikus geometriája célprioritás szerint keres szabad helyet, ennek hiányában kiemelés nélküli módra vált. Safe-area, scroll, resize, viewport és layout-változás figyelembevétele, observer/listener takarítás. A címsor fókuszt kap lépésváltáskor; natív modális fókusz, görgethető és billentyűzettel elérhető szöveg, X/Escape, vissza/tovább/bezárás, fókusz vissza a triggerre. Az Escape nem zárja be az alatta nyitva lévő meditáció-előnézetet. Nincs animált spotlight, kattintásra kényszerített walkthrough vagy globális overlay a layoutban.

A pilot a Tamayura már eleve sötét palettáját használja mindkét globális napszakban; a CSS színváltozói későbbi térspecifikus finomítást engednek. G01 stabil, működő dialógusát nem refaktoráljuk. A G04 további terek anchorai, szövege és palettája majd az adott felületek alapján készül. A Kapcsolati műhely, export/import, Kagami, új tartalom, auth, audio, storage és adatbázis nem része a patchnek.

## Elfogadás

1. Publikus Tamayura: jobb felső 44 px trigger, nincs átfedés a vissza vagy szűrő gombbal. Asztalon nincs szűrőlépés, mobilon van; 600 px határ és elforgatás ellenőrzése. Adminban nincs trigger és változatlan a szűrő helye.
2. Nyitás kézzel, lépésváltás, vissza, X/Escape, újranyitás 1. lépésről. Tab/Shift+Tab, Enter/Space, látható fókusz, háttér inert; a lépés szövege olvasható és görgethető. Kiemelt elem nem kerül a guide panel alá; rövid vagy szűk viewportban elfogadott a szöveges fallback.
3. Nyitás kiválasztott gyönggyel és anélkül, aktív szűrővel és nyitott szűrősávval. A kiválasztás és kategória megmarad; Escape csak a guide-ot zárja. Ellenőrizni a mobil előnézetet, desktop backdropot, saját meditációs vezérlőket és a tényleges gyöngyök kattinthatóságát a guide után. Az aktív olvasó és saját lejátszó/szerkesztő alatt nincs Iránytű, visszatéréskor újra elérhető.
4. 320/360/390/420 px, desktop és fekvő/alacsony viewport, mindkét globális téma, 200% zoom, reduced motion; tényleges Safari/iPhone, ha rendelkezésre áll. Nincs levágott vezérlő, vízszintes görgetés, téves target. A viewporton kívüli elemekhez nem görgetünk automatikusan, helyettük szöveges fallback jelenhet meg.
5. G01 főoldal és admin változatlan, nincs új függőség, adatkezelés vagy gyakorlatindítás.

## Ellenőrzési jegyzőkönyv (jelölt)

- 9 új source-only teszt (geometria, copy, publikus/admin határ, anchorok) és 3 korábbi Shiori/Tamayura regressziós teszt: 12/12 sikeres.
- 7 TS/TSX szintaktikai ellenőrzés és a tiszta geometriai modul izolált strict TypeScript ellenőrzése sikeres.
- 836 izolált Chromium-állítás: 8 viewport × 2 globális téma × 2 böngészési állapot (kiválasztott gyönggyel/anélkül), 116 lépés, 86 tényleges spotlight a fixture-ben. Az eredeti Tamayura és az új guide CSS, az eredeti gyűrűgeometria, a valódi guide copy és DOM-geometria használatával, szintetikus markup és natív dialógus-interakciók. Nem futtatott React/Next.js integrációs teszt; a háttérkép, font és ikonok nem az élő felületről származnak. A valódi Next.js felület, telepített teljes TypeScript/ESLint, Safari/iPhone és képernyőolvasó helyi elfogadásra vár.
- A közös `docs/HANDOFF.md` szándékosan nincs a patchben a párhuzamos fejlesztések megőrzésére. A jelen dokumentum a G01 megerősített és G02–G03 jelölt checkpointja. A patch nem tartalmaz médiát, más tér fájljait vagy privát adatot. Nem történt commit, push vagy deploy.
