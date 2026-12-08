# G04 – Iránytű a Shiori, Yasuragi és Kaori tereiben

Állapot: helyi elfogadásra előkészített patch. A G01 (`6ae3b8c`) és G02–G03 (`12f9094`) operátori naplója szerint a helyi TypeScript, ESLint, a célzott tesztek és a manuális elfogadás sikeres; push nem történt. A jelenlegi ZIP tartalmazza mindkét korábbi implementációt.

## Hatókör

- Kizárólag a publikus `/shiori`, `/yasuragi`, `/kaori` katalógusbejárása, négy lépés térként, a G02 RoomCompass geometriai motorjával. A meglévő HOME-01, G01, Tamayura copy, katalógusok, tartalmi állapotok, lejátszók és admin útvonalak változatlanok. Kagami és Kapcsolati műhely nem része a ticketnek.
- Az explicit `showGuide` route-opt-in alapértéke false. Shiori admin, cover preview, debug, desktop/mobil könyvadatlap és szűrőpanel alatt nincs trigger. Kaori admin QA, teaadatlap és elkészítés alatt nincs trigger. Yasuragi privát UI-próba, részlet és play útvonal nem kap guide-ot; publikus katalóguson az auth állapottól függetlenül elérhető.
- Shiori: a felső üres sávban, a vissza gombbal szemközt a fix Iránytű. Notch esetén a polc fölötti biztonságos sáv a szükséges mértékben nő. Yasuragi: saját felső navigációjának jobb oldali, nem lebegő gombja. Kaori: a vissza linkkel közös felső sorban, jobb oldalon. Utóbbi kettő a lappal együtt görgethető; nem foglal helyet aktív használat közben.
- A RoomCompass új opcionális `placement` és `palette` paraméterei a további szobákat szolgálják. Tamayura alapértelmezett fixed és sötét stílusa változatlan; `onOpenChange` callbackje továbbra is használatos. A közös natív dialógus, fókusz, léptetés, safe bounds és geometria működése változatlan. Az Iránytű nem görget automatikusan, nem indít vagy választ semmit, nem módosít szűrőket. Ha a valódi cél nincs a viewporton, szöveges fallback használható. A Kaori utolsó lépése szándékosan szöveges, mert az elkészítési párbeszéd nem nyílik meg a guide kedvéért.

## Publikus szöveg és célok

A teljes copy: `src/components/guide/g04-guide-copy.ts`. A Shiori mobilon a Keresés és szűrés gombot emeli ki a témák/olvasási utak magyarázatánál, asztalon a valódi oldalsó füleket. A könyvadatlap lépés a borítót vagy a gerincet jelöli, nem nyit ki könyvet. A Yasuragi lépései az elérhető kiemelést, időcsoportokat, keresést és gyakorláskártyákat magyarázzák. Üres vagy nem elérhető katalógus esetén a hiányzó anchor nem generál hamis spotlightot. A Kaori teásdoboz, ízjegyek, teaadatlap és elkészítés lépései a jelenlegi felület valós lehetőségeit írják le.

## Helyi elfogadás

1. Futtasd a csomag telepítőjét. Ellenőrizd a három szobában, hogy a guide csak kézzel nyílik meg, négy lépést ad, bármikor bezárható, újranyitáskor az elejére tér vissza. Vissza, Tovább, X, Escape, Tab/Shift+Tab, látható fókusz, triggerre visszatérő fókusz; nincs háttérkattintás, clipping vagy zavaró átfedés. A spotlight valódi elemre mutat, vagy szöveges mód látszik.
2. Shiori: desktop polc és mobil könyvlista, kereső/szűrő, témák és olvasási utak, kijelölt könyv, lapozás és szűrt/üres lista; guide után minden állapot megmarad. A guide nem látható könyvadatlap és szűrőpanel alatt, bezárásuk után ismét elérhető. Admin és privát cover preview változatlan.
3. Yasuragi: publikus katalógus, keresés, időtartam, üres vagy hibás katalógus (ha tesztelhető); nincs automatikus görgetés vagy gyakorlásindítás. A fejléc navigációja használható. Részlet, player, privát UI-próba és workshop változatlan.
4. Kaori: teásdoboz, szűrő, kereső és lapozás; teaadatlap és az elkészítés minden szakasza guide nélkül. Az időzítő és bezárási megerősítés működése változatlan. Admin QA változatlan.
5. Mindhárom szoba: 320/360/390/420 px, 600/700/701 px körüli határok, desktop, rövid/fekvő ablak, 200% zoom, resize nyitott guide mellett, nappali/éjszakai téma és valódi iPhone ha elérhető. Yasuragi/Kaori guide gombja a felső sorban van, nem sticky. G01 főoldal és Tamayura 3/4 lépése regressziómentes.

