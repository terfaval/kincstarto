# Yasuragi Y1d-b – Privát böngészős v2 lejátszópróba

Dátum: 2026-11-23. Forrás: `kincstarto-main(20261123-152648).zip`; előfeltétel `d1fd5dd` (Y1d/a).

## Cél és kiadási korlát

A következő lépés **nem publikus v2 kiadás**. Egy teljes képernyős, a későbbi publikus lejátszóhoz újrafelhasználható v2 React komponenst adunk, de jelenleg csak a hitelesített `/admin/yasuragi/practices/v2/preview/[draftId]` útvonalon érhető el. Kizárólag mentett, változatlan v2 tervezetből tölt, szerveroldali adminhitelesítéssel. Minden kötelező pózkép rendelkezésre állását újra ellenőrzi. A régi `/yasuragi/*` katalógus, adatlap és lejátszó változatlan; nincs v2 release API, Blob publikáció, automatikus migráció vagy látható publikus v2 gyakorlás.

Az admin útvonal privát képlinkeket is használhat az élő ászanatárból; ez **nem publikus asset-feloldás**. A v2 `coverAssetId` továbbra sem jelent jóváhagyott vagy feloldott nyilvános borítóképet. A v1 publikálási infrastruktúra érintetlen.

## Működés

- Indulás előtt: döntési kép és explicit útvonalválasztás, óra még nulla; külön `Gyakorlás indítása`.
- Valós böngészős idő: 250 ms-os megjelenítési periódus, `performance.now()` különbségek; csak 1–1000 ms-os események a Y1b-motornak, 1200 ms-nál nagyobb kimaradásnál automatikus szünet, **nincs időhátralék lejátszás**. Lap elrejtésekor szünet; visszatéréskor kizárólag felhasználói Folytatás.
- Tartás: egy ábra; rendezett szekvencia: a pózok egyszerre, eredeti sorrendben. Speciális átvezetésnél képsor fent, instrukció lent.
- T/M/E: egy domináns, teljes vagy rövid szerkesztői szöveg; eszköztipp az ábra szélén, óraszünet nélkül. A rövid szöveg nem automatikusan rövidített.
- Pózinformáció: képenként külön `i`, óraszünet, a kép megmarad; szövegsáv `Tudnivalók` és `Igazítás` fülekre vált, a kanonikus ászanakönyvtárból vett információval. Bezáráskor az előző szüneteltetések megmaradnak.
- Saját ritmusú egység: egyetlen központi Kész-kör; csak az egész egységet zárja, az időplafonnal azonos, teljes időtartamú biztonságos átvezetési fázis követi.
- Közbeni elágazás: egy érintéssel továbblép; válasz nélkül az Y1b-motor a pontos alapfolytatást választja. Szünet az elágazási órát is megállítja.
- Kilépés: megerősítő párbeszéd, óra szünetel, megszakításkor vissza az adminba; nincs mentett gyakorlási munkamenet, localStorage, cookie, visszatöltés vagy folytatás. Természetes befejezéskor külön teljes képernyős lezárás.
- Reszponzivitás: desktopon kb. 55% kép, 45% szöveg; portré mobilon egymás alatt. 420 px és reduced-motion alapok.

## Nem állítható még késznek

Ez a változat **képernyő- és interakciós próbaverzió**, nem teljesen elfogadott publikus player: valós böngészős/mobil QA, képek és borítók valós eszközön, billentyűzet/fókuszmenedzsment, képolvasási jogok és éles tárolási ellenőrzés hátravan. Nincs hang vagy automatikus hangfade. A v2 szerkesztői jóváhagyás (`previewChecked`) csak tényleges kézi ellenőrzés után jelölhető. A Y1d/a `publication.eligible = false` értéke változatlan.

## Kötelező Windows-ellenőrzés

`node --experimental-strip-types --test scripts/test-yasuragi-y1db.mjs scripts/test-yasuragi-y1d.mjs scripts/test-yasuragi-y1c.mjs scripts/test-yasuragi-y1b.mjs scripts/test-yasuragi-y1a.mjs scripts/test-yasuragi-player.mjs`

`node scripts/yasuragi-p08-release-gate.mjs --full`

Böngésző: bejelentkezve nyiss meg egy képpel rendelkező mentett v2 tervezetet, az új linkkel indítsd a próbát. Jelentkezz ki és ellenőrizd, hogy a közvetlen admin URL nem mutat tervezetet. Próbáld ki a mobil nézetet legfeljebb 420 px szélességen, a Kész/átvezetés, a képenkénti i és E, döntés, szünet, lapháttér, kilépés és befejezés állapotokat. Ne publikálj és ne rögzíts szerkesztői jóváhagyást a szakmai QA nélkül.
