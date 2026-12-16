# YAS-UX02 – Unified Experience / Masterplan v1.0

Állapot: tulajdonos által elfogadott UX-koncepció; technikai implementáció és QA nyitott. Alap: 2026-12-16 Base, main, 4e4cca4a673662f9f55c244a3385cb6d5d808e83 (dirty workspace). A 1077 manifest-fájl hash-ellenőrzése sikeres. A dokumentum nem release-engedély.

## Cél és invariánsok
A public és admin ugyanazon vizuális és tartalmi komponensekre épüljön, eltérő jogosultságokkal és adatforrásokkal. Shiori SpiritLibraryApp a szerkezeti referencia, nem másolandó stílus. A meglévő YasuragiSurface tokenjeit és nappali/esti atmoszféráját fejlesztjük tovább. Napfényes modernista festői környezet, meleg olvasható panelek, visszafogott admin atmoszféra. Vissza + opcionális embléma/név + meglévő Guide; nincs fejlécmenü. Tartalmi navigáció, mobilon is. Basic 2.0 külön pilot; jóváhagyott képek nem cserélhetők automatikusan.

## Képernyőcsaládok
- M01–02: közös gyakorláskatalógus, keresés, szűrés, kártyák; admin kijelölés és szerkesztés, összecsukható ajánló, egymás melletti Startup/Result panelek (mobilon egymás alatt).
- M03–04: közös adatlap, eszközök és gyakorlásmenet; koncentrált public lejátszó, stabil instrukciómező és vezérlők.
- M05: Practice Studio: meglévő vizuális editor, előnézet, többsávos Timeline (szakasz/póz/szöveg/hang), Inspector; kiválasztás szinkronizálása. Hang-, szakasz- és teljes munkapéldány-próba mentési kényszer nélkül. Undo/redo, validáció, nem mentett változások védelme megmarad. 1–3 rendezett átvezető kép támogatása.
- M06–07: közös ászana-, eszköz- és családkatalógus, osztott/teljes fókusz, típusfüggő mezők. Képi QA: aktuális/javasolt kép, szinkron nagyítás, overlay, lépték, előző/következő, külön jóváhagyás. Függőségek és felhasználás.
- M08: Flow a meglévő elágazási modellre épül; a Timeline a kiválasztott ágat mutatja. Kész-alapú egység nem kap mesterséges fix időt. Hangstúdió: valódi hangpróba, sprite-határok, lecsengés, szerepkör, felhasználás; gyakorlásszintű hozzárendelés az Inspectorban. A pontos képességek az aktuális audio-szerződésből következnek.

## Forrásalap és határok
YasuragiSurface.tsx és YasuragiSurface.module.css már közös tokeneket és két fejlécmódot tartalmaz. RoomNavigation közös komponens, opcionális bővítése más terek viselkedését nem módosíthatja. A Surface jelenlegi közvetlen használói a Catalogue és PracticeDetail; az admin útvonalak nem mind használják. A workshop route jelenleg a v2 tervezetekre irányít; átépítése T03. A public route KCL forrásmódjait és az admin auth kapukat meg kell őrizni. A v2 editor meglévő szerkesztési logikája újrahasznosítandó, nem másolandó. A prototípus mintaadat és nem futó runtime.

## Roadmap és kapuk
| Ticket | Hatókör | Elfogadási kapu |
|---|---|---|
| T00 | Masterplan, audit, prototípus | UX elfogadva; helyi technikai baseline T01 előtt |
| T01 | Surface és fejléc | Közös keret, nappal/este, desktop/420 px, navigációs regresszió nélkül |
| T02 | Katalógusok és adatlapok | Közös komponensek, külön jogosultság és adatforrás |
| T03 | Authoring Workspace | Startup/Result meglévő szerződésekkel, előellenőrzés és explicit átvétel |
| T04 | Focus Editor és Visual QA | Típusfüggő szerkesztés, kép-QA, meglévő lépték és kapcsolatok |
| T05 | Player Presentation | Vizuális változás, runtime regresszió nélkül |
| T06 | Practice Studio és Flow | Valódi munkapéldány-próba, szinkron Timeline/Inspector, ágak és önálló ritmus |
| T07 | Sound Studio | Aktuális audio engine, valódi meghallgatás, teljes lecsengés |
| T08 | Integráció | Desktop/mobil, offline, auth, KCL és runtime regresszió; tulajdonosi elfogadás |

## Védett működés
V2 időzítés, T/M/E/D, 1–3 képes átvezetés, Tovább/Kész, hangprioritás és lecsengés, PiP/mini, offline, revíziók, KCL helyi/felhő szerződések, public/privát határ. Nincs új adatmodell, auth, perzisztencia vagy függőség indokolatlanul. A párhuzamos YAS-P1 és KCL02 változások érintetlenek. Nincs automatikus import, publikáció, push vagy deploy.

## QA és lezárás
Ticketenként célzott teszt, TypeScript, szükség szerint build; UI-nál tényleges desktop és <=420 px mobil nappal/este, billentyűzet, fókusz, overflow, olvashatóság. A tulajdonos fogadja el a vizuális eredményt commit előtt. Pontos útvonalú staging, üres index és branch/HEAD ellenőrzés, diff check; push külön engedély. A dirty snapshot miatt T01 CODEX. A teljes helyi függőség- és böngészős audit még nyitott; nem állítunk futtatott alkalmazástesztet.
