# KCL-02 – Hibrid tartalmi munkatér

## T03-F01 – A törlési jóváhagyás felhasználása

A felület minden törlési kérés indításakor érvényteleníti az előnézetet és a két jóváhagyást, miközben az elindított kérés az eredetileg jóváhagyott SHA-t használja. Új próbához sikeres, friss leltár, új előnézet és új jóváhagyások szükségesek; a sikertelen vagy hiányos leltárválasz nem oldja fel a kaput. Az új előnézet sem örökli a korábbi jóváhagyást. A párhuzamos felületi kérések kizártak; az utolsó visszaigazolt nyugta megmarad. A szerveroldali törlési és archiválási szerződés változatlan.

A `scripts/qa/kcl02-cleanup-panel.test.mjs` a tényleges TSX eseménykezelőket izolált, szimulált HTTP-válaszokkal ellenőrzi. Ez nem helyettesíti a desktop/420 px böngészős QA-t, a teljes TypeScript/build ellenőrzést vagy a külön jóváhagyott online pilotot.

## T03 helyi implementációs ellenőrzőpont – 2026-12-15

Az átvett T02 tételek a helyi Kiadáskezelőből archiválhatók a külön konfigurált `KCL02_YASURAGI_ARCHIVE_DIR` külső könyvtárba. A célzott, immutable `kcl.cloud-archive.v1` rekord a natív helyi tervezet és a T02 receipt eredeti bájtjait, az eredeti felhőforrás bájtjait, valamint eltérő helyi nyers bájtoknál a teljes eredeti T02 csomagot őrzi. A könyvtár nem lehet a repó vagy a munkatár része, és nem lehet átirányított útvonal. A helyi Yasuragi lock, a meglévő `fileWorkspace` create/readback hash-kapu és az archívum tartalmi újraellenőrzése védi a műveletet. Megszakított create után csak igazoltan teljes, egyező archívum fogadható el; sérült vagy hiányzó példány nem ad bizonylatot.

A letölthető `kcl.cloud-cleanup-proof.v1` rögzíti a pontos `draftId`/KCL-02 pathname párost, az eredeti nyers és natív script hash-t, a helyi draft azonosítóját és readback hash-ét, a T02 receipt és az archívum SHA-256 lenyomatát, az archiválási időt és a manifestlenyomatot. Nem tartalmaz tokent vagy helyi gépi útvonalat. A forrás és a helyi nyers hash jogszerűen eltérhet azonos scriptnél; ekkor az archivált eredeti csomag kötelező. A bizonylat hash-e integritási ellenőrzés, **nem** aláírás vagy független bizonyíték egy távoli gépen őrzött mentésre. A tulajdonosnak a külön helyi archívum megőrzését az online ürítéskor megerősítenie kell.

Az online Kiadáskezelő `GET ?cleanup=inventory` művelete csak a `kcl02/yasuragi/practice-v2-drafts/v1/` prefixet méri; legfeljebb 2000 objektumot vizsgál, húszas oldalakban jeleníti meg a tételeket, és a lapozókurzort a teljes mért leltárhoz köti. A darab- és bájtösszeg pillanatnyi prefixhasználat, nem a Vercel havi számlázott tárhelye. A szerveroldali pilotérték 64 tervezet és 32 MiB; a pozitív egész `KCL02_YASURAGI_MAX_DRAFTS` és `KCL02_YASURAGI_MAX_BYTES` értékekkel módosítható. Mentés előtt a teljes leltár és az új objektum bájtmérete ellenőrzött. Ez **nem atomi hard quota**: párhuzamos serverless mentések a leltár és a `put` között versenyezhetnek. A meglévő tervezetek olvasása, exportja és ürítése a limitnél is elérhető.

Az online `POST ?cleanup=preview|delete` legfeljebb három, szigorúan ellenőrzött bizonylatot fogad. A privát store izolációját újra ellenőrzi; a friss, cache nélküli `get()` a bájtokat és az ETaget egy válaszban adja. A `head()` előtte és utána egyező pathname, ETag és méret ellenőrzést ad. A jóváhagyott előnézet SHA-ja a bizonylatokat, a teljes leltárrevíziót, a pontos forrásokat és az ETag-feltételeket köti össze. A törlés előtt ugyanez újraszámolódik. Csak egyenkénti `del(pathname, { ifMatch: etag })` hívás használható, utána friss privát readback történik. Az ETag-szerződés a telepített `@vercel/blob` SDK-ban igazolt; a `BlobPreconditionFailedError` megtartott, megváltozott tételként jelenik meg. A pilot natív tervezetei önálló objektumok; tartós draft–draft hivatkozás nincs a modellben. Aktív böngészőfület az ürítés nem tud felderíteni, ezért az online tulajdonosi jóváhagyás kifejezett.

