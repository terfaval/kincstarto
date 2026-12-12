# KCL-01 helyi munkamód – részleges üzemeltetési jegyzet

## Állandó helyi indítás, első kiadás előtt

Az ellenőrzött helyi munkatár `%USERPROFILE%\Kincstarto-muhely`, a fix port 3000. A repóból indítsd, nincs újabb import vagy letöltött segédszkript:

```powershell
Set-Location C:\kincstarto
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-kcl-local.ps1 -Check
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-kcl-local.ps1
```

A kiadási Git-művelet alapból zárt. A `-EnableRelease` csak külön tulajdonosi jóváhagyás után, pontos `KCL_RELEASE_APPROVED_REMOTE` és `KCL_RELEASE_APPROVED_BRANCH` konfigurációval használható; ez sem hajt végre automatikus commitot vagy push-t. A 2026-12-12-i, 79 fájlos hash-ellenőrzött munkatármentés `%USERPROFILE%\Kincstarto-adatmentes\kcl-preclose-2026-12-12` alatt van. Az eredeti Blob-mentés `PARTIAL` besorolású, nem teljes migrációs bizonyíték. A pontos első adatátvételi tervet a tulajdonos jóváhagyta, és az aláírt nyugtát külön ellenőriztük. A publikus forrásváltás továbbra is külön kapu.

## Első adatátvételi jóváhagyás: részleges mentés és helyi állomány

**Állapot, 2026-12-12:** a tulajdonos az alábbi pontos tervet jóváhagyta. Az `adoption/first-release.json` nyugta a meglévő munkatárban létrejött; külön runtime ellenőrzés az Ed25519-aláírást és a backup/report SHA-kat érvényesnek találta. Az alábbi jóváhagyó blokk történeti, ismételni nem kell. Új tartalmi írás, push, deploy vagy forrásváltás nem történt.

Későbbi natív szerkesztéshez nem kell új migráció vagy új Ed25519-aláírás. A műhelyek meglévő mentési, képellenőrzési és tulajdonosi elfogadási lépéseit kell használni; a kiadás előnézete mindig a pillanatnyi forrást és függőségeket ellenőrzi. Az önálló publikus Ászanatárba csak az `active` és `published` állapotú, ellenőrzött főképes ászanák kerülnek. A tervezetek a helyi munkatárban maradnak. A kiadási jelöltet minden új kódcommit és szerkesztői változás után frissen kell képezni.

Ez az út **külön tulajdonosi döntés** az ellenőrzött, de részleges Blob-mentés és a már meglévő helyi munkatár együttes elfogadásáról. Nem állít elő teljes operátori exportot, nem változtatja a `fixture` címkéket, nem importál újra és nem töröl korábbi v2 tervezetet. A száraz terv újrahash-eli az eredeti mentés 283 objektumát és a 79 fájlos munkatármentést; pontosan a jelenlegi 108 könyv, 88 ászana, 73 egyedi kép és üres borító/Kaori/aktív gyakorlás állapotára vonatkozik. Eltérő vagy azóta szerkesztett munkatárnál megáll; új backup és új tulajdonosi döntés kell.

```powershell
Set-Location C:\kincstarto
$env:NODE_ENV = 'development'
$env:KCL_LOCAL_MODE = '1'
$env:KCL_WORKSPACE_DIR = Join-Path $env:USERPROFILE 'Kincstarto-muhely'
$original = Join-Path $env:USERPROFILE 'Kincstarto-adatmentes\blob-2026-12-11T22-05-58-137Z-01344916'
$backup = Join-Path $env:USERPROFILE 'Kincstarto-adatmentes\kcl-preclose-2026-12-12'
$nodeArgs = @('--experimental-strip-types','--import','./scripts/qa/kaori-ts-import-hook.mjs','--experimental-loader','./scripts/qa/shiori-cover-test-loader.mjs')
node @nodeArgs .\scripts\kcl-owner-adoption.mjs inspect $env:KCL_WORKSPACE_DIR $original $backup
if ($LASTEXITCODE -ne 0) { throw 'Adoption inspection failed' }
```

A 2026-12-12-i ellenőrzött terv SHA-ja `2c24584ca26b7405c2a33bdcc8e3d2dd65d06aab43db6ed943111375c90fb98e`; az eredeti `REPORT.json` SHA-ja `7fd4fc205bffdc52ab891d31f7e50f403f6cad56d7d2a8fa262fd65f45d64ee7`, a workspace-backup manifest SHA-ja `ed8f3d18dcdd33c055f5207403bc7a260a064fe6e59801a37a8cbbb61d8bf9ea`. A teljes SHA-kat és az üres gyűjtemények állapotát a tulajdonosnak külön jóvá kell hagynia; az alábbi blokkot csak ezután szabad futtatni. A privát kulcs a repón kívül marad. Ugyanaz az Ed25519 kulcs használható, amelynek publikus párját a független operátor külön ellenőrizte; ha nincs ilyen, az operátor a migrációs útmutatóban leírt módon generáljon új kulcspárt.

```powershell
# Csak a pontos terv tulajdonosi jóváhagyása után:
$approvedSha = '2c24584ca26b7405c2a33bdcc8e3d2dd65d06aab43db6ed943111375c90fb98e'
$keyDir = Join-Path $env:USERPROFILE 'Kincstarto-adatmentes\adoption-keys'
$env:KCL_OWNER_ADOPTION_PUBLIC_KEY = Get-Content -LiteralPath (Join-Path $keyDir 'public.pem') -Raw
$env:KCL_OWNER_ADOPTION_ACK = "OWNER_APPROVED_$approvedSha"
node @nodeArgs .\scripts\kcl-owner-adoption.mjs approve $env:KCL_WORKSPACE_DIR $original $backup $approvedSha (Join-Path $keyDir 'private.pem')
if ($LASTEXITCODE -ne 0) { throw 'Adoption approval failed; inspect before retry' }
$env:KCL_OWNER_ADOPTION_REPORT_SHA = '7fd4fc205bffdc52ab891d31f7e50f403f6cad56d7d2a8fa262fd65f45d64ee7'
$env:KCL_OWNER_ADOPTION_BACKUP_SHA = 'ed8f3d18dcdd33c055f5207403bc7a260a064fe6e59801a37a8cbbb61d8bf9ea'
```

A külön aláírt nyugta `adoption/first-release.json` alatt jött létre a privát munkatárban. Az aláírt terv az induló, részleges mentéshez kötött állapotot bizonyítja; a későbbi natív CAS-szerkesztések és kifejezett tulajdonosi elfogadások után a kiadási előnézet az aktuális függőségeket újra ellenőrzi. Az üres Kaori és aktív gyakorlás szabályos első indulás. A valódi kiadási jelölt, a Git push, a deploy és az online repo-olvasás bekapcsolása ezután is külön jóváhagyás és ellenőrzés tárgya.

## Első online kiadás sorrendje — külön jóváhagyási kapukkal

