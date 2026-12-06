# ASANA-REVIEW-001 - Teljes képes katalógusfelülvizsgálati export

Forrás: a 2026-12-06-i `kincstarto-main.zip`. Helyi forrás: 72 póz, 70 active/published, 2 draft; 71 angled és 1 front asset-hivatkozás. Nem éles Blob-leltár. Az U07a-c szerkesztési folyamat és a publikáció változatlan.

## Szerződés

- A `/admin/yasuragi/asanas` alapnézetében: Teljes képes felülvizsgálati ZIP. A kliens az adminvédett `/api/admin/yogi-knowledge/poses` GET-tel friss mentett snapshotot olvas, a meglévő admin kép-proxyt vagy helyi `/yogi-images/` útvonalat használja. Az export nem tartalmaz nyers asset URL-eket, promptokat, validáló személyeket vagy hitelesítő adatokat.
- Az összes katalógusrekord (archived is), minden elsődleges angled slot (hiányzó is), és minden hivatkozott front slot szerepel. A `published` / `unpublished` könyvtár a póz `content_status` mezőjét követi, nem önálló képjóváhagyás. Korábbi történeti képrevíziók nem kerülnek automatikusan a csomagba.
- A képek eredeti bájtjai és formátuma megmaradnak (PNG/WebP/JPEG); nincs átmentés, alpha-tisztítás vagy zoom. A fájl SHA-256 az asset aktuális bájtjaira vonatkozik. A ZIP manifest minden más bejegyzést listáz, saját magát nem.
- 4 oszlopos, legfeljebb 4 soros contact sheet, 300 px képcellák. A teljes forrásvászon aránytartóan illeszkedik, nem a figura bounding boxa. Nem négyzetes vászon letterboxot kap. A képcellák, slot és katalógusállapot indexeltek. Az összes képlap PNG.
- `catalogue/poses.json`: a pózok releváns szerkesztői mezői. `catalogue/assets.json`: slot, katalógus- és képstátusz, képútvonal, hash, elérhetőség, dekódolt méret, átlátszó/ részlegesen átlátszó pixel, alfa-határoló téglalap, peremkontaktus. `contact-sheets/index.json`: cellák azonosítása. `references/status.json`: a jóváhagyott új vizuális referenciák még nem konfiguráltak. `manifest.json`: `yasuragi.asana-review.startup.v1`, exportId, catalogueRevision, számlálók, SHA-256 és méret. A kezelő opcionálisan csatolhat egy helyi koncepcióképet, amely csak az exportba kerül, `operator_supplied_unverified_master` státusszal. A JSON csak javaslat-előkészítésre használható; nincs Result import ebben a ticketben.
- QA: az alfa és a vászon mérési eredmény, nem teljes PNG-validálás vagy háttértisztaság-bizonyíték. A lépték, anatómia, identitás, stílus és publikáció `pending`. Nincs automatikus fejméret-mérés. Hiányzó és elérhetetlen képek külön jelölve; dekódolási hiba esetén az eredeti felismerhető formátumú bájtok megmaradnak, mérés függőben. A snapshot a végén újraolvasott; eltérő revízió vagy rekord esetén nincs letöltés. Ez nem tranzakciós Blob-pillanatkép: a változatlan URL alatti külső felülírást nem érzékeli, a hash a ténylegesen letöltött tartalmat azonosítja.
- Kliensoldali ZIP32 STORE, nincs új függőség, nincs szerveroldali nagy ZIP-válasz. Korlát: 500 póz, 8 MiB/kép, kb. 350 MiB teljes csomag; a meglévő proxy környezeti válaszméretkorlátja ennél szigorúbb lehet. Nagy csomaghoz asztali böngésző; biztonságos origin (HTTPS vagy localhost), Canvas, createImageBitmap és Web Crypto szükséges. Nincs Blob/data írás.

## Vizuális irány (elfogadott koncepció, nem még konfigurált referencia)

A legutóbbi elfogadott Warrior II az eredeti Basic-identitást egyszerűsített, állatszellemszerű arccal, rövid összefüggő nyaksörénnyel, finoman szőrös alkarral, természetes antropomorf testtel, tompa végű hajlékony egyetlen majomfarokkal és AD ruhával őrzi. Törtfehér, tusfekete, cinóber, levendula; sumi-e dominál, nincs rajzfilmes vagy heroikus fantasy irány. A Basic egyetlen karakter. A lépték 1536x1536 RGBA célvászonhoz viszonyított karakterlépték, nem bounding-box normalizálás. A ±10/15% tűrés kalibrációs javaslat, nem implementált automatikus döntés. Az új képi etalonok és scale anchorok külön jóváhagyandók; régi referenciákat és skillt nem módosítunk.

## Ellenőrzés

`node --experimental-strip-types --test scripts/test-yasuragi-asana-review-export.mjs scripts/test-yasuragi-u07-asana-studio.mjs` (Node 22+). TypeScript és Next build a telepített helyi checkoutban. Böngészőben: admin belépés, ászanatár, ZIP összeállítása, ZIP letöltése, csomag kibontása és manifest ellenőrzése; eredeti képek és contact sheetek összehasonlítása, státusz/hiányzó cella, megszakítás, mobil <=420px. Ne változtass élő adatot kizárólag QA kedvéért. A fájlokat és a QA-t privátként kezeld. Az export és a browser QA sikeréig nincs commit/push javaslat.

Következő kör: valódi export áttekintése, lépték kalibráció, referenciák és hibajegyek; csak azután Result és Scale Editor.