## Ellenőrzési jegyzőkönyv

- 67/67 célzott source-only teszt (7 új G04, korábbi G02–G03, Shiori és Yasuragi regressziók). A bővebb 78 tesztes kör 75 sikeres és 3 sikertelen: két régi `shiori-visual-polish03.test.mjs` lapozási regex és egy `shiori-visual-polish05.test.mjs` 18 px-es CSS-regex. Mindhárom az eredeti, módosítatlan ZIP-en is azonos módon elbukik; a G04 ezeket nem módosítja. A telepítő célzott 67 tesztet futtat, nem állítja, hogy a teljes repository tesztkészlete zöld.
- 10 TS/TSX fájl szintaktikai transzpilációja és 3 módosított CSS fájl PostCSS parse sikeres.
- Izolált Chromium-fixture, a tényleges room és guide CSS-sel, copyval és layout-geometriával, szintetikus markupban: 3 tér × 6 viewport × 2 téma, 144 lépés, 110 elhelyezhető spotlight; ellenőrizve a trigger kattintható helyzete, panel határok, átfedésmentesség, vízszintes overflow, nem átlátszó panel és natív Escape. Nem teljes React/Next.js integrációs teszt; a valós DOM és Safari/iPhone ellenőrzése helyi feladat.
- A ZIP szándékosan nem tartalmaz node_modules-t; nem telepítettünk új függőséget. A teljes projekt TypeScript, célzott ESLint és manuális elfogadás helyben fut, staging előtt. PowerShell futtatása itt nem történt. A patch nem módosítja a párhuzamos munkák HANDOFF.md fájlját vagy médiáit. Commit/push nem történt.

Következő: a G04 helyi elfogadása után C01–C05 Kapcsolati műhely önálló fejlesztési ága, tényleges katalógusadapter és Startup/Result kontraktus tervezésével.

## G04-R1 – helyi ESLint elfogadási javítás (2026-12-08)

Az operátori naplóban az eredeti 67 célzott teszt sikeres, a telepítés az ESLint három hibájánál állt meg staging előtt. A friss ZIP-ben az eredeti G04 mind a 15 fájlja egyezik az előző patch végállapotával. Az R1 csak öt fájlt módosít ebből a 15-ből; az elfogadott eredeti ticket-határ marad érvényben.

- Yasuragi: az aszinkron betöltés és sorrendezés marad a try/catch-ban, a JSX utána készül el. Az üres sikeres katalógus és a betöltési hiba különböző állapot marad.
- Shiori: a touchmove, touchend és click azonos DOM event.timeStamp időalapot használ; a 10 px-es swipe küszöb, a 450 ms-os kattintásvédelem és a scroll/fókusz visszaállítása megmarad. A null kezdőérték nem jelent korábbi swipe-ot.
- Shiori: a szerver snapshot forrásának változásakor feltételes render-time state reconciliation történik, szinkron effect helyett; a privát megjelenítési és elavult mentés-visszahívási guard változatlan. Az admin mentést és a friss szerver snapshotot helyben is ellenőrizni kell.
- Nem változik a lintkonfiguráció; a korábbi két img warning nem blokkoló. Nincs új függőség, nincs további G04 UI-változás.
- 70/70 célzott forrásteszt (az eredeti 67 és 3 új regressziós ellenőrzés), továbbá 6/6 Shiori mobilos és privát állapot teszt. Ezek nem teljes böngészős vagy ESLint ellenőrzések. Az új telepítő mind a 76 tesztet, teljes tsc-t és az eredeti scoped ESLintet futtatja, majd ismét manuális elfogadást kér. A frissítés az előző G04 már alkalmazott állapotára épül, az előző telepítőt nem kell újrafuttatni. A teljes 15 fájl hash-ellenőrzése és kizárólag ezek stagingje/commitja megmarad. Push nincs.
