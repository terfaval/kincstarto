# Kincstartó – friss fejlesztési ZIP (Windows PowerShell)

A repository gyökérmappájából futtasd. A csomag fejlesztési kontextus, nem telepíthető alkalmazás, tartalmi Startup vagy biztonsági mentés.

## Base – alapértelmezett

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\create-main-zip.ps1
```

Eredmény: `kincstarto-main.zip`. A lokális Git HEAD-hez kötött, követett munkafájlokat tartalmazza (nem a távoli main ZIP-jét). A követett kód, JSON-katalógusok, sémák, tesztek, konfigurációk, dokumentáció, runtime-erőforrások maradnak. Kihagyja a régi nagy médiamappákat (`public/audio`, `public/backgrounds`, `public/yogi`), a `public/content/` alatti kép/hang/videó binárisokat, a történeti `TICKETS/` állományokat, a Kincstartó Illustrator-logóforrását és a kijelölt Shiori háttérmestereket/próbaképet. A normál Shiori-hátterek, Apple-ikonok és a közvetlenül beolvasott Shiori polcreferencia megmaradnak.

## Full – követett médiával

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\create-main-zip.ps1 -Mode Full
```

Eredmény: `kincstarto-full.zip`. Nem alkalmaz Base profilkizárásokat, de csak a Git által követett, biztonsági szűrőn átmenő állományokat exportálja. Nem tartalmaz Git-történetet, függőségeket, titkokat, személyes aktivitásnaplót vagy privát munkaterületet. Nem valódi biztonsági mentés.

## Custom – célzott kiegészítés

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\create-main-zip.ps1 -Mode Custom -Paths 'public/content/yasuragi/poses;data/content/yasuragi/poses.json'
```

Eredmény: `kincstarto-custom.zip`. Pontosvesszővel elválasztott repórelatív fájlok/mappák plusz közös instrukciók. Kifejezetten kijelölt, nem követett fájlokat is tartalmazhat; a manifest ezt jelöli. A biztonsági szűrések továbbra is érvényesek. Nem garantál teljes függőségi zártságot, ezért célzott kontextus, nem automatikusan önálló fejlesztési alap.

## Ellenőrzések és manifest

- Minden mód alapértelmezésben megáll, ha a követett munkafa vagy index nem tiszta. Commit után készíts új Base exportot; push nem szükséges.
- `-AllowDirty` csak diagnosztikai célra: az eltérést jelöli, nem lesz belőle tiszta HEAD-alapú patchforrás. A Base és Full nem csomagol nem követett fájlokat. A Custom ilyen fájljai külön jelöltek.
- `KINCSTARTO_EXPORT_MANIFEST.json`: schema, profil, UTC idő, lokális branch és teljes HEAD, dirty jelző, nem ignorált untracked fájlok száma, exportált fájlok mérete, SHA-256 és tracked jelző, valamint Base profilból kihagyott állományok útvonala, oka és mérete. Nem listázza a biztonsági okból kizárt fájlokat. A hash a ZIP tényleges tartalmára vonatkozik. A manifest nem overlay-fájl, nem kell a repóba kibontani.
- A script újranyitja a ZIP-et, és ellenőrzi a csomagolt fájlok számát, méretét és SHA-256-ját. Stabil checkoutból futtasd, párhuzamos szerkesztés nélkül. A hash-lista nem digitális aláírás, és nem bizonyít teljes Git-faazonosságot (pl. line ending, Custom vagy diagnosztikai export esetén).
- A `-Destination` opcionális; abszolút vagy repórelatív `.zip` útvonal, létező szülőmappával.
- Megosztás előtt nézd át a csomagot; a fájlnév-alapú kizárás nem helyettesíti az adatvédelmi ellenőrzést.

## Exporter regresszió (izolált tesztrepó)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-create-main-zip.ps1
```

A teszt ideiglenes Git-repóban ellenőrzi a Base/Full/Custom profilokat, a fájlhash-eket, az érzékeny útvonalak kizárását, a ZIP cseréjét és a dirty-state kaput. Nem ír a valós munkaterületre, nem pushol, nem használ npm-et.
