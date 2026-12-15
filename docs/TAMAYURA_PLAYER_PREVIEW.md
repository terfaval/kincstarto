# Tamayura — TAM-02d/3 helyi player-próba és QA-02

A próba címe: `http://localhost:3000/admin/tamayura/preview`. A route külön admin-ellenőrzéssel és kizárólag `NODE_ENV=development` esetén nyílik meg (production: bejelentkezve 404, bejelentkezés nélkül a meglévő proxy loginra irányít). Nem módosítjuk a régi admin- és publikus felületet, ezért jelenleg közvetlen címmel érhető el. Nem publikáció vagy Műhely-elfogadás. A test-only fixture-ek nem szakmailag jóváhagyott meditációk.

## Indítás

A patch-ellenőrző build előtt állítsd le az ugyanazon checkouton futó Next.js dev szervert. Sikeres PowerShell QA után használd a meglévő helyi indítást (`scripts/start-kcl-local.ps1`, release kapcsoló nélkül), vagy a szokásos, már beállított helyi dev szervert. Jelentkezz be a meglévő admin hitelesítéssel, majd nyisd meg a fenti címet. Nem kell új munkatár vagy import. Ne küldj jelszót/tokeneket. A route 21 rögzített esetet kínál: 18 authorált konfiguráció (mind a tíz fixture) és három rövid free-session próba. Nincs gyorsított óra és nincs szabad input ezen a képernyőn. Az egyéni beállítások későbbi meghívófelület és TAM-03 részei.

A kiválasztott fixture kizárólag a szerveren, a `scripts/qa/fixtures/tamayura` fix registryjéből olvasható; nincs felhasználói fájlútvonal. A natív validator, digest és resolver fut, a kliens csak a Playback Plant és a deklarált audio-ID katalógust kapja. Hiányzó/hibás fixture esetén nincs fallback. A hangtár deklarált, nem ténylegesen ellenőrzött MP3-inventory. A próba nem olvas vagy ír KCL-munkatárat, böngésző storage-ot, régi presetet, éles katalógust vagy release állapotot. Nincs runtime AI vagy új médiatartalom.

## Vizuális és működési QA-02 (valós böngésző, még nyitott)

| Eset | Megfigyelés |
| --- | --- |
| Auth / route | Kijelentkezve login, admin dev selector; ismeretlen vagy többszörös `case` 404. Production buildben a route admin mellett is 404. A régi Tamayura változatlan. |
| Csendes próba (30 mp) | Start előtt nincs audio vagy időzítés. 15 mp üres csend, 15 mp tartós szöveg, rejtett idő, normál zárás. Szünet és folytatás nem hagy ki szakaszt. |
| Hangpróba (45 mp) | Nyitóhang és első 15 mp egyszerre indul, csengők a következő szakasz órájával párhuzamosan, utána csendes váltás, majd kétszeres teljes hangtál. A 45 mp gyakorlás után a záróhang természetes lecsengése végéig a lezárási felület marad. Nincs 7 mp-es vágás. |
| Hangalap és jelzőhang (30 mp) | Alap és teljes jelhangok együtt, finom óra. Ellenőrizd a rövid próbában és a hosszabb helyi gyakorlatban a hurokvarratot; a normál/korai lezárás 4 mp gain fade, a végleges képernyő csak a fade és a jelhangok lecsengése után. Kilépés azonnali. |
| Határok nélkül (kettős) | Setting és első instrukció a Készen állok előtt; a gomb azonnal indítja a megérkezési időt, a megérkezési szöveg látható marad. Későbbi bevezetés balra, mantra jobbra; önálló szakaszban csak mantra középen; emlékeztetőnél mantra balra, vezetés jobbra. Portré mobilon ugyanaz a DOM/olvasási sorrend egymás alatt. |
| Határok nélkül (egyfelületes) | Instrukció alatt nincs párhuzamos mantra; automatikus emlékeztető után visszatér. Kötelező instrukciót meg kell erősíteni. |
| Egytől tízig | Kísért változatban automatikus számsor, nincs számlálógomb; indítási támasz csak szöveg, önálló változat csend. A természetes légzés az elsődleges. |
| Semmi sem marad ugyanaz | A kérdésnél saját tempó, csak authorált tovább/alternatíva lehetőségek. Nincs külön időzésgomb. |
| Szünet / háttér | Másik lap, ablak, app vagy képernyőzár után ne induljon magától; Folytatás explicit. Hang ne szóljon szünet alatt; Újrakezdés szünetből. |
| Hanghiba | DevTools network block vagy hiányzó eredeti MP3; látható hanghiba, nincs hang miatti extra megerősítés vagy gyakorlási idővesztés. A Kilépés mindig elérhető. |
| Korai lezárás / kilépés | Lezárás authorált kilépő instrukciót, illetve hang-lecsengést és fade-et hoz; Kilépés azonnal leállítja a sessiont. Back/route unmount után nincs audio vagy időzítő. |
| Méretek / hozzáférés | Desktop 1440, mobil 390/420/425 és 320, landscape 844×390; hosszú szöveg görgethető, nincs vízszintes overflow, 44px gombok, billentyűzetes fókusz, 200% zoom. |

