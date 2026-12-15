# KCL-02 – Hibrid tartalmi munkatér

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