1. A fenti tulajdonosi átvételi nyugta után ellenőrizd a Kiadáskezelőben a három modul pontos előnézetét. A 108 Shiori könyv, az önálló 88 ászana/73 kép, valamint az üres Kaori és gyakorláskatalógus a várt első kiadás. A 18 tervezet státusza megmarad. Ellenőrizd az új `/yasuragi/asanas` publikus olvasót is izolált repo-fixture-ben; éles tartalomfájl még nincs a checkoutban.
2. A helyi fejlesztői commitok külön kódkiadást alkotnak. A termékbeli Git push **pontosan egy** kimenő tartalomcommitot fogad el; a jelenleg felgyűlt kódcommitokat ezért a külön engedélyezett kód-push és remote readback után kell lezárni, a publikus tartalom jelöltjét csak ezután szabad befagyasztani. Kód-deploy először a `KCL_*_REPO_READ` kapcsolók nélkül; éles adatforrásváltás nincs ebben a lépésben.
3. Az első tartalmi jelölt előtt ellenőrizd az üres indexet és munkafát, a pontos `data/content/{shiori,kaori,yasuragi}` és `public/content/{shiori,yasuragi}` fájlallowlistet, a három modul nyugtáját és a Git remote/branch/HEAD egyezését. A helyi alkalmazást csak külön engedély után indítsd `-EnableRelease` módban; a Kiadáskezelő befagyasztás, commit és push gombjai külön megerősítést kérnek. A tényleges push előtt újabb konkrét tulajdonosi jóváhagyás szükséges.
4. A tartalmi commit remote readback és deploy után ellenőrizd a konzisztens repo-katalógust, képeket és a publikus `/yasuragi/asanas` olvasót. Csak ezután, külön engedéllyel állítsd át a Shiori/Kaori/Yasuragi repo-olvasási kapcsolókat. Ellenőrizd a kijelentkezett és hitelesített HTTP-útvonalakat, valamint az instrumentált zero-Blob próbát.
5. Hiba esetén állítsd meg a forrásváltást. Már pusholt, konzisztens tartalomnál a Kiadáskezelő forward rollbackje új commitot készít a korábbi igazolt bájtokból; bizonytalan push-nál előbb `reconcile`. A privát munkatár külön, 79 fájlos mentésből új célkönyvtárba állítható vissza, és az eredeti Blob-fájlok megmaradnak.

A személyes `data/body/activity-logs.json` már a történeti Git-előzményben szerepel; a lezárási checkpoint a **jelenlegi** Git-fából kiveszi, miközben a helyi példányt megtartja. A korábbi history ettől nem törlődik. A személyes olvasási állapot és aktivitásadatok nem kerülnek új tartalmi projekcióba.

Állapot: fejlesztés alatt. Az éles leltárból történő átvétel, hárommodulos kiadás és forrásváltás nincs végrehajtva. A mérföldkövek pontos állapota a [KCL01_IMPLEMENTATION_LOG.md](./KCL01_IMPLEMENTATION_LOG.md) fájlban van.

**C04/A – szerver életciklus-regresszió (helyi ellenőrzés szükséges).** A teszt-only futtató külön loopback portot használ, határidővel olvassa a választestet, Windows alatt a launcher PID teljes fáját állítja le, POSIX alatt a külön process groupot. Megvárja a launcher bezárását és ellenőrzi a port felszabadulását. A port ellenőrzés nem általános, minden leszármazottra kiterjedő OS-processzleltár; a Windows-ágat helyben kell igazolni. Leállítási hiba esetén ne töröld kézzel a tesztmunkatárat futó szerver alól, és ne állíts le más folyamatot név vagy port alapján. A repo/local/gradual próbák csak a tesztgyermek környezetében adnak dummy tokeneket; a preload az instrumentált fetch/undici utat ellenőrzi. Az eredeti checkoutban futó üres állapotú próbákhoz a korábban ellenőrzött build kell, a local próba a checkout `.next/dev` gyorsítótárát használja. Állítsd le előtte az emberi/Codex dev szervert. Pozitív repo tartalomhoz a következő szelet külön ideiglenes projektkönyvtárat használ; ide most még nem kerül valódi tartalom.

```powershell
node --test scripts/qa/kcl-http-fixture.test.mjs
node --experimental-strip-types --test --test-concurrency=1 scripts/qa/kcl-blob-zero-http.test.mjs
```

A két parancsot két egymást követő körben futtasd, minden hiba után állj meg. A patch nem igényel új TypeScript/build futtatást, mert csak MJS tesztet és dokumentációt változtat; ha nincs az alkalmazáskóddal egyező korábbi sikeres build, előbb ellenőrzött, tokenmentes build szükséges. A C04 pozitív tartalom-mátrix továbbra is OPEN_CODE.

C04 izolált zero-Blob részpróba: `node --experimental-strip-types --test scripts/qa/kcl-blob-zero-http.test.mjs`. A test-only preload az `@vercel/blob` `undici.fetch` útját pozitív kontrollal ellenőrzi, és a repo/local HTTP-kérések alatt számlál. Dummy tokeneket használ; éles Blob-hívást a preload blokkol. A teljes gradual és pozitív repo tartalompróba még nyitott.

A gradual mód üres v1 fixture-listáját a próba egy külön loopback API-val ellenőrzi (`VERCEL_BLOB_API_URL` csak a tesztfolyamatban). A `list` út ténylegesen meghívódik, külső hálózat nem. A pozitív v1/v2 tartalom- és lejátszási fixture továbbra is nyitott.

**Aktuális C02 operátori exportút:** a natív Shiori/Kaori/Yasuragi read-only provider, az új bundle-exportáló és a külön Ed25519 auditor technikai műveletsora a [KCL01_MIGRATION_OPERATOR.md](./KCL01_MIGRATION_OPERATOR.md) útmutatóban található. Az exportáló nem futott éles forráson. A fixture, a száraz terv és az import önmagában nem jelent kiadhatóságot; a Yasuragi pozitív C02/C kapu továbbra is operátori bizonyítékra vár. A korábbi, alábbi „exportáló hiányzik” megjegyzések történeti állapotot írnak le.

Az új Yasuragi teljes offline bundle formátuma `kcl.yasuragi.full-source.v1`: `{format, v1:{releases,expectedActiveIds}, v2:{drafts,accepted,expectedActiveIds,poses,equipment}, objectFiles}`. Az `objectFiles` az eredeti v1 képreferenciákat és a `v2:pose:<id>`, `v2:equipment:<SHA-256-eszközkulcs>`, `v2:cover:<assetId>` logikai kulcsokat a bundle könyvtárán belüli helyi képfájlokhoz rendeli. A `kcl-migration-inventory.mjs yasuragi ...` read-only exportja a teljes v1/v2 leltárt és függőségeket hash-eli; `operator-live` módban a meglévő Ed25519 evidence fájlt is ellenőrzi. Az inventory önmagában nem import vagy kiadási engedély. A korábbi `{releases,expectedActiveIds,imageFiles}` v1-only bundle továbbra is olvasható.

A teljes bundle operátori `inspect/import yasuragi` útja most az explicit receipt-SHA jóváhagyás, üres munkatár, backup és importnyugta mellett használható izolált környezetben. A signed eredeti source/evidence és képbájtok a `yasuragi/migration-base/` alá kerülnek, restart után újra ellenőrizhetők. A forrásbeli elfogadott gyakorlás trialként van kijelölve; önmagában nem válik helyi tartalmi elfogadássá. Friss teljes/mini tulajdonosi döntés után a v3 nyugta külön jelöli az importált forrást vagy a helyben létrehozott tartalmat. A fixture import nem kiadható, és az éles forrásazonosság-kapu nincs aktiválva.

A Yasuragi kiadási projekció a `KCL_YASURAGI_TRUSTED_SOURCE_ID` egyezését, az eredeti signed v1/v2 alapot, az importnyugtát, a pontos aktív ID-ket és minden aktuális v3 tulajdonosi nyugtát külön ellenőrzi. A `fixture`, `synthetic` és `test` jelölésű source identity egyező konfiguráció esetén is zárt. A pozitív technikai kiadási próba nincs igazolva; a korábbi negatív eredményekből ne következtess éles kiadhatóságra.

Az offline migrációs CLI-k hibás forrás vagy bizonyíték esetén szándékosan nem írják ki a parser és a natív validátor eredeti hibaüzenetét: az privát forrásrészletet tartalmazhat. Sikertelen `inspect`/`import` után a helyi forrásbundle-t, a jóváhagyott receipt SHA-t és az esetleges privát pending nyugtát külön ellenőrizd; stderr naplót ne tekints részletes leltárnak. A hárommodulos `records` export → száraz plan út és a signed import már megvan. A Yasuragi v2 teljes éles forrás- és acceptance-proveniencia még nyitott; fixture nyugta nem kiadható.

Az operátori import üres helyi modulcélt igényel. A Shiori `shiori/` és privát cover-studio névterét, a Kaori `kaori/`, a Yasuragi `yasuragi/` névterét rekurzívan ellenőrzi. Egy meglévő szerkesztői fájl vagy symlink a backup és az importnyugta előtt megállítja a műveletet; a korábbi munkát külön migrációs konfliktusként kell kezelni.

