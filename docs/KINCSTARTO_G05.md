# G05 – Iránytű és közös publikus térnavigáció

A G01–G04 elfogadása utáni, felhasználó által kért vizuális finomítás. A kiindulópont a friss forrás ZIP; a Kapcsolati műhely C01–C05 változatlanul elhalasztva.

## Megvalósítás

- Főoldal: a meglévő Iránytű trigger 44 × 44 px marad, de áttetsző háttér helyett a nappali/éjszakai `--bg` színt használó, fedő körlapot kap, finom kerettel és árnyékkal. Hoverkor is fedő; a tényleges SVG színe a gomb színe.
- `RoomNavigation` a négy publikus tér közös komponense. Bal oldalt 24 px ChevronLeft, Tamayura-szerű `vissza` hover/fókusz felirat, jobb oldalt a meglévő RoomCompass. Egyforma 44 × 44 px-es célfelület, 20 px-es felső és oldalsó alapmargó, safe-area figyelembevétele, azonos helyi tintaszín és fókuszjelzés. A köztes navigációs sáv nem blokkolja az alatta lévő interakciókat, a natív dialógus továbbra is interaktív.
- Tamayura és Shiori: rögzített pozíció, az útmutató tulajdonosa a meglévő térkomponens. Tamayura mobil szűrője a compass mellett megmarad. Shiori a teljes 44 px-es gombhoz elegendő felső helyet biztosít; a guide-ot a meglévő részlet-/szűrőfeltételek vezérlik.
- Kaori és Yasuragi: azonos kezdő koordinátájú, a teljes viewport szélességéhez igazodó, normál dokumentumfolyamban elhelyezett navigáció; görgetéskor nem takarja a tartalmat. Kaori saját címe, monja és katalógusa megmarad.
- Yasuragi: a publikus katalógus és gyakorlásadatlap régi, márkázott app-fejléce helyett a közös navigáció jelenik meg. A publikus adatlap vissza gombja a gyakorláskatalógushoz visz, nem nyit guide-ot. Az admin jogosultságú publikus látogatók UI-próba és Műhely linkjei külön sorban maradnak; privát előnézetek, lejátszó és műhely nem változnak. A katalógus alján lévő, már meglévő más terekre vezető linkek érintetlenek.
- HOME-01, guide szövegek, guide engine, katalógusok, adatsémák, tartalmi kapcsolatok és publikáció változatlanok. Admin felületekre nem kerül új guide.

## Ellenőrzés és korlátok

- 90 kiválasztott forrástesztből 89 sikeres; egy korábbi Shiori polish02 teszt (`no second shelf asset is re-introduced`) ugyanúgy hibázik az eredeti ZIP-en. A teszt és a vizsgált ShioriShelf.module.css byte-azonos a kiindulóponttal. A helyi ellenőrző script csak ezt az ismert, név szerint azonosított állítást hagyja ki; nincs módosítva vagy átírva a teszt. A közös navigációról szóló régebbi Shiori–Tamayura tesztet a tényleges új publikus komponensre igazítottuk, megtartva a night-palette ellenőrzést.
- Izolált Chromium: 9 viewport × 2 téma × 4 tér, valamint főoldal. 666 ellenőrzés a tényleges CSS-modulok lokálisan hatókörözött változatával és reprezentatív markupban: gombgeometria, számított ikon/tinta szín, hover label, hit-testing, dialog interakció, horizontális overflow, fedő körlap. Nem teljes React/Next.js integrációs teszt; a végleges háttérképes kompozíció és valódi iPhone ellenőrzése helyi feladat.
- A forrás ZIP nem tartalmaz telepített függőségeket; teljes TypeScript és scoped ESLint helyben fut. A PowerShell script itt nem futtatható. Commit/push nem történt.

## Manuális elfogadás

Főoldal: nappal/éjszaka olvasható körlap; megnyitás, három lépés, Escape/bezárás, fókusz. Mind a négy publikus tér: bal/jobb gomb ugyanazon a magasságon és azonos méretben/színben; hover/fókusz vissza felirat, mind a négy vissza link a főoldalra mutat. 320/360/390/420 px és desktop, álló/fekvő, safe area, 200% zoom. Tamayura mobil szűrő nem ütközik az Iránytűvel; kiválasztott gyöngy, szűrés, aktív meditáció és saját gyakorlat változatlan. Shiori grid/gerinc váltás, könyvnyitás, szűrő, scroll, adatlap és admin változatlan. Yasuragi katalógus: nincs régi app-fejléc; hero, keresés, admin linkek működnek; részletoldal vissza a katalógushoz, indítás és lejátszó érintetlen. Kaori: cím és keresés megmarad, részlet/elkészítés alatt nincs guide, navigáció nem takar görgetett tartalmat. Valamennyi guide lépés, Tab/Shift+Tab, Escape, bezárás és fókuszvisszaállítás ellenőrzendő. Admin, preview és QA felületeken nincs új Iránytű.
