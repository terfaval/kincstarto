# Yasuragi EQ01 — közös, szűkített eszköz-authoring (2026-11-29)

Állapot: forráskód-javaslat, helyi ellenőrzésre. A friss, felhasználó által feltöltött `kincstarto-main.zip` alapján készült. Nem írta át az élő ászanatárat vagy bármely mentett gyakorlást.

## Szerkesztői döntés

Az új authoring nyolc eszközt használhat. Elsőként az alapeszközök közül választunk, de eszköz nélkül is lehet teljes értékű a gyakorlás. Az eszközök nem kötelező felszereléslistát alkotnak.

- Alap: `jógaszőnyeg`, `jóga tégla`, `takaró`, `párna`, `heveder`, `szék`.
- Célzott: `hengerpárna`, `habhenger`. Csak ha a tervezett gyakorlat célja indokolja. A két henger fizikailag és funkcionálisan különböző.
- Korábbi technikai kulcsok: `fal`, `ék`, `törölköző`, `csuklótámasz`. Olvashatók maradnak a korábbi mentések és az ászanafelülvizsgálat miatt, de új authoringban ne válasszuk őket.
- A fal környezeti segítség: stabil, szabad falat a T/M vagy a póz `modifications` szövegében említsünk. A falat ténylegesen igénylő mozgásnál ne hallgassuk el ezt az előkészületet. Nem kell hozzá új eszközkártya.
- Törölköző: csak megfelelő funkcióban lehet takaróhelyettesítő; tapadásra a megfelelő csúszásgátló felületet kérjük. Az ék, csuklótámasz, térdalátét, szemtakaró nem alapajánlás. Semmilyen régi funkciót ne töröljünk vagy helyettesítsünk mechanikusan.

## EQ01 határa

`src/lib/yogiPropCatalog.ts` a közös szótár. `ALLOWED_PROPS` a visszafelé kompatibilis technikai kulcskészlet (12), `AUTHORING_PROPS` az új authoring szűkített választéka (8). `buildEquipmentAuthoringPolicy()` a kit metaadata. Az explicit bolster/hengerpárna most önálló kulcsra normalizálódik. Az ékhez szóhatáros felismerés kell, így a „kezek” szórész nem nyeli el a téglát. A bizonytalan korábbi henger/párna megnevezést nem állítjuk automatikusan biztos bolsterre. A meglévő `habhenger` kulcs önmagában nem bizonyítja, hogy a nyers adat tényleg foam rollerre gondolt.

A v2 Authoring Kit (a meglévő `/api/admin/yasuragi/authoring-kit/v2` endpoint) és az ászana Startup (`/api/admin/yasuragi/asanas/authoring`) azonos `equipmentPolicy` objektumot exportál. Az additív v2 `equipmentHints` a használható katalóguskulcsokat, elkülönített régi kulcsokat és a meglévő módosítási szövegeket adja át, szerkesztői támpontként. A kit gyökérszintű `equipmentKeys` listája a régi validátor kompatibilitása miatt továbbra is az összes elfogadott kulcs. Nem szabad azonosítani az új ajánlási listával.

A v2 vizuális szerkesztő E-mezője az új kulcsokból választ, két csoportban. Meglévő régi vagy ismeretlen értéke külön opcióként megőrizhető, nem választható új üres sorban. A v2 GPT-import előellenőrzés `LEGACY_EQUIPMENT` figyelmeztetést ad, nem strukturális hibát. A v2 előellenőrzésben az új ászanajavaslatokra és az ászana Result előnézetében az újonnan felvett kulcsokra is van figyelmeztetés. Szándékosan nincs új hard reject a régi Result/gyakorlás formátumokra: a korábban elkészült JSON-ok felülvizsgálhatók maradnak. A közvetlen AI pózdraft JSON-sémája és promptja már az új nyolc kulcsra szűkül.

`YasuragiEquipmentImage` felismeri az önálló hengerpárnát és használja a meglévő `/yogi/props/hengerparna.png` fájlnévkonvenciót; hiányzó PNG-nél külön semleges SVG-fallback áll rendelkezésre. A Base ZIP nem tartalmazza a `public/yogi` asseteket, ezért az EQ01 nem töröl, nem cserél és nem csomagol képet. A fal és ék korábbi illusztrációja régi rekordban továbbra is megjelenhet.