A törlési eredmények: visszaigazolt törlés, már hiányzó objektum, megváltozott és megtartott objektum, blokkolt tétel, bizonytalan readback. Részleges eredménynél letölthető `kcl.cloud-cleanup-result.v1` nyugta készül; nem keletkezik növekvő Blob-journal és nincs automatikus ismétlés. Friss leltár és új előnézet szükséges minden új próbához. Az ürítés nem igényel KCL-01 publikációt. A valódi Blob/online telefonos próba, push, deploy és éles bekapcsolás külön tulajdonosi döntés.

## T02 helyi implementációs ellenőrzőpont – 2026-12-15

A T02 átadási csomag formátuma `kcl.cloud-transfer.v1`. Az online, adminhoz kötött meglévő v2 API `GET ?transfer=1&limit=1..3&cursor=...` művelete kizárólag a `kcl02/yasuragi/practice-v2-drafts/v1/` prefixet leltározza. Egyetlen JSON-fájl készül oldalanként, legfeljebb 3 MiB méretben. A lapozókurzor a teljes felhőazonosító-lista SHA-256 lenyomatához kötött; változó lista esetén az export újraindítandó. A csomag elkészítése nem ír Blobba.

A csomag manifestje rögzíti a formátumot, exportazonosítót és időt, a kötött `yasuragi` modult és `practice-v2-draft` objektumtípust, az oldalkurzorokat és a `manifestSha256` lenyomatot. Tételenként szerepel a stabil `draftId`, az engedélyezett pontos `blobPathname`, az **eredeti Blob-bájtokat** hordozó kanonikus Base64, az eredeti bájthossz és `sourceSha256`, külön a natív `scriptSha256`, a `practiceId`, `version`, valamint a kötelező/opcionális ászana- és eszközkulcsok. A script hash továbbra is a natív `JSON.stringify(script)` értékre vonatkozik. A forrásrevízió a nyers bájthash; explicit korábbi szerzői alaprevízió és szolgáltatói ETag nincs, ilyen adatot nem állítunk elő. A manifest hash integritásellenőrzés, **nem** független felhőeredet-hitelesítés.

A helyi Kiadáskezelő ugyanennek a v2 API-nak `POST ?transfer=preview|commit` műveletét használja. A `requireAdmin(request)` origin-kapu, a 3 MiB-os teljes kéréskorlát, a szigorú séma, Base64/UTF-8 és bájthash, majd a natív v2 validator előzi meg az értékelést. Az aktuális helyi ászana- és eszközkatalógus, képbájtok, helyi tervezetek és a kiadott practiceId-k határozzák meg a tételállapotot. Az előnézet csak olvas; a közös Yasuragi snapshot-lock átmeneti lockfájlján kívül nem ír tartalmat. A commit kifejezett tulajdonosi jelzőt és az aktuális előnézet SHA-ját igényli, majd ugyanazon lock alatt újraértékel. Ütköző vagy hiányos tételek kimaradnak; a többi tétel pontos eredménnyel tér vissza.

Új átvétel determinisztikus helyi tervezetazonosítója az eredeti `draftId`. A natív rekord eredeti bájtjai kerülnek a meglévő `yasuragi/practice-v2-drafts/` névtérbe, változatlan sémával és readbackkel. Azonos script már meglévő helyi tervezet esetén nincs második mentés. A receipt a külső munkatár `kcl02/yasuragi/transfers/v1/<draftId>` kulcsán tárolódik, és az első elfogadott csomag `packageSha256`/`exportId` értékét, pontos Blob-pathname-jét, eredeti nyers és natív script hash-ét, helyi tervezetazonosítóját, helyi readback hash-ét, állapotát és idejét köti össze. A mentés és a receipt közötti megszakítás után a determinisztikus helyi rekord új előnézettel egyeztethető; bizonytalan readback esetén nincs vak ismétlés.

A receipt a T03 számára ellenőrzési adat, nem törlési felhatalmazás. A T03-nak az eredeti felhőobjektumot közvetlenül, újra kell ellenőriznie, és a helyi mentést, szükséges backupot, valamint a kiadás állapotát külön kell igazolnia. A T02 nem töröl Blob-objektumot, nem ír Gitbe, nem fogad el tartalmat és nem publikál. A valódi online/Blob próba külön engedélyezett szegmens marad.

## T01-P02 helyi implementációs ellenőrzőpont – 2026-12-15