## Tartós kiadásjelölt és izolált Git-próba

2026-12-11 izolált C03 HTTP-próba: a védett `prepare-rollback` → `commit` → `push` útvonal fixture-repóban és bare remote-on pozitívan futott; az öt művelet hitelesítési, eredet- és megerősítési negatív mátrixa is átment. Ez nem igazol friss éles tartalom kiadását; a proveniencia-kapuk érvényesek. Célzott parancsok: `node --experimental-strip-types --test scripts/qa/kcl-release-http-gates.test.mjs` és a teljes TS/alias betöltővel `scripts/qa/kcl-release-http-transaction.test.mjs`.

- A hitelesített `/admin/kcl-release` előnézet továbbra is csak olvas; a külön **Jelölt befagyasztása** gomb a `POST /api/admin/kcl/release` útvonalon, az előnézet pontos SHA-jával és modulválasztásával a külső munkatár `releases/` névterébe ír. A `GET /api/admin/kcl/release?candidateSha=<sha>` restart után hash-ellenőrzötten olvassa vissza a journal állapotát. A jelölt SHA-ja alapján az oldalon a journal újra megnyitható.
- A Git-műveletek API-ja külön `/api/admin/kcl/release/transaction`. Csak helyi tartalommódban, `KCL_RELEASE_GIT_ENABLED=1`, valamint a pontos `KCL_RELEASE_APPROVED_REMOTE` és `KCL_RELEASE_APPROVED_BRANCH` egyezésekor érhető el. Az admin session, azonos eredetű kérés és műveletenkénti külön `X-KCL-Release-Confirmed` érték szükséges. A lehetséges műveletek: `commit`, `recover`, `push`, `reconcile`, `prepare-rollback`. Az aktuális checkoutban ezt a kapcsolót **ne kapcsold be**; éles push nincs engedélyezve. A teszt csak izolált fixture-repót és bare remote-ot használ.
- A `commit` csak a frozen jelölt pontos bájtjait stage-eli és új helyi tartalomcommitot készít. A `push` külön megerősítés és távoli readback; bizonytalan kimenetnél nincs automatikus ismétlés, csak `reconcile`. A `prepare-rollback` kizárólag pusholt, aktuális HEAD-ű kiadásból, kiválasztott modulokra készít új forward jelöltet; az editorial workspace megmarad. A Git-tranzakciók sem bizonyítanak deployt vagy éles adatforrásváltást.
- Ellenőrzés: `node --experimental-strip-types --import ./scripts/qa/kaori-ts-import-hook.mjs --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs --test scripts/qa/kcl-release-journal.test.mjs scripts/qa/kcl-release-transaction.test.mjs scripts/qa/kcl-release-api-boundary.test.mjs`; a HTTP negatív kapu `node --experimental-strip-types --test scripts/qa/kcl-release-http-gates.test.mjs`. A pozitív termékbeli HTTP-tranzakciós és telepített állapot próbája még nyitott.

## Helyi források és határok

- `KCL_LOCAL_MODE=1` és abszolút `KCL_WORKSPACE_DIR` együtt kell. A könyvtár a repón kívül legyen. A mód production környezetben zárt.
- A Shiori publikus szerkesztett katalógusa `shiori/library.json`, borítóregisztere és assetjei a külső munkatár `private/spirit/cover-studio/v1/` névterében vannak. Az admin API-k hitelesítést kérnek. A személyes olvasási állapot külön adatáram.
- A Kaori natív katalógusa `kaori/catalog.v1.json`; korábbi snapshotjai `kaori/backups/` alatt találhatók. A Yasuragi v2 immutábilis tervezetei `yasuragi/practice-v2-drafts/`, a helyi elfogadási nyugták `yasuragi/accepted-practices/`, a közös ászanatár `yasuragi/poses.json`, a helyi képek `yasuragi/images/` és `yasuragi/cover-proposals/` alatt tárolódnak. A normál helyi elfogadott v2 olvasás hitelesített és revízióellenőrzött; a valódi migráció és a teljes közös írási/snapshot-határ még nyitott.
- A Yasuragi kipróbálásra kijelölt v2 verzióinak technikai manifestje `yasuragi/accepted-v2.json` (történeti fájlnév). A hitelesített `/api/admin/kcl/yasuragi/accepted` és a meglévő v2 műhelygomb CAS-védetten módosítja. Ez nem tartalmi elfogadás. A közös natív helyi ászanakatalógus `yasuragi/poses.json`; CAS-védett adaptere a stabil ID-ket és a történeti `validated` státuszt őrzi. A hitelesített `/api/admin/kcl/yasuragi/inventory?practiceId=...` csak olvasható függőségi előnézetet ad, helyi képbájt-ellenőrzéssel. Távoli képek ellenőrzött átvétele és a tulajdonosi elfogadás külön kapu; a fixture nem jogosít kiadásra.
- A tartalmilag elfogadott gyakorlás nyugtája ettől külön, `yasuragi/accepted-practices/<practiceId>.json` alatt van. A meglévő v2 műhely a hitelesített `/api/admin/kcl/yasuragi/acceptance` útvonalon csak hibamentes natív leltár, teljes/mini privát kipróbálási nyilatkozat és kifejezett tulajdonosi döntés után menti. A nyugta a tervezet és tényleges ászana-/kép-/borítófüggőségek hash-eihez kötött; a kijelölés és a teljes katalógus revíziója külön CAS-kapu. A hitelesített helyi normál Yasuragi katalógus/adatlap/lejátszó az aktuális elfogadott változatot oldja fel, kijelentkezve nem. Fixture esetén a helyi elfogadás sem teszi kiadhatóvá a projekciót.
- A Yasuragi v2 publikus projekció memóriában készül: `data/content/yasuragi/catalog.json`, `data/content/yasuragi/v2/<practiceId>.json`, valamint hash-nevű ászana- és gyakorlásborító-képek a `public/content/yasuragi/` alatt. A külön v1 migrációs snapshotból natív v1 katalógus és rekordok is készülnek. `KCL_YASURAGI_REPO_READ=1` a v1/v2 repo-katalógust, adatlapot és natív lejátszót olvassa; `KCL_YASURAGI_GRADUAL_READ=1` az átmeneti legacy v1 + repo v2 olvasás. Egyik kapcsoló sincs aktiválva. A helyi és repo mód együttes használata tiltott; a fixture-projekció nem kiadható. A borító a helyi elfogadási snapshot része, a repo-olvasó a képbájt hashét ellenőrzi.
- A v1 migrációs tesztfixture teljes aktív ID- és képleltárt követel. Az opcionális `kcl.migration-evidence.v1` aláírt nyugta az Ed25519 audit-publikus kulcshoz (`KCL_MIGRATION_AUDIT_PUBLIC_KEY`), az eredeti export-, inventory- és asset-hashekhez kötött. Szintetikus fixture-nyugta ellenőrizhető, de nem kiadható; az inicializáló `verified-live` forrást csak megfelelő, független `operator-live` nyugtával fogad el. Régebbi, önmagában `verified-live` címkéjű munkatár olvasható kompatibilitás miatt, de a címke nem nyitja meg a Kiadáskezelő kapuját. A valós read-only auditor és a további modulok pozitív lánca még fejlesztendő; valódi exportot itt ne importálj.
- A Kaori helyi projekció a `data/content/kaori/catalog.json` publikus fájlt készíti elő. A `KCL_KAORI_REPO_READ=1` repo-olvasó kódút nincs aktiválva; a proveniencia elfogadási kapuja jelenleg zárt. Az éles leltár hiányában a fixture nem minősül kiadható állománynak.
- A hitelesített `/admin/kcl-release` csak olvasható kiadásjelölt-előnézet. P06: a tartalmi készültség külön jelenik meg a helyi Git-állapottól, a szerkesztői változatok és nem aktivált borítók kizárva. A kész teljes modulokhoz Git-bázist, forrásrevíziókat, jelöltazonosítót és pontos fájldiffet számít; repo-fájlt nem ír. A Kaori allowlist jelenleg csak `data/content/kaori/catalog.json`. A távoli és telepített állapot nem ellenőrzött.
- A C03 tartós jelölt alapja csak külön explicit szerveroldali műveletként használható: a pontos, újraellenőrzött modulprojekciók bájtjai `releases/objects/<sha>.bin`, jelöltmanifestje `releases/candidates/<candidateSha>.json` alatt maradnak a külső munkatárban. A jelenlegi `/admin/kcl-release` GET továbbra sem hívja ezt és nem ír; a tartós jelölt még nem indít Git- vagy távoli műveletet. A kiadási commit/push/recovery kezelői útja még fejlesztendő.
- A tár CAS-t, atomi cserét és fájlonkénti korábbi verziót használ. Félbeszakadt írás zárolt fájlt hagyhat; ilyenkor az állapotot ellenőrizni kell. A teljes munkatár mentése ellenőrizhető fájlleltárt és hash-manifestet készít; visszaállítása kizárólag új, repón kívüli célgyökérbe történik, majd az operátor külön állítja át a helyi gyökér konfigurációját.
- A Yasuragi helyi tárbeli írásai és a v2 elfogadási/leltár/normal-playback/projekció olvasási tranzakciói a `yasuragi/snapshot-guard.json.lock` fájlrendszeri zárat használják. A lock több Node-folyamat között kizárólagos; verseny esetén a művelet elutasított, nincs automatikus újrapróbálás. A zárat kézzel csak a szerverek leállítása és a félbeszakadt művelet tételes ellenőrzése után szabad eltávolítani. A backup továbbra is nyugalmi állapotot követel.
- Az új `kcl.yasuragi.accepted-practice.v2` nyugta a natív pózrekord minden tartalmi/safety és `validated` mezőjét köti; a `mannequin_front`, `mannequin_angled`, `ai_generated`, `ai_confidence`, `validated_by` mezők vizuális/eredetmetaadatai külön képrevízióként kezeltek. Az elsődleges kép `verified` státusza, referenciája és dekódolt bájtjai minden olvasáskor ellenőrzöttek. Kompatibilis képcsere így nem törli a változatlan tartalmi elfogadást. A történeti v1 nyugta továbbra is teljes snapshot-hashhez kötött és érintetlen marad. A képcsere UI/szakmai eredetének külön proveniencia-kapuja C01/C02-ben még nyitott; a `verified` címke önmagában nem éles kiadási bizonyíték.