Fizikai iOS/Safari külön vizsgálat: a helyi dev szerver adminvédett, megbízható LAN-on vagy meglévő biztonságos helyi elérésen próbálható; localhost a telefonon nem a PC. Ne tedd ki a dev szervert internetre. Wake Lock és egyes browser API-k secure contextet kérhetnek, ezért a sima LAN HTTP-n kapott tiltás nem egyenértékű a HTTPS-es iOS QA-val. Ha nincs alkalmas eszköz vagy media, jelöld NOT_RUN, ne tekintsük elfogadottnak. Hangfájl hiánya esetén ne cserélj vagy generálj új médiát automatikusan.

## Implementációs határ

`TamayuraPlayer` kizárólag a validált browser driver view-ját rendereli, a React nem időforrás. A display store csak committed subscriptionnél hozza létre a drivert, utolsó unsubscribe-nál dispose, Strict Mode remount esetén friss idle. Az exact óra másodpercenként, a finom óra százalékos lépésekben mintavételezve jelenik meg; rejtett óránál változatlan view nem vált ki újrarenderelést. Ez a motor időmérését nem módosítja. A parent új terv esetén key-vel cserélje a sessiont. Kliens oldalon nincs forrás- vagy fixture-olvasás, számlálási timer, storage vagy saját elágazási logika. A TAM-02d/2 az eredeti Tamayura kék üvegfelületeiből, readerStage és bead stílusából indul ki. A setting balra zárt olvasási blokkjai, az egyetlen központi olvasófelület, a statikus üveggyöngy, a közeli kontrollok és a meglévő time-theme finom kék nappali/éjszakai változata új vizuális javaslat, nem lezárt arculati döntés. Nincs háttérillusztráció a natív playerben; a QA-lista ugyanazon átlátszatlan térben, tíz gyakorlat alá csoportosítva kínálja a 21 meglévő próbát. Valós Next/React és eszköz-UX review szükséges. A production build a route fordíthatóságát ellenőrzi, nem a sikeres audio- vagy UX-próbát.

TAM-02d/1: a Base ZIP nem tartalmaz MP3-at. A telepítő csak létezést és nem üres méretet ellenőriz; a tényleges lecsengést, hangfájl végi varratot és készülékes Web Audio működést nem igazolja. A vizuális arculat külön TAM-02d/2 patch, a hangmotor változatlan.

TAM-02d/2 helyi elfogadás: a setting és a kettős panel vizuális olvashatósága (a lejátszási logika nem változott), üveggyöngy a valóban csendes szakaszban, elég közel lévő de visszafogott kontrollok; nappali/éjszakai nézet, 390/420/425 és 320 px, landscape. A szakasz alatti rejtett óra nem jelenik meg; a setting névleges időzített időt jelez, nem teljes falióra-időt. A hangpróba és fizikai iOS/Safari külön OPEN.

## TAM-02d/3 — folyamat- és ablakpróba

- Operator d/2 riport: 213/213 TAM/legacy + 7/7 izolált KCL, tsc/lint/build PASS. A három hangos próba az operator beszámolója szerint sikeres; ez desktop hallgatási tapasztalat, nem fizikai iOS QA. A hangadapter nem változik.
- `?case=metta` (20 perc) és `?case=metta-single` (10 perc): egyetlen Készen állok után megérkezés, majd minden új jókívánság-szakasz authorált 25–30s vezetési idővel (a szakasz saját időtartamán belül), utána csak a jókívánságok. A hangjelzések megmaradnak, nincs Tovább a normál alapúton a lezárásig; az explicit nehezebb személy választási út változatlanul választható a natív modellen át. A `metta-clock` finom óra az aktuális holdra.
- Ellenőrzés: setting és az első kettős panel elfér-e az aktuális desktop ablakban; az indítógomb, Szünet, Lezárás, Kilépés görgetés nélkül látható-e; mobil portrait és landscape. Rendkívül szűk nézetben vagy nagyított betűvel az olvasási tér görgetése megengedett, az instrukció nem rövidül automatikusan. Valós Next/React és eszköz-QA még szükséges. A test-only meditáció nem szakmai véglegesítés.