A v1 authoring és a mentett v1/v2 szerződések változatlanok. Nem jön létre új props JSON-séma, mennyiségi mező, felhasználói készletprofil, kötelező/opcionális gépi státusz, runtime eszközágválasztó vagy automatikus migration.

## Authoring útmutató (a két skill későbbi szinkronizálásához)

Mindig a frissen exportált kit `equipmentPolicy.authoringKeys` listája az új authoring kulcsforrása. `preferredKeys` az első kör, `targetedKeys` csak tényleges cél esetén, `legacyKeys` és `unclassifiedKeys` nem választhatók újként. `equipmentHints.catalogKeys` nem követelménylista; a `legacyKeys` ellenőrzendő történeti adat. A póz `modifications` és a mozdulat célja alapján dönts. A kit `acceptedKeys` és a v2 `equipmentKeys` nem szerkesztői ajánlás.

- Ászana `props`: csak ténylegesen hasznos lehetőségek. Darabszám, tájolás, vastagság, elhelyezés, funkció a `modifications` szövegében. A fal a módosítás szövege, nem props.
- Gyakorlás `catalogue.equipmentKeys`: a ténylegesen használt, elérhető útvonalakon előforduló új eszközkulcsok egyedi összesítése. Nem a szereplő pózok listáinak uniója. Kötelező eszköz előkészítése a belépési választás vagy első T útmutatás része; opcionális eszköz ne legyen rejtett feltétele a default útvonalnak.
- `guidance.equipment`: `{catalogKey, tip}`. Példa `catalogKey: "jóga tégla"`, `tip: "Ha szükséged van rá, egy-egy stabil téglát helyezz a tenyerek alá; válassz olyan magasságot, amelynél nem kell erőltetned a mozdulatot."`. A mennyiség és változat a tippben van, nem új mezőben.
- Falas egyensúlyi segítség: T/M szövegben például „Ha bizonytalan az egyensúlyod, támaszd meg finoman a tenyered a stabil falon.”; nem E-tipp és nem felszereléskulcs.
- Új alapértelmezett gyakorlatra lehetőség szerint legyen biztonságos, alacsony eszközigényű útvonal. Ha eszköz nélkül nem ugyanaz a mozdulat végezhető biztonságosan, ne ígérj eszköz nélküli alternatívát.

Ez a dokumentum nem a telepített skill módosítása. A skill-csomagok explicit frissítése az EQ01 helyi ellenőrzése és friss kit exportja után célszerű; ne rögzítsünk külön, később eltérő aktív kulcslistát a skillekben.

## Ellenőrzés és következő lépés

- Célzott, függőségmentes Node-tesztek a `scripts/test-yasuragi-equipment-policy.mjs` állományban. Regressziós ellenőrzések: Y1a, U01, U07b, U07c, UI04b, UX04a, UX05a.
- Helyben Node 22.15+ (strip types), TypeScript `npx.cmd tsc --noEmit`, Next `npm.cmd run build`. A Base ZIP nem tartalmaz telepített függőségeket, ezért a typecheck/build operátori ellenőrzés.
- Admin: exportáld a két friss kitet; ellenőrizd azonos policy-t és a 8/12 különbséget. A vizuális editorban adj hozzá üres E-sort, ellenőrizd a nyolc választást és régi kulcs megőrzését. Import-előnézetben tesztelj egy régi fal/ék kulcsot, majd egy új hengerpárna kulcsot; nem szükséges menteni. Nézd meg a legfeljebb 420 px mobil elrendezést is.
- Következő külön kör: aktuális admin ászana Startup felülvizsgálata, pózonkénti `props` és `modifications` korrekciójavaslat, különösen a korábbi henger/ék/törölköző/fal használatok. Csak az ellenőrzött Result kerüljön az admin átvételi folyamatba. Nincs tömeges automatikus csere vagy Blob-migráció.