## Teljes helyi munkatár mentése és visszaállítása

A mentés és a visszaállítás csak új, abszolút, repón kívüli célkönyvtárba ír. Az aktív munkatárat nem írja felül. Mentés előtt minden szerkesztési műveletet állíts le; `.lock` vagy `.tmp` fájl esetén a művelet elutasításra kerül. A manifest és a fájlok hash-ellenőrzése a visszaállítás része. A visszaállított gyökérre a `KCL_WORKSPACE_DIR` értékét csak ellenőrzés és külön operátori döntés után állítsd át.

```powershell
node --experimental-strip-types --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs scripts/kcl-workspace-backup.mjs backup 'C:\absolute\external-workspace' 'C:\absolute\new-backup'
node --experimental-strip-types --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs scripts/kcl-workspace-backup.mjs restore 'C:\absolute\new-backup' 'C:\absolute\new-restored-workspace'
```

Az izolált fixture-próba: `node --experimental-strip-types --import ./scripts/qa/kaori-ts-import-hook.mjs --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs --test scripts/qa/kcl-workspace-backup.test.mjs`.

## Shiori helyi átvétel és száraz kiadásjelölt

### Aktuális C02 operátori út (2026-12-11)

A read-only offline CLI a Shiori könyv-, útvonal-, téma- és címkerekordjait, a Kaori publikált és editorial tea/profil/összetevő/módszer rekordjait, valamint a Yasuragi v1 aktív gyakorlásait és képhash-eit leltározza. Az `operator-live` módhoz külön Ed25519 aláírt exportbizonyíték és előre konfigurált `KCL_MIGRATION_AUDIT_PUBLIC_KEY` kell. A CLI sem élő tárolót nem olvas, sem aláírást nem készít. A száraz terv minden esetben `releaseEligible=false`.

```powershell
node --experimental-strip-types --import ./scripts/qa/kaori-ts-import-hook.mjs --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs scripts/kcl-migration-inventory.mjs shiori 'C:\absolute\source.json' operator-live 'trusted-source-id' 'source-revision' 'C:\absolute\evidence.json'
node --experimental-strip-types --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs scripts/kcl-migration-plan.mjs 'C:\absolute\new-inventory.json' 'C:\absolute\previous-inventory.json'
node --experimental-strip-types --import ./scripts/qa/kaori-ts-import-hook.mjs --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs scripts/kcl-migration-operator.mjs inspect shiori 'C:\absolute\source.json' 'C:\absolute\evidence.json'
# Csak külön operátori döntés, egyező receiptSha, új backupcél és üres helyi modulcél esetén:
node --experimental-strip-types --import ./scripts/qa/kaori-ts-import-hook.mjs --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs scripts/kcl-migration-operator.mjs import shiori 'C:\absolute\source.json' 'C:\absolute\evidence.json' '<approved-receiptSha>' 'C:\absolute\new-backup-root'
```

Az `import` az explicit nem-production helyi mód külső munkatáráról előzetes hash-manifestes backupot készít, privát pending nyugtát ír, a natív állományt visszaolvassa, majd append-only sikeres nyugtát ír. Megszakadt importnál nincs vak újrapróbálás: a pending nyugtát és a backupot kell vizsgálni. Ugyanez a parancs `kaori` és `yasuragi` modullal is használható; Yasuraginál a bundle minden hivatkozott képet helyi fájlban tartalmaz. A normál Kaori kiadási kapu ezen felül az előre konfigurált `KCL_KAORI_TRUSTED_SOURCE_ID` egyezését és teljes elfogadott gráfot követel. Szintetikus tesztkulcs és fixture mellett ez a kapu zárt.

A Yasuragi v1 aláírt forrása önmagában nem elég: a helyi projekció a sikeres operátori importnyugtát is újraellenőrzi. Az aktív v1/v2 gyakorlás-ID-k ütközése hiba, nem automatikus v2-felülírás. A v2 elfogadási nyugták jelenleg fixture provenienciájúak; a teljes v2 forrás/függőség éles bizonyítéka és kiadási kapuja még C02 OPEN_CODE.

**Külső kapu:** tényleges read-only operátori export és független aláírás; Shiorinál az aktív borító/ledger és személyesadat-elválasztás, Yasuraginál a teljes v1/v2 ID-/póz-/eszköz-/kép-/elfogadási leltár, Kaorinál a teljes editorial/published gráf, mértékegység-források és éles forrásazonosság igazolása. Valódi import, kiadás és forrásváltás ebben a körben nem történt.

A Shiori külön borítóaudit egy `{ "format":"kcl.shiori.cover-export.v1", "library":<publikus katalógus>, "registry":<natív registry>, "objectFiles": {"spirit/cover-studio/v1/...":"bundle-beli-fájl"} }` alakú, helyi fájlokra mutató bundle-t fogad. Minden hivatkozott exportledger és kép szükséges; a száraz kimenet mindig `releaseEligible=false`. Opcionális, függetlenül aláírt bizonyítékkal a katalógus és a borítófüggőségek közös `kcl.migration-inventory.v1` leltára készül. A `kcl-migration-operator.mjs import shiori` **csak ezt a teljes bundle-t** fogadja el: a könyv- és cover-object baseline-t a privát munkatárban tárolja, újraindításkor a signed exporthoz ellenőrzi. A normál Shiori kiadási kapu ezen felül sikeres importnyugtát és előre konfigurált `KCL_SHIORI_TRUSTED_SOURCE_ID` egyezést követel. A katalógus-only történeti aláírás nem igazolja a borítókat, a szintetikus fixture külön éles forrásazonosság nélkül zárt.