Az online Yasuragi v2 pilot csak `KCL_YASURAGI_REPO_READ=1` és `KCL02_YASURAGI_CLOUD_DRAFTS=1` mellett érhető el. A kapcsoló alapból kikapcsolt. A meglévő `YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN` privát tároló új objektumai kizárólag a `kcl02/yasuragi/practice-v2-drafts/v1/` prefixre kerülnek; a helyi és legacy prefix változatlan. Az izolációs ellenőrzés a publikus/kiadási és más modulok látható tárolótokenjeit ütközés esetén elutasítja. Új tároló nem indokolt, ha a telepítésben ez a token ténylegesen külön privát tárolóra mutat.

A pilot Authoring Kit a repo által ellenőrzött, kiadott és képpel rendelkező ászanákat, valamint az aktuális beépített authoring eszközkulcsokat adja. A külön privát pózcsaládregiszter és a helyi eszközkatalógus nem igazolt online forrás, ezért az online kit nem kínál családjavaslatot vagy helyi eszközrekordot. Új pózjavaslat, borító, szerzői projekt, vizuális szerkesztés, legacy jóváhagyás és publikáció az online pilotból nem írható. Az előellenőrzés és a mentés újra vizsgálja a függőségeket; a mentés után a privát Blob readback és SHA ellenőrzés kötelező. Bizonytalan kimenetnél nincs automatikus ismétlés.

Az izolált tesztek és a helyi build nem igazolják a telefonos böngészőélményt, a tényleges Vercel-telepítés token- és fájlhozzáférését vagy valódi Blob-adatok állapotát. Éles kapcsoló, push és deploy külön tulajdonosi jóváhagyás. A T02 átadási szerződés és a T03 ürítés továbbra is nyitott.

## Cél és állapot

2026-12-15, DESIGN és első korlátozott PATCH pilot (`KCL02-T01-P01`), a `46cf8526a18cce711da06ef0e983058d1a58a6db` Base alapján. Tulajdonosi cél: telefonos tartalomkészítés és privát próba, gépről átvétel, helyi gondozás és a KCL-01 szerinti kiadás; a felhőben csak ideiglenesen szükséges állományok maradjanak. Ez nem igazolt éles implementáció és nem forrásváltási engedély. A részletes átvételi és törlési szerződés a későbbi ticketben ellenőrizendő.

## Megőrzendő határok

- A publikus `repo` olvasás, a helyi munkatár és a meglévő release-tranzakció változatlan. Az online szerkesztés nem kapcsolja be a production local módot, nem ír a Gitbe, nem publikál.
- A felhőműhely csak adminisztrátori, privát, `no-store` útvonalakon működhet; a kiadott nézet nem olvashat tervezetet. Személyes aktivitás és régi Blob-állomány nem része az új ürítési hatókörnek.
- Nincs teljes katalógusduplikáció. Elsőként csak új Yasuragi v2 gyakorlások a kiadott ászanák és rendelkezésre álló eszközök felhasználásával; új pózok/képek, borítók, módosítások és a többi tér későbbi lépés.
- A `practice-v2-draft-store.ts` ma már külön helyi és privát Blob ágat tartalmaz. A `yogiKnowledgeStore.ts` repo módban a kiadott pózokat olvassa és tiltja a pózmentést. A `kclYasuragiAuthoring.ts` kötött Startup feladata helyi, a natív v2 kit külön admin exporttal elérhető. A `kclYasuragiAcceptance.ts` és a Kiadáskezelő helyi elfogadása nem kerülhető meg.
- A 52 nem követett párhuzamos fájl, a Yasuragi BAM/egyéb folyamatban lévő fejlesztés, Tamayura, Shiori és Kaori külön szegmens. Nem vezetünk be párhuzamos gyakorlásmodellt, új függőséget vagy szolgáltatást.

## T01 – Korlátozott átjáró és telefonos próba

P01: a meglévő, hitelesített v2 tervezet-GET útvonal `draft=<id>&download=1` kérésre a validált, hash-ellenőrzött natív `yasuragi.practice.v2` scriptet adja letölthető JSON-ként, a 500 000 UTF-8 bájtos meglévő Műhely-importkorláton belül. A kiadási és szerzői metaadatok nem kerülnek a fájlba; a fájl a meglévő előellenőrzés és új privát verzió mentése útján importálható. Nem automatikus átvétel, nincs átvételi igazolás, nem jogosít Blob-törlésre. Nem másol képbájtokat, nem old fel függőségeket, nem ment és nem változtat tárolási módot. Később is hasznos önálló szerzői exportként. A patch nem hoz létre új Vercel funkciót: a meglévő route-on belül marad.