```powershell
node --experimental-strip-types --import ./scripts/qa/kaori-ts-import-hook.mjs --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs scripts/kcl-shiori-cover-inventory.mjs 'C:\absolute\shiori-cover-bundle.json'
node --experimental-strip-types --import ./scripts/qa/kaori-ts-import-hook.mjs --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs scripts/kcl-shiori-cover-inventory.mjs 'C:\absolute\shiori-cover-bundle.json' 'C:\absolute\signed-full-evidence.json'
```

Az alábbi korábbi leírás az import CLI bevezetése előtti állapotot rögzíti; a parancsokra és jogosultságokra az aktuális C02 rész az irányadó.

A Shiori offline, natív publikus katalógusból a `deriveShioriEvidenceBody` számolja a könyv-/útvonal-ID és rekordhash leltárt. Az `initializeVerifiedKclShiori` csak az ettől függetlenül aláírt `kcl.migration-evidence.v1` és a megbízható `KCL_MIGRATION_AUDIT_PUBLIC_KEY` mellett inicializálhat új, üres külső munkatárat; az eredeti alap és aláírás külön hash-kötötten marad. Ez jelenleg szerveroldali integrációs függvény, nincs normál operátori import API vagy CLI. A szintetikus tesztkulcs és fixture nem valós leltárbizonyíték. Az aktív borítók teljességének igazolása és a Shiori kiadási readiness továbbra is nyitott.

A Kaori offline, natív katalógusából a `deriveKaoriEvidenceBody` számolja a teljes export és a publikált tea/profil/összetevő/módszer leltár hashét. Az `initializeVerifiedKaori` ugyanilyen független aláírt bizonyítékkal, csak explicit helyi módban és új, üres munkatárban hoz létre egyszeri alapot. A helyi katalógus és a későbbi CAS-kiadási nyugták az alap SHA-ját hordozzák; jelölő nélküli fixture vagy sérült utolsó backup nem igazolható. Normál import API/CLI, valós operátori export és Kaori kiadási readiness még nincs.

A három modul offline fixture-leltára a munkatártól és a hálózattól függetlenül ellenőrizhető:

```powershell
node --experimental-strip-types --import ./scripts/qa/kaori-ts-import-hook.mjs --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs scripts/kcl-migration-inventory.mjs shiori 'C:\absolute\fixture-shiori.json' fixture offline-shiori rev-1
node --experimental-strip-types --import ./scripts/qa/kaori-ts-import-hook.mjs --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs scripts/kcl-migration-inventory.mjs kaori 'C:\absolute\fixture-kaori.json' fixture offline-kaori rev-1
node --experimental-strip-types --import ./scripts/qa/kaori-ts-import-hook.mjs --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs scripts/kcl-migration-inventory.mjs yasuragi 'C:\absolute\fixture-yasuragi.json' fixture offline-yasuragi rev-1
```

A Yasuragi-bundle `{releases,expectedActiveIds,imageFiles}` alakú; az `imageFiles` minden tényleges képforrásrefet a bundle-könyvtárban lévő helyi PNG/WebP fájlhoz rendel. A kimenet csak leltár és `releaseEligible=false`; nem képez operátori jóváhagyást vagy éles provenienciát. A tényleges éles read-only source reader/export még hiányzik, éles tárolóhoz ebben a körben nem csatlakozunk.

1. Az aktuális, hiteles katalógusleltárt külön ellenőrizni kell. A repó `data/spirit/library.json` állománya tesztfixture, és önmagában nem éles forrás.
2. A hitelesített `POST /api/admin/kcl/shiori` jelenleg csak fixture egyszeri inicializálását fogadja: `{ "action": "initialize", "source": "fixture", "library": <natív, személyes mező nélküli Shiori-katalógus> }`. A kliens által állított `verified-live` elutasított; régi, ilyen címkéjű munkatár sem kiadható független bizonyíték nélkül. Az igazolt migrációs bizonyíték és import külön C02 feladat, jelenleg nincs pozitív éles importparancs.
3. A hitelesített `GET /api/admin/kcl/shiori` a helyi forrás státuszát, a `GET /api/admin/kcl/shiori/projection` a memóriában számított publikus jelölt fájllistáját, méretét és SHA-256 értékeit adja. Az előnézet nem ír a repóba, nem commitol, és nem vált publikus forrást.
4. A jelölt natív publikus fájljai: `data/content/shiori/library.json`, `data/content/shiori/covers.json`, valamint az aktív borítók hash-névvel ellátott `public/content/shiori/covers/` kép- és miniatűrfájljai. Mester, draft, ledger és személyes állapot nem része a projekciónak.
5. A `KCL_SHIORI_REPO_READ=1` csak a kész repo-forrás olvasási kódútja; jelenleg nincs aktiválva. A helyi és repo forrásmód egyszerre nem engedélyezett. Tényleges forrásváltáshoz külön operátori engedély, leltár, backup, száraz migráció és elfogadási teszt kell.

## Shiori feladatspecifikus Startup / Result (P01–P02/A, helyi próba)

Csak hitelesített, explicit helyi módban, inicializált szerkesztői katalógussal jelenik meg a GPT-szerkesztési felület. Ne állíts át éles adatforrást a próba miatt. Ha még nincs hiteles leltárból átvett helyi munkatár, kizárólag elkülönített fixture-munkatárban tesztelj.

1. A Shiori könyvadatlapján a **GPT-szerkesztés** a könyvet előkijelöli; a Könyvtárműhely plusz gombjából több könyvet is kijelölhetsz. Nyisd meg a feladatlistát, válassz feladattípust, majd készíts Startup ZIP-et.
2. A ZIP `TASK.md`, `manifest.json`, `startup.json`, `result-example.json` fájljait add át a GPT-nek. A natív `shiori.startup.v1` teljes szerkesztői katalógust tartalmaz, személyes olvasási adatok nélkül. A `manifest.json` fájlleltára méretet és SHA-256-ot tartalmaz. A kijelölés a Result hatókörét, nem a referenciaanyag szűrését határozza meg.
3. Az export mentett, immutábilis kontextusa a külső munkatár `shiori/authoring-tasks/` könyvtárába kerül. Újranyitáskor a feladatlistában válaszd ki ugyanazt a feladatot; az utolsó 30 export érhető el a listában. Az eredeti ZIP ismét letölthető. A mentett export nem módosít katalógust.
4. A GPT natív `shiori.result.v1` JSON-ját ugyanennek a kiválasztott feladatnak a kontextusában töltsd vissza. A natív előnézet, jóváhagyás, revízió- és CAS-ellenőrzés marad. A feladatazonosság és az előnézeti Result hash további egyezést követel. Más könyv vagy elavult alap esetén nincs átvétel. Sikeres mentés után új export szükséges a következő szerkesztéshez.
5. A korábbi teljes natív JSON-export és a Borítóműhely változatlanul elérhető. A mentett feladat nélküli natív import explicit külön munkamód; a P02/A nem vezet be új Result-formátumot. A borítófeladatok közös külső ZIP-je, mezőszintű szelektív importja és a többi modul közös csomagolása következő szeletek.

Helyi fixture-ellenőrzés: egyedi és tömeges feladat; a ZIP belső hash-ei; újranyitás után újraletöltés; kijelölt és kijelölésen kívüli Result; elavult alap; privát mezők kizárása; kijelentkezve 401. Mobilon (≤420 px) a könyvadatlap GPT-gombja, kijelölő, bezárás/visszatérés, előnézet; desktopon ugyanaz. Nem kell éles adatot módosítani.

## Ellenőrzési parancsok

```powershell
node --experimental-strip-types --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs --test scripts/qa/kcl-workspace.test.mjs scripts/qa/kcl-shiori-store.test.mjs scripts/qa/kcl-shiori-projection.test.mjs
node --experimental-strip-types --import ./scripts/qa/kaori-ts-import-hook.mjs --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs --test scripts/qa/kcl-kaori-store.test.mjs scripts/qa/kcl-yasuragi-draft.test.mjs

node --experimental-strip-types --import ./scripts/qa/kaori-ts-import-hook.mjs --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs --test scripts/qa/kcl-shiori-diff.test.mjs scripts/qa/kcl-shiori-projection.test.mjs scripts/qa/kcl-kaori-projection.test.mjs scripts/qa/kcl-release-candidate.test.mjs

node --experimental-strip-types --import ./scripts/qa/kaori-ts-import-hook.mjs --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs --test scripts/qa/kcl-yasuragi-accepted.test.mjs scripts/qa/kcl-yasuragi-draft.test.mjs

node --experimental-strip-types --import ./scripts/qa/kaori-ts-import-hook.mjs --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs --test scripts/qa/kcl-yasuragi-inventory.test.mjs scripts/qa/kcl-yasuragi-catalogue.test.mjs scripts/qa/kcl-yasuragi-images.test.mjs scripts/qa/kcl-yasuragi-inventory-read.test.mjs scripts/qa/kcl-release-selection.test.mjs
node --experimental-strip-types --import ./scripts/qa/kaori-ts-import-hook.mjs --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs --test scripts/qa/kcl-yasuragi-catalogue-source.test.mjs
node .\node_modules\typescript\bin\tsc --noEmit
node .\node_modules\next\dist\bin\next build
```

Ezek a próbák ideiglenes, külső fixture-tárat használnak. A build csak helyi buildállományt hoz létre; éles tárolóhoz nem ír. A próbaeredményeket és nyitott kapukat a napló tartalmazza.

Helyi Yasuragi módban a natív Ászanatár a közös `yasuragi/poses.json` katalógust olvassa és CAS-védetten menti a `KCL_WORKSPACE_DIR` alatt. Az új feltöltött vagy bájtként generált ászanaképek a munkatár `yasuragi/images/<sha256>.png|webp` állományai; a hitelesített `/api/admin/kcl/yasuragi/image/<sha256>.<ext>` út szolgálja ki őket. Az ilyen képek csak a kiadásjelölt publikus projekciójában kerülnek a `public/content/yasuragi/poses/` fájllistába. A távoli, még át nem vett kép nem teljesíti a leltár képellenőrzését. Az elfogadás POST az előnézetben kapott `expectedInventorySha` értéket is megköveteli.

## Shiori: szelektív Result-átvétel (P02/B)

A helyi Könyvtárműhelyben nyisd meg a mentett feladatot, töltsd fel a natív Result JSON-t, majd kérj előnézetet. Az Átveendő módosítások részben rekordcsoportonként látható a jelenlegi és a javasolt érték. Meglévő könyvnél mezőnként, új könyvnél, témánál és olvasási útnál teljes rekordként, címkénél kulcsonként választhatsz. A tömbmezők egyben maradnak. Kijelölés módosításakor kattints a Kijelölés újraellenőrzése gombra. A mentés csak a friss előnézet és külön jóváhagyás után engedélyezett. A kihagyott függőség miatt elutasított előnézet nem ír adatot; jelöld ki a szükséges rekordot és próbáld újra. Üres kijelölés nem menthető. A sikeres részleges mentés után a régi Startup elavul; a fennmaradó módosításokhoz új export kell.

Böngészős próba kizárólag helyi fixture-rel: két mezőt és két könyvet tartalmazó Result, egyik mező kihagyása, új előnézet, csak a kiválasztott érték mentése; új könyvhöz kapcsolódó hivatkozás új könyv nélküli kiválasztása álljon meg; üres kijelölés ne legyen menthető; ellenőrizd a borítóállapotot és a régi Result ismétlésének blokkolását. Desktop és <=420 px nézet, ki- és bejelentkezési határ. Valódi éles katalógushoz ne írj.

## Shiori: borítófeladat és lezárási nyugta (P02/C)

Helyi tartalommódban a Borítóműhely egykönyves nézetében válassz kész frontot vagy Living Cloth v3-at és megfelelő művészeti beállításokat, majd **Új Startup ZIP készítése**. A ZIP külső KCL-boríték: eredeti natív JSON, stílus és instrukció, aktuális natív sémák, esetleges korábbi master. Csak az appban szereplő natív referenciákat tartalmazza; külső Skill stílusreferenciák nem kerülnek automatikusan bele. A szerveroldali ledger a feladat eredeti azonossága. Újranyitás után válaszd ki ugyanazt a könyvet, nyisd meg a **Mentett exportok** listát, válaszd a feladatot és kattints a **Feladat folytatása** gombra. Pontos export-ID is megadható. Ugyanaz a ZIP újraletölthető; eltérő könyv/stílus vagy művészeti beállítás esetén új export szükséges. A natív előnézet, jóváhagyás, aktiválás és rollback változatlan. A PNG fájlból vagy vágólapról érkezik; az app az eredeti ledgerből készíti a natív Resultot. A régi feladat elavulását a natív preflight megállítja; nem készül észrevétlenül friss export.

A Könyvtárműhelyben a sikeres, mentett feladathoz kötött Result-átvétel lezárási nyugtája a katalógussal együtt, ugyanabban a helyi CAS-írásban kerül mentésre. A feladatlistát frissítve a lezárt feladat, az átvett/összes egység és az eredeti ZIP elérhető. Részleges átvétel után a fennmaradó mezők új exportot igényelnek. Bizonytalan mentésnél ne ismételd meg a POST-ot; előbb olvasd vissza a feladatlistát és a katalógust. A nyugta nem publikus adat.

Fixture böngészős ellenőrzés: készfront és v3 Startup (natív JSON hash, stílus, sémák és meglévő master), bezárás/újranyitás és azonos ledger, fájl és Ctrl+V, régi base vagy aktív pointer miatti elutasítás, aktív borító csak natív aktiválás után. Könyvadat: részleges mentés, lezárt feladat, újraolvasás és ismétlés blokkolása, CAS konfliktus másik feladattal. Mobil <=420 px és desktop. Éles adatot ne módosíts.

## Yasuragi gyakorlásfeladatok (P03/A–B)

A helyi, hitelesített `/admin/yasuragi/practices/v2` alapnézete a mentett gyakorláskínálat. Új gyakorláshoz a `+ Új gyakorlás GPT-vel`, meglévőhöz a `GPT-vel átdolgozom` művelet indítja a GPT-feladat / Result nézetet. Készíts Startupot, töltsd le a mentett ZIP-et, és ugyanazt a feladatot válaszd ki visszatéréskor. A natív Result JSON importja és előellenőrzése változatlan; átdolgozásnál a korábbi tervezet az összehasonlítási alap. A feladathoz kötött előellenőrzés és mentés szerveroldalon ellenőrzi az exportot, a gyakorlásazonosságot és az aktuális helyi tervezetelőzményt. Elavult alapverziónál új Startup szükséges. A feladat még nem egyszer használatos lezárási nyugta. A mentett ZIP az eredeti állapotot adja, nem frissül automatikusan; a natív előellenőrzés a jelenlegi katalógussal fut. A teljes mentett v2 index 300 draftig, a rendelkezésre álló repo-katalógusok és az explicit forráshiány szerepel a csomagban. A P04/A után a natív családregiszter helyi módban a workspace-ben tárolódik; korábbi privát állományának igazolt átvétele külön feladat. A külső munkatárban tárolt feladatokat a teljes backup megőrzi. Az elfogadás, kiadás és proveniencia feltételei változatlanok.

Pózjavaslatot tartalmazó Resultnál a meglévő `GPT projekt megőrzése` út a helyi `yasuragi/v2-authoring-projects/` tárba ment. Újbóli betöltéskor a Startup-kapcsolat helyreáll. Az egyenkénti pózátvétel és a natív projektből draft készítés külön megerősítést igényel, nem elfogadás. A régi privát Blob-projektek nem jelennek meg automatikusan helyi módban; az igazolt migráció külön feladat. A kézi, feladat nélküli import továbbra is használható. Új feladat azonosítóellenőrzése az exportált indexre és az aktuális helyi draftokra terjed ki, nem teljes éles leltár. Konkurens szerkesztési próbákig egyszerre egy authoring-művelet javasolt; a kötött import nem többfájlos tranzakció.

## Yasuragi függőségkezelés és borítófeladat (P03/C)