P01 elfogadás: meglévő privát helyi tervezet megnyitása, JSON letöltés, megnyitás/előellenőrzés az importképernyőn, változatlan gyakorlásazonosság, ékezetek és SHA; hitelesítés nélküli GET 401; hibás azonosító 400; nem létező 404; túlméretezés 413; a letöltés nem változtatja a tervezetlistát. Desktop és <=420 px mobil nézet. A tényleges Windows QA és böngészős elfogadás függőben; a Base nem tartalmaz munkatárat vagy telepített függőségeket.

P02: ellenőrizni a jelenlegi online admin kit/import/privát lejátszás útvonalát valós, csak kiadott függőségeket használó tervezettel. A repo-mód és az online szerzői tárolás külön döntés. A család- és eszközforrásokat, privát store izolációt, projektírásokat, valamint a Hobby funkciókeretet ellenőrizni. Új felhőműhely-objektumok elkülönített, verziózott prefix alatt; legacy állományok nem válnak automatikusan átvehetővé vagy törölhetővé. Sem a legacy publikáció, sem a nyers pózkatalógus írása nem nyitható meg. Ha korábban mentett online tervezetek vannak, külön leltár és tulajdonosi döntés.

## T02 – Ellenőrzött átvétel a helyi Kiadáskezelőben

A böngészőből letölthető manifestes csomag az első biztonságos átviteli irány. Egyetlen kötegelt export/átvétel; ne kelljen minden tételt külön importálni. Közvetlen letöltés később csak igazolt, szűk jogosultságú szerveroldali kapcsolat révén (nincs admin cookie vagy Blob-token másolása kliensbe, nincs tetszőleges hálózati URL).

Az átviteli szerződés rögzítse a modul és objektumtípus, stabil objektumazonosító, forrásrevízió, kiindulási tartalomrevízió, bájthossz, SHA-256, szükséges függőségek és az eredeti Blob-objektum pontos azonosságát. Méret- és darabkorlát, allowlist, szigorú séma, nincs tetszőleges lokális útvonal. A helyi fogadó adapter a natív validációt és írási határt használja; nem ír közvetlenül elfogadási vagy release-receipt fájlt. Az előnézet olvasás, a jóváhagyott átvétel külön írás. Új tétel → natív tervezet; egyező már átvett tétel → idempotens; eltérő revízió → ütközés, kézi döntés, nem felülírás. A receipt az ellenőrzött helyi olvasással és a forrásazonossággal legyen összekötve. A forrásból érkező állapot nem fogadható el tulajdonosi döntésként. Változó helyi függőség esetén új előellenőrzés.

## T03 – Felhőtárhely korlátozása és ürítése

Csak az elkülönített KCL-02 ideiglenes objektumokra vonatkozhat. Állapotok: felhőben / átvételre vár / ütközés / helyben visszaigazolt / törlésre jogosult / törölt vagy törlés bizonytalan. Átvétel után az állomány addig marad, amíg azonos tartalmú helyi readback és szükség szerint független backup, illetve kiadott állomány esetén a megfelelő kiadás és éles readback igazolt. Az el nem fogadott, de biztonságosan archivált tervezetek külön tulajdonosi jóváhagyással üríthetők; nem kell őket kiadni. A törlés előtt újra ellenőrizni az eredeti objektum változatlan azonosságát és a még szükséges hivatkozásokat. Részleges hiba, frissítés vagy bizonytalan állapot esetén megtartás, újraolvasás, nincs vak ismétlés. Nincs prefix-szintű tömegtörlés, nincs TTL-alapú adatvesztés, nincs automatikus legacy cleanup. A limit és a kvótajelzés a mért használatra épüljön; a limit elérésekor az új mentés álljon meg, ne a meglévő tervezetek törlődjenek.

## T04 – További terek

A működő Yasuragi pilot után Shiori (könyv/borító), Kaori (tea/profil), majd Tamayura a saját aktuális szerzői szerződése szerint. Közös beérkezési/átvételi és ürítési mechanizmus, de natív modulvalidátorok, nem új univerzális tartalmi séma. A KCL-01 előtti Blob-adatokat külön, csak leltár, igazolt mentés és referenciaellenőrzés után szabad rendezni.

## Sikerfeltétel

Telefonról készített valós, privát gyakorlás lejátszható; a számítógépen ellenőrzötten átvehető, elfogadható, a jelenlegi Kiadáskezelővel kiadható; az éles katalógusban megjelenik; csak a megfelelő, már szükségtelenné vált ideiglenes Blob-objektumok távolíthatók el. A KCL-02 nem zárható pusztán az exportgomb alapján. Push/deploy, tartalmi elfogadás, tényleges átvétel és törlés külön tulajdonosi döntések.