Nyiss meg egy mentett v2 tervezetet a Gyakorlások nézetben. A Gyakorlásfüggőségek listája megkülönbözteti a kötelező és elérhető alternatív pózokat, későbbi ágakat, valamint a kiemelt katalóguspózokat; a natív kipróbálási leltár jelzései csak az egyező kiválasztott verziónál jelennek meg. A kép-előnézet önmagában nem bájtellenőrzés. A póz rendezése a megfelelő azonosítót nyitja az Ászanatárban. Hiányzó rekord esetén nem választ másik pózt: natív GPT-javaslatból vagy bővített adatlapon hozd létre. Az eszközkártya kiemeli a konkrét kulcsot, ismeretlen esetben hibát jelez. Az Eszköztár még csak olvasható. A kiinduló tervezethez való visszatérés újraolvassa a mentett gyakorlatot és annak leltárát; a nem mentett szerkesztést előbb mentsd vagy vesd el.

A Borító Startup ZIP az adott immutábilis v2 tervezetből és az aktuális natív `yasuragi.authoring-kit.v2` készletből készül, a manifest hash-eli az összes fájlt. A letöltés nem ír borítóledgert és nem ment gyakorlást; a külső Cover Studio referenciái nem kerülnek automatikusan bele. A Borító rendezése a natív vizuális szerkesztő borítópaneljére vezet. PNG/WebP fájl vagy a panelre fókuszálva Ctrl+V; max. 6 MB, a szerver meglévő dekódolási kapuja változatlan. A képhivatkozás először helyi szerkesztési állapot, majd szerkezeti ellenőrzés és explicit új tervezetmentés szükséges. A visszaút az új mentett verziót nyitja. Az elfogadás és kiadás külön marad. A featuredPoseIds javaslat külön szerzői módosítás, nem automatikus import.

Fixture böngészős próba: meglévő és hiányzó póz közvetlen megnyitása, más rekordra váltás elmaradása, CAS-mentés és újraolvasás ugyanabba a tervezetbe, eszköz kiemelése és ismeretlen kulcs, borító ZIP és fájl/vágólap, új tervezetmentés, az eredeti változat megőrzése, mobil <=420 px és desktop. A teljes/mini kipróbálás és az elfogadási nyugta változatlan; éles tartalmat ne módosíts.


## Ászanafeladatok és helyi szerkesztői regiszterek (P04/A)

A hitelesített Ászanaműhely GPT ászana-authoring paneljében jelöld ki a konkrét rekordot, vagy indíts új ászana/variáció feladatot. Mentett Startup ZIP, majd a Result munkamenetében ugyanazon feladat kiválasztása. A teljes natív katalógus referencia, a server előnézet és mentés ellenőrzi a kötött hatókört és az aktuális revíziót. A kiválasztott rekordok explicit mentése a meglévő CAS úton történik, a képek és státuszok változatlanok. A feladatok az utolsó 30 elemig listázottak; korábbi ZIP-ek megőrződnek. Mentés vagy más katalógusváltozás után új export kell, a natív szigorú revízióvédelmet nem lazítottuk. A kötetlen natív JSON-import külön választható.

Helyi KCL módban a családregiszter `yasuragi/pose-family-registry/current-v1.json`, a QA-regiszter `yasuragi/asana-review-registry/current-v1.json` alatt tárolódik, CAS és történeti workspace-backup védelemmel. Nincs automatikus legacy olvasás vagy migráció. Ha nincs helyi mentett családregiszter, a natív repó-pilot látszik; QA esetén üres helyi állapot. Ez nem igazolt éles leltár. A korábbi privát állomány megőrzendő és igazolt migrációban átveendő (C02), nem írható felül. A teljes munkatár-mentés a két új regisztert és a feladatokat is tartalmazza.

Fixture böngészős próba: konkrét póz exportja és ZIP visszalistázása, rossz póz Result elutasítása, új önálló variáció mint natív képnélküli draft, szelektív átvétel, elavult feladat jelzése, családregiszter és QA újraindítás utáni visszaolvasása. Mobil <=420 px és desktop. A képes natív review feladat és az Eszköztár teljes authoring külön P04/B–C. Éles adatot ne módosíts.

## Célzott képi ászanafeladat (P04/B)

Az Ászanaműhely konkrét rekordjának Illusztráció paneljén a Képi Startup és QA ehhez az ászanához művelet nyitja a célzott nézetet. A Startup a natív képes review ZIP, teljes szöveges referencia-katalógussal, de csak a kijelölt póz képeivel, kontaktlapjával és mentett QA-jával. A natív manifestben szerepel a hatókör, a `TASK.md` és `task-context.json` fájlok hash-elve vannak. Opcionális operátori képreferencia nem jóváhagyott mester. A jóváhagyott vizuális referenciát a megfelelő Asana Studio skillből használd. A csomag letöltésenként aktuális snapshot, nem szerveroldali mentett képi feladat.

Az elkészült PNG/WebP-t az ugyanahhoz az ászanához vezető visszaúton, fájlból vagy vágólapról vedd át. A natív előnézet, kifejezett vizuális döntés és mentés szükséges. A képcsere az aktuális képhivatkozás és az adatlapnál olvasott teljes katalógusrevízió ellenőrzésével fut; a régi kép megmarad, QA nem öröklődik automatikusan. A képi Result külön a QA nézetbe kerül, a célzott nézet csak a kiválasztott póz javaslatait engedi, a natív revízió- és képhash-ellenőrzés megmarad. A teljes katalógus nézetben a natív kötetlen QA továbbra is használható. A régi, inaktív QA-döntések kezelésének natív figyelmeztetései és a teljes QA CAS szabályai érvényesek.

Helyi KCL módban a natív szerveroldali képméret-korrekció csak helyi forrásból működik, és a korrigált PNG a munkatár `yasuragi/images/` hash-nevű tárába kerül. A böngészős Startup ZIP letöltés előtt a szerver külön ellenőrzi és eltárolja az exportazonosító, teljes pózsnapshot, célpóz, slot és képbájt hash összerendelését. A helyi Apply Result előnézete és mentése ehhez a nyugtához kötött; korábbi, nyugta nélküli ZIP-hez új export kell. A legacy publish művelet blokkolt; a korrekció nem jelent új gyakorlás-elfogadást vagy kiadást. Távoli kép esetén ellenőrzött helyi átvétel szükséges, nem automatikus letöltés és átírás. A teljes C01 képcsere-érvényesség és konzisztencia korrekció nyitott.

Távoli ászanakép átvétele helyi módban: az Ászanaműhely adott pózán válaszd ki az operátor által külön exportált eredeti PNG/WebP bájtokat, majd írd be az export SHA-256 értékét. A **Forrásbájtok ellenőrzése** nem ír; a sikeres méret/SHA/revízió/forrásazonosság ellenőrzés után külön **Ellenőrzött bájtok helyi átvétele** következik. Ez a képet `generated`, tehát ellenőrizetlen státusszal teszi a közös munkatárba. Nézd meg ugyanazt a kiválasztott fájlt, jelöld be a vizuális ellenőrzést és használd a meglévő **Új kép aktiválása** gombot a `verified` állapothoz. Hibás vagy elavult forrásnál frissíts és kezdd újra; a szerver nem tölti le a távoli URL-t. Az operátori fájl nem bizonyít automatikusan éles forrásprovenienciát, kiadási jogosultságot vagy szakmai jóváhagyást.

Fixture böngészős próba: meglévő helyi és hiányzó kép célzott ZIP-je, teljes katalógus mód, hibás cél Result elutasítása, aktuális QA előnézet és mentés, fájl és Ctrl+V (PNG/WebP illetve konverzió), elavult revízió elutasítása, helyi korrekció és visszaút a kiinduló tervezethez. Mobil <=420 px és desktop. Éles adatot ne módosíts.


## Eszköztár helyi authoring (P04/C)

A hitelesített `/admin/yasuragi/equipment` három natív kategóriát és egyedi eszközadatlapot mutat; a `equipment` és `returnDraft` query megőrzi a gyakorláskontextust. Helyi módban a szerkesztői katalógus `yasuragi/equipment/catalogue.v1.json`, első olvasáskor nem ír, a natív EQ01 seed nem igazolt éles leltár. A 12 stabil technikai kulcs és a 8 új szerzői kulcs változatlan.

1. A rekord szövegét szerkeszd, majd ellenőrizd a szerver előnézetét és kifejezetten fogadd el. A `family`, `variants`, `substitutions` szerkesztői támpont, nem automatikus helyettesítési szabály.
2. A GPT Startup ZIP `manifest.json`, `TASK.md`, `startup.json`, `result-example.json` fájljait add át; a konkrét eszköz és a teljes katalógusrevízió kötött. A `yasuragi.equipment.editorial.result.v1` új, kizárólag erre a műhelyre vonatkozó proposal szerződés, az eredeti ászana és gyakorlás Result változatlan. Elavult revízióhoz friss export szükséges. A teljes fields objektumot a Result előnézete és explicit elfogadása után veszi át egy CAS. A ZIP nem tartós exportledger és nem tartalmaz képmestereket.
3. PNG/WebP kép fájlból vagy Ctrl+V a képmezőben; vizuális ellenőrzés és külön mentés. A közös hash-nevű privát képtár a repón kívüli munkatárban tárolja a képet. Az eszközkatalógus a hivatkozást CAS-sal rögzíti; sikertelen CAS esetén legfeljebb hivatkozatlan immutable képbájt marad. A helyi elfogadott v2 lejátszó az adott gyakorláshoz szükséges helyi eszközrekordot és ellenőrzött képet használja. A repo-projekció a felhasznált eszközképből hash-nevű `public/content/yasuragi/equipment/` assetet és privát referencia nélküli v2 rekordot készít; a repo-olvasó a bájthash-t ellenőrzi. Az eredeti v2.v1 olvasás és a hiányzó régi legacy kép natív fallbackja megmarad. A támogatott statikus eszközkép hiánya blokkoló. Az eszközrekord szöveges család/helyettesítés mezője nem motorutasítás, a natív kulcs és gyakorlat nem változik automatikusan.
4. Próba kizárólag elkülönített fixture-munkatárban: GET nem ír, kiválasztott rekord és visszatérés, helyi szöveges mentés és újraolvasás, elavult/más eszköz Result elutasítása, képfájl/vágólap, mentés után a v2 és ászana kit egyező szerkesztői policy-ja, kijelentkezve 401, cross-origin mutáció tiltása. Mobil <=420 px és desktop; ne aktiválj éles olvasási kapcsolót.


## Kaori célzott GPT-feladatok (P05/A)

- Helyi módban a `/admin/kaori` teák/profilok nézetében válassz rekordot, indíts GPT-gondozást, vagy új tea feladatot. A `kaori/authoring-tasks/` alatti immutábilis exportból letölthető a közös manifestes ZIP. A teljes natív katalógus referencia, a hatókör a TASK.md-ben rögzített; a natív Result JSON változatlan. A privát backup-hivatkozásokat a célzott ZIP nem exportálja.
- A mentett feladatot válaszd ki a Result betöltése előtt. A natív terv és a feladat ellenőrzése után jelenik meg a régi/új mezőérték és a mentési szándék. A kiválasztás változása törli az előnézetet. A feladat hash-éhez kötött HMAC nem vihető át másik feladatra. A mentés után régi Startup elavult; ne ismételd automatikusan a bizonytalan írást. A kötetlen natív JSON út külön elérhető.
- A `save_draft` és `publish_eligible` natív különbség megmarad. Helyi módban a második csak a natív kapuknak megfelelő helyi elfogadott állományt érinti, nem Git-kiadást. A tényleges elkészítési próba P05/B, a proveniencia és végleges olvasási/kiadási jogosultság C02/C04. Sem éles írás, sem forrásváltás nem engedélyezett.


## Kaori mentett elkészítési próba (P05/B)

A hitelesített helyi Kaori műhelyben egy mentett tea kapcsolódó profilja vagy a profil saját adatlapja mellett a **Privát elkészítési próba** link a teljes aktuális katalógus SHA-jával indítja a natív elkészítési felületet. Függő Result vagy nem mentett kézi szerkesztés mellett előbb rendezd a szerkesztést; a betöltött Result külön megerősítéssel elvethető. A link nem viszi át a nem mentett adatokat. Elavult SHA vagy hibás tea–profil pár esetén nincs automatikus helyettesítés; frissíts és indíts új próbát.

A felület egyetlen mentett profilt futtat, elkülönítve a mintaadatokat használó `/admin/kaori/preview` oldaltól és a normál Kaoritól. A mentett szerkesztői rekordok és közvetlen függőségeik teljes egyezése a helyi elfogadott állománnyal látható; eltérés vagy szakmai felülvizsgálat esetén csak száraz működési próba, fogyasztásra ne készítsd el. A próba nem jelent elfogadást, nem hoz létre nyugtát, nem módosít katalógust, nem publikál. A kezdő mennyiség és időzítés a natív profilból jön. Előkészítésnél válts gramm/ml és konyhai nézet között; kanálmérték csak dokumentált átváltásból. Befejezés vagy megszakítás visszanyitja az eredeti rekordot. Az időzítő állapota nem tartós, a próba nem követi a megnyitás után történő szerkesztést.

Izolált fixture-munkatárban ellenőrizd: tea → konkrét (nem első) profil → mennyiség duplázása → mindkét mértékegység-nézet → manuális és két timer lépés, indítás/szünet/folytatás/reset → lezárás és pontos visszatérés. Profilról indítás és visszatérés, elavult SHA/rossz pár, függő Result és nem mentett JSON, kijelentkezett hozzáférés, helyi mód nélkül tiltás; a QA és a normál katalógus változatlan. Mérd a <=420 px és desktop elrendezést; a munkatár nyers hash-e, backupjai és a publikus projekció nem változhatnak a próba miatt. Valós adat használata és éles forrásváltás nem része a fixture-próbának.


## Kiadáskezelő előnézet (P06)

A hitelesített helyi `/admin/kcl-release` oldalon először a modulok tartalmi állapotát ellenőrizd. Az aktuális natív `readyForRelease` határozza meg, mely teljes modul jelölhető ki. A fixture nem kiadható. A blokkolók rendezése a tér saját műhelyében vagy az integrációs C01/C02 folyamatban történik. Hiányzó repo-összehasonlítási alap esetén nem jelenik meg hamis üres éles katalógus. Az eltérések helyi repo-állományokhoz, a jelölt fájldiff a helyi munkafához viszonyít. A Yasuragi kizárt verziók listája az előzmény első oldala, nem teljes feladatleltár; a Kaori szerkesztői eltérés metaadatot is tartalmazhat.

Kijelölés: első megnyitáskor minden kész modul kijelölve, a blokkolt modulok letiltva, az explicit üres kiválasztás üres marad. A teljes projekció fájlösszege nem azonos a változó fájlok összegével. Újraszámítás után a jelölt SHA, kiválasztott forrásrevíziók, Git HEAD és fájlműveletek láthatók. Külön Git-panel: csak helyi ág, index, munkafa és gyorsítótárazott upstream. Sem a távoli ág, sem az éles deploy nem ellenőrzött; push sem bizonyítaná a deployt. A nézet nem végez Git-írást, fetch-et, commitot, push-t, deployt vagy forrásváltást.

Fixture/pilot ellenőrzés (<=420 px és desktop): nincs helyi mód/kijelentkezve zárt; hiányzó forrás, fixture, elavult elfogadás vagy aktív borítóhiba nem jelölhető; kizárt tartalmak elkülönülnek; a helyi repo-bázis hiánya ismeretlen, nem üres; részleges és üres kijelölés; dirty/staged/untracked és cache-elt upstream akadályok; remote/deploy ismeretlen. Az index, workspace hash-ek és repo-fájlok nem változhatnak az előnézettől. A kész modul pozitív jelöltpróbáját izolált igazolt tesztadattal, a tényleges tranzakciót C03-ban, ne éles remote-on végezd.
