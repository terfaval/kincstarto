# Tamayura – egységes termék- és implementációs specifikáció

## 2026-12-14 – folyamatos vezetés és egyablakos player (TAM-02d/3)

Az operator a desktop hangpróbákat sikeresnek jelezte; a vizuális irány megfelelőbb, de a mettā ismételt, kötelező Tovább gombjai megszakították a jókívánságok kiterjesztését, a setting és a kettős panel pedig nem fért el egy ablakban. A folyamatos kísérés kifejezett szerzői mód, nem a `confirm` globális kikapcsolása. A natív (még nem publikált) Definition és Playback Plan `intro.advance` mezője az eddigi `confirm|auto` mellé `guided` értéket kap: a szakasz első authorált `visibilitySeconds` ideje alatt a vezetés a gyakorlási órával és a cue indításával párhuzamosan jelenik meg. A szakasz fix időzített, legalább 15s láthatóság, rövidebb a holdnál, nem előreléptethető, tartós tartalommal, choice nélkül; nem fedhet át eseménnyel. A 15s technikai alsó határ, nem olvasási sebesség vagy szakmai ajánlás; a szerző a tényleges szöveghez és eszközhöz választja az időt. A `confirm` továbbra is megerősítendő, a korábbi `auto` külön olvasási időt és nem lényegi szöveget jelent. A setting és lezárás továbbra is confirm; valódi választások és megállító instrukciók megmaradnak. Mettā default a korábbi előre feloldott `replace-with-friendly` út, az explicit `offer-at-entry` továbbra is elérhető a szerzői/session modellen keresztül. Minden 10/20/30 perces névleges profil változatlan. Az új olvasóablak viewport-méretű, fix fejléc és vezérlők, kompakt olvasási tér; hosszú szöveg, kis kijelző vagy nagyított betű esetén az olvasótér görgethető, nem rejtjük el vagy csonkítjuk az instrukciókat. Ez a kiegészítés felülírja az alábbi régi, kizárólag confirm/auto szabályt, amennyiben a `guided` kifejezetten authorált.

## 2026-12-14 – jóváhagyott player korrekció (TAM-02d/1)

Ez a kiegészítés elsőbbséget élvez az alábbi korábbi sprite-, hangkapu- és start-szabályokkal szemben az új natív playerben. A setting és az első gyakorlási instrukció az indítás előtt olvasható; egyetlen Készen állok gesztus indítja a meditációt és az aktuális gyakorlási órát. A megérkezés már a gyakorlat része, nem második start; a további lényegi új instrukciók és valódi választások megőrzik a szerzői megerősítést. Az összes jelhang szerepe megmarad, teljes eredeti lecsengéssel, nem 7 másodperces sprite-vágással. A hangindítás és a megfelelő gyakorlási határ együtt kerül kiadásra; a hang vége nem blokkolja az órát. A feloldás/betöltés valós késleltetését külön eszköz-QA vizsgálja. A hangalap folyamatos hurok, normál vagy rendezett korai lezárásnál fokozatos elhalkulás; a végleges befejező nézet csak a hangalap és a folyamatban lévő jelhangok vége után következik. A direkt kilépés azonnali. Hanghiba látható, nem generál új start- vagy hang-megerősítési kaput; a szükséges szöveges instrukció nem tűnik el. A régi 22 meditáció, legacy saját timer és assetek nem módosulnak ebben a patchben. Az új arculat külön TAM-02d/2.


**TAM-01–09 · v1.0 · 2026-12-12**
**Státusz:** implementációs kiinduló specifikáció; nem implementációs eredmény és nem publikálási engedély.
**Alap:** a közös tervezésben elfogadott A01–A17 standard, a korrigált B player-döntések, a C/D/E/F tervezési kör és a `kincstarto-main(1).zip` statikusan ellenőrzött állapota.
**A ZIP SHA-256:** `b455bb8b5e77ad48fd273926f9fbf6c81986d36e29a3aac6dadb69f3a714e574`.

## 0. Olvasási útmutató és hatáskör

- **Kötelező termékirány:** az elfogadott szakmai és UX-döntések, a régi Tamayura megőrzése, a KCL bizalmi és kiadási határai.
- **Tervezési default:** a jelen dokumentumban megadott mezőnevek, ID-k, állapotok, időkorlátok és fájlszerkezet. Ezeket a TAM-01 első lépésében a tényleges checkouttal összevetve kell rögzíteni; eltérés esetén dokumentált, kompatibilis megoldás szükséges. A szemantika nem egyszerűsíthető el.
- **Nem igazolt:** futó build, mobil hangfájlok, éles forrásállapot, teljes KCL elfogadási mátrix. A ZIP nem tartalmaz MP3-at. A tíz korábbi meditáció szerzői prototípus, nem kiadásra kész tartalom.
- **Kiadási engedély nincs:** éles adatot, blobot, távoli branchet, Vercel konfigurációt, forráskapcsolót, publikus projekciót ne módosíts automatikusan. Izolált tesztrepóban és fixture-munkatárban tesztelj. Ne cseréld le a folyamatban lévő KCL-01 munkát.

A dokumentumhoz tartozó `metta.contract-example.json` egy önálló, teljes szerkezetű **tervezési fixture**, nem végleges natív importfájl. A `CODEX_KICKOFF.md` az első fejlesztési egység konkrét indítási megbízása. A Codex a tényleges implementációs séma és tesztek verzióját a repóban rögzíti; a jelen dokumentum termék- és viselkedési követelmény, nem futtatható JSON Schema.

## 1. Termékhatárok

### 1.1 Három gyakorlási világ

| Világ | Feladat | V1 határ |
|---|---|---|
| Meglévő üveggyöngyök | Eredeti hangulati és kontemplatív meditációk | Megjelenés, kategóriák, szövegek, ID-k, hangalap, elérés és viselkedés megőrzése |
| Új authorált meditációk | Hagyományalapú és modern gyakorlatok | Saját szerzői modell, olvasott vezetés, választható támogatás, új közös runtime |
| Szabad meditáció | Egyéni szakaszok és hangok az aktuális munkamenethez | Admin és katalógusrekord nélkül, nem mentett új preset, meglévő presetek olvasási kompatibilitásával |

A belső üveggyöngyös kör maradjon érintetlen: alvás, stressz, fókusz, energia, speciális kategóriák és meglévő 22 meditáció. Az új belépési pont a körön kívüli bal és jobb ív. Az ívek tényleges geometriáját a meglévő komponensből kell levezetni; üres új katalógus ne jelenítsen meg látszatmeditációkat. A szabad meditáció helye UI-részlet, a meglévő saját meditációs bejárat kompatibilitásával. A három világ között nincs minőségi rangsor.

Az első verzióban nincs narráció, meditációs illusztráció, futásidejű AI-szöveggenerálás, kötelező teljesítménymérés, streak, személyes figyelemprofil, több napra mentett session, új módszer- vagy forrásadatbázis. A Tantien nevelde, a teljes publikus figyelmi böngésző és a régi 22 gyakorlat újraauthorálása külön későbbi projekt. A hagyományok és a gyakorlási utak nem jelentenek intézményi vagy tanítói jogosultságot.

### 1.2 Felhasználói élmény

Kiválasztás → meghívás → opcionális személyre szabás → setting → gyakorlás → lezárás → visszatérés. Az ajánlott konfiguráció egy érintéssel indítható. A beállítások az adott gyakorlat ismeretére vonatkoznak, nem a személy általános haladóságára. A felület csak a ténylegesen támogatott választásokat mutatja. A rendszer nem írja elő a személyes élményt, nem értékeli a gyakorlót, és nem következtet figyelmi képességére.

## 2. A – Authoring Standard v1.0 (A01–A17)

Az alábbi a jóváhagyott standard egységes, működési követelményekre fordított változata. Az authoring a GPT-ben történik; a Műhely a teljes javaslatot fogadja, ellenőrzi és minimálisan finomítja. A szerzői tudás nem a runtime kódjában él.

### A01 – Hagyománybeli identitás
A gyakorlat konkrét eredetét, iskoláját vagy modern módszerét kutatni kell. Azonosítsd a megőrzendő lényegi elemeket, a változatokat és a szükséges előfeltételeket. A felhasználó által hozott részlet kiindulópont, nem kutatási határ. Ne hagyj ki fontos légzési, kéztartási, testi vagy szándékbeli elemet pusztán azért, mert a részlet nem említi. Ne adj hozzá automatikusan idegen módszert sem. Külön jelöld a hagyománybeli kontextust és a Tamayura-adaptációt. Modern módszereknek ne tulajdoníts hamis ősi eredetet. Önállóan nem hozzáférhető, beavatáshoz vagy tanítóhoz kötött gyakorlat ne kerüljön ilyen formában publikálásra. A forráshelyek legyenek visszakereshetők, a szakmai ellenőrzés állapota valós.

### A02 – Magyar nyelvi és kulturális hozzáférhetőség
Természetes, közvetlen magyar instrukció. A szükséges hagyományos fogalom maradhat, rövid gyakorlati jelentéssel. Ne legyen szükségtelen előadás, egzotizálás, költői túlzás vagy előírt élmény. A szöveg önmagában olvasva, narráció nélkül működjön. A teljes és rövidített instrukció ugyanazt a lényegi feladatot közvetítse. A megszólítás, számosság, névmás, ragozás és a választott horgonyhoz illeszkedő szöveg szerzői felelősség.

### A03 – Teljes értékű setting
A setting módszerspecifikus: testhelyzet, támasz, kéztartás, száj/nyelv, tekintet/szem, légzés, érzékszervi viszonyulás, környezet és mentális szándék – ahol releváns. A lényegi, adaptálható és kontextuális elemeket megkülönböztetjük. A hagyományos ce órája például Wang mester gyakorlatában elhagyható a Tamayura gyakorlási útvonaláról; a természetes légzés és a pontosan dokumentált kéztartás nem maradhat ki indokolatlanul. A történeti kéztartás konkrét változata további ellenőrzést igényel. Az adaptálható ülés lehet székes; ne legyen fájdalmas vagy kényszerített testhelyzet.

### A04 – Figyelmi horizont
Minden meditáció saját profilja tartalmazza a tárgytartományt, figyelmi szerepet, szerkezetet, szélességet, élességet, műveletet, szándékot, folytonosságot, terhelést és külső támaszt. A horgony opcionális: nem tárgyközpontú ülés is leírható. A fenntartott feltétel nem azonos a folyamatos aktív figyelemmel. A meditáció egészének besorolása és szakaszainak konfigurációja különbözhet.

### A05 – Figyelmi partitúra
A szerző megtervezi a horgonyok bevezetését, fenntartását, váltását, rétegzését, háttérbe kerülését és feloldását. A setting, a mentális művelet és a rendszer támogatása külön réteg. A partitúra a feladatot ábrázolja, nem azt, hogy a gyakorló ténylegesen mit élt át. A vezetési események miatt nem szükséges egy folyamatos figyelmi feladatot mesterségesen szakaszokra darabolni.

### A06 – Terhelési dramaturgia
Figyelmi, kognitív, imaginatív és érzelmi terhelés külön vizsgálandó. A felidézés, számolás, elemzés és párhuzamos fókusz több erőfeszítést igényelhet; ne halmozzunk feladatot elmélyülési tér nélkül. Az időtartam, a horgonyok száma és a figyelem szélessége nem általános nehézségi pontszám. A közvetlenül hozzáférhető példák különösen hasznosak az első belépésnél. Az analitikus meditációnál már egyetlen kérdés is teljes értékű gyakorlat lehet.

### A07 – Többszintű belépés
Az önállóan hozzáférhető meditációknál vizsgáld az első találkozás, az ismerős és az önálló gyakorlás igényeit. A lényegi módszer nem változik pusztán a támaszok ritkításától. A rövidítés nem hagyhat el biztonsági vagy módszerazonossági feltételt. A rövid és hosszú időtartam független a tapasztalati módtól. Nem minden gyakorlás alkalmas első meditációnak; a teljes Tamayura rendelkezzen könnyen hozzáférhető belépési ponttal.

### A08 – Figyelmi támaszok
Támogatható: teljes instrukció, együtt kísért művelet, indítási támasz, állandó szöveg vagy kérdés, rövid emlékeztető, setting-körbejárás, megtanult hangjelzés, alternatív támpont, teljes csend. Nem kötelező mindet használni. A légzésszámlálás első ciklusában az automatikusan váltakozó szám vizuális támasz, nem valódi légzésérzékelés és nem kötelező ritmus; utána szöveges indítási támasz, majd önálló gyakorlás. Ne kérj számváltó gombnyomást.

### A09 – Szöveges rétegek
A tartós mantra, mettā-jókívánság vagy kérdés és a dinamikus vezetés független. Bevezetéskor előbb a vezetés, majd a tartós tartalom; gyakorláskor csak a tartós tartalom; emlékeztetőkor előbb a tartós tartalom, majd a vezetés. Egyfelületes módban a vezetés ideiglenesen elfedi az alap tartalmat, amely az esemény után visszatér. Az olvashatóság és a nyugalom elsődleges.

### A10 – Időzítés és ritmus
Időzített, saját tempójú és ciklikus feladatok. A megerősítendő új instrukció olvasási ideje nem része a csendes gyakorlásnak. A rövid emlékeztető szerzői szándék szerint megállíthatja a gyakorlási órát, vagy párhuzamosan jelenhet meg, ha nem nélkülözhetetlen. Önálló időzésnél nincs mesterséges „Elidőzöm” gomb; interakció valódi változást jelöl.

### A11 – Személyes konfiguráció
Csak az adott lejátszásra vonatkozik. A szerző határozza meg az idő-, vezetés-, hang-, megjelenítés-, mantra-, horgony-, felbontás- és útvonalválasztás szabadságát. Saját mantra csak ahol a módszer engedi. A vezetés alkalmazkodását előre megírt változatokkal vagy pontos behelyettesítési szabályokkal biztosítsd, ne futásidejű AI-val. A saját szövegek nyelvtani alakjait ne próbáld automatikusan kitalálni.

### A12 – Csend és hangjelzések
A csend elsőrangú tartalom. A hangjelzés szemantikai szerepe legyen ismert: kezdet, opcionális emlékeztető, új instrukció, váltás, zárás. Ha megtanult figyelmi műveletre utal, ezt előzetesen ismertetni kell. Az új gyakorlatoknál alapból nincs atmoszférikus hangalap; a régi meditációk folyamatos hangalapja és hanglogikája érintetlen. A szabad meditációban a hangválasztás felhasználói lehetőség.

### A13 – Személyes tapasztalat és biztonság
A meditáció nem vizsga. Ne ígérj kötelező élményt, terápiás eredményt vagy igazolatlan fiziológiai hatást. Az energetikai fogalmak hagyománybeli kontextusban szerepeljenek. A kényelmetlen helyzet, túlterhelő felidézés vagy légzésfigyelés esetén legyen alternatíva, megszakítás vagy lezárás. Mindig elérhető az azonnali kilépés. Ne kényszeríts légzésritmust, légzésvisszatartást vagy gondolatelnyomást. Ne kérj be személyneveket, személyes emlékeket vagy felismeréseket.

### A14 – Authoring és QA
Teljes magyar szöveg, identitás, setting, figyelmi profil, partitúra, alternatívák, időzítések, hangok, minden érvényes útvonal és lezárás. Külön szerkezeti, runtime és szakmai review; valós idejű privát próba a kiadási elfogadás előtt. A GPT eredménye javaslat, nem elfogadott tartalom. A Műhely nem válik elsődleges kézi kompozíciós eszközzé.

### A15 – Figyelmi felbontás
A szerző előre authorált, tágabb vagy finomabb horgonycsoportokat adhat. A body scan lábfej-szakasza például bontódhat lábujjakra, talpakra, sarkakra. A felbontás és az időtartam összehangolt, nem numerikus készségpontszám. Automatikus új horgonygenerálás nincs.

### A16 – Hozzáférhető alternatívák
Más testhelyzet, közvetlen érzékleti példa, verbális támasz vagy egyszerűbb megközelítés ott, ahol a módszer engedi. Ha az alternatíva megváltoztatja a lényegi módszert, külön authorált változatként és megfelelő identitással jelöld (pl. vizuális patak helyett verbális defúzió). Nem minden akadály oldható meg több szöveggel.

### A17 – Terhelési és útvonal-integritás
Minden engedélyezett konfigurációból és in-session döntésből teljes, koherens gyakorlás jöjjön létre. Nincs hivatkozás kihagyott vagy még be nem vezetett horgonyra, hiányzó mantraalakra vagy nem választható szakaszra. A változatok a releváns settinget, integrációt és lezárást is magukkal hozzák. A szerkezeti validáció nem helyettesíti a szemantikai ellenőrzést.

## 3. D – Natív contract és közös playback modell

### 3.1 Rétegek és felelősségek

1. `MeditationDefinition`: teljes, verziózott szerzői tartalom. Privát adattárban forrásokkal és review-val. Kiadáskor csak explicit publikus mezők.
2. `SessionConfiguration`: a jelen lejátszás választásai; a Definition revíziójához kötve. Csak memóriában/session élettartama alatt. Nem katalógusmódosítás, nem szerveroldali személyes rekord.
3. `resolveSession(definition, config, audioCatalogue)`: tiszta, determinisztikus feloldás. Alapértékek, variánsok, horgonyok, időprofil, szövegek, cue-policy és ágak feloldása; hibák strukturáltan. Nincs hálózat, AI vagy UI. A szabad konfigurációhoz külön `resolveFreeSession` adapter.
4. `PlaybackPlan`: a player kizárólag konkrét szöveget, időzítést, választást, hangot és érvényes célpontot kap; a runtime nem értelmezi a hagyományt. A szerzői forrásjegyzet nem része a tervnek. A még meg nem hozott in-session döntés mindkét előre feloldott ága szerepelhet.

A runtime és a resolver nem módosítja a Definitiont. Az objektumok verziója független a szerzői revíziótól. A szerzői revízió és hash a workspace által hitelesített, nem a GPT által megállapított érték.

### 3.2 Verziók és alapadatok

Javasolt natív formátumok (TAM-01-ben rögzítendők): `tamayura.meditation.v1`, `tamayura.session.v1`, `tamayura.playback.v1`, `tamayura.free-session.v1`, `tamayura.path.v1`, `tamayura.result.v1`. A közös Startup manifest változatlan `kcl.startup.v1`. A példafájl `tamayura.meditation.v1-draft` jelölése direkt nem éles importformátum. Tilos régi `data/meditations` JSON-t új natív típusnak feltüntetni. Ismeretlen sémaverzió: explicit hiba; nincs csendes konverzió.

Minden helyi ID stabil, egyértelmű scope-ban egyedi, biztonságos ASCII slug. Katalógus ID-t a task jelöl ki vagy új feladatnál ellenőrzött javaslatból foglal a szerver. A horgony- és szakasz-ID külön névtér; minden hivatkozás típusa egyértelmű. Időmérték egész másodperc a Definitionban, a runtime belsőleg milliszekundumot használhat. A szövegek plain text; sem HTML, sem futtatható kód. A size/length/max-branches/max-events limiteket a TAM-01 dokumentálja, fail-closed módon. Javasolt induló limit: Definition max. 512 KiB, 100 node, 500 esemény, max. 8 opció egy választásnál; indokolt eltérés csak dokumentálva. Szabad meditáció meglévő limitek szerint (lásd E).

### 3.3 Definition mezőmodell

| Blokk | Kötelező szemantika |
|---|---|
| `schema`, `identity` | ID, cím, magyar nyelv, origin (`traditional`/`modern`), hagyomány/modern eredet, módszer címkéje, meghívószöveg, hozzáférhetőségi jelzés és releváns környezeti tájékoztatás |
| `editorial` | források (szerző/cím/kiadás vagy URL, hely/pont, mire támaszkodik), ellenőrzési állapot, essential elements ID+leírás, adaptációs döntések és előfeltételek, szakmai QA jegyzetek |
| `attention` | közös tartomány/szerkezet/művelet/szándék, szélesség, élesség, négy kvalitatív terhelési dimenzió + indoklás |
| `anchors` | saját ID, név, tartomány, tartós tartalom vagy phrase form hivatkozás; nincs központi horgonytár |
| `score` | entry/closure/earlyClosure ID; szakaszok és explicit kapcsolatok; konfigurációnként feloldható útvonal; setting és lezárás ugyanitt |
| `variants` | időprofilok, phrase setek, választható szakaszcsoportok, előre megírt helyettesítések/felbontások, útvonal-változatok |
| `preferences` | engedélyezett opciók, alapértékek, alkalmazhatóság és függőségek; nincs tetszőleges feltételprogram |
| `audio` | háttérhang politika és eseménytípusonkénti cue binding a valódi készlethez, szükségesség és hibaút |

Kötelező szakaszmezők: `id`, `role` (`preparation`, `practice`, `closure`), `label`, `attentionState`, `intro`, `practice`, `next` (lezárásnál `null`). `attentionState` helyi horgony-refek szereppel és setting/szándék állapotával, `operations`, `breadth`, `resolution`; nyitott ülésnél üres aktív horgonylista megengedett. Egy instruction, anchor vagy event opcionális volta explicit, soha nem következtethető csak a hosszából. A kötelező elemekhez kapcsolható `essentialRefs` lista, amelynek minden teljes útvonalon fedezettnek kell lennie (az azonnali kilépés kivételével; a korábbi befejezésre saját feltételek vonatkoznak).

`intro`: `null` vagy `full`, `short?`, `independent?`, `advance: confirm|auto`, `visibilitySeconds?`, `essentialRefs[]`, `soundRole?`. Lényegi új feladatnál `confirm`. Automatikus csak nem nélkülözhetetlen rövid támaszhoz, pozitív olvasási idővel. Önálló mód feloldása `independent → short → full`; rövid mód `short → full`; lényegi szöveg nem tűnhet el. A változatok szemantikai ekvivalenciáját ember ellenőrzi. Nem létező változat nem üres string.

`persistentContent`: `null`, `{type:"text", lines:[...]}` vagy `{type:"phraseSet", form:"self|singular|plural|universal"}`. Állandó tartalom csak az adott szakaszhoz tartozik, az intro és a reminder alatt a megjelenítési mód szerint látható. A következő horgonyra váltás atomikusan cseréli. Saját mondatoknál az adott útvonal összes szükséges alakja kötelező; külön univerzális alak, ha az általános többes szám nem megfelelő. Nem alkalmazható mező elmarad, nem `notApplicable` pseudo-érték. Ismeretlen vagy tiltott felhasználói értéket reject; csak explicit inapplicable mező elhagyása engedélyezett, dokumentált eredménnyel.

`practice` diszkriminált unió:
- `{mode:"none"}`: setting/lezárás tisztán olvasási szakasza.
- `{mode:"timed", durationKey:"..."}` vagy explicit `durationSeconds`, pontosan az egyik; `allowEarlyAdvance?` csak authorált engedéllyel.
- `{mode:"selfPaced", estimatedSeconds?:positive, advanceLabel:string}`: nincs automatikus lejárat; becslés nem hard deadline.
- `{mode:"sequence", items:[{text,seconds}], repeatCount:positive-int}`: véges, előre időzített számsor vagy egyéb támasz. A korábbi `cycleBased` fogalmat a sequence + önálló ciklus saját tempójú vagy időzített gyakorlás fejezi ki; nem kell külön érzékelő vagy számlálómotor. A teljes sequence idő része a gyakorlási időnek, nem kényszerített légzésritmus. Ismétlés felső határ rögzített, egymásba ágyazott tetszőleges script nincs.

`events[]`: egyedi ID, `at` (`seconds` vagy `fractionOfPractice`, pontosan egyik), `required`, text vagy már megismert hangos cue, `visibilitySeconds`, `pausePracticeClock`, `advance` (`auto|confirm`), `soundRole`. Fraction 0< f <1; időprofil feloldásnál másodpercre lefelé kerekít, majd 0<at<duration ellenőrzés. Explicit másodperc is csak belső tartományban; start/end külön hook. A lényegi új instrukció megállítja a gyakorlási órát és megerősítést kér; nem kötelező, párhuzamos emlékeztető nem hordozhat szükséges új módszerelemet. A self-paced esemény a tényleges aktív gyakorlási idő abszolút másodpercéhez igazodik; a becsült időből nem számítunk törtet. Választáskor vagy korábbi továbblépéskor a még nem esedékes események megszűnnek; kötelező eseményt nem lehet így megkerülni. Átfedő, egyidejű vagy egymást zavaró események a v1-ben reject (kivéve explicit egyetlen összetett esemény). Sequence esetén a számváltások beépített időpontok, külön reminder nem fedheti őket el.

`next`: egy szakasz-ID vagy `null`; `choices[]` konkrét felirat, cél-ID és explicit választási pont (`beforePractice`/`duringPractice`/`afterPractice`). `beforePractice` csak megerősítés után indul, alternatíva esetén új intro. Minden alternatíva konkrét authorált szakasz/út, nem futásidejű szöveggenerálás. A default sorrend a score kapcsolatai, nem az objektumtömb sorrendje. Előzetes választásnál a resolver megszünteti a kihagyott node-okat és újraköti a jóváhagyott éleket. Visszalépés/ismétlés explicit felső korláttal (pl. alternatív példa ↔ eredeti kérdés); saját tempójú időzés nem gráfciklus. Minden normál ág elérhető lezáráshoz vezet; minden aktív állapotból elérhető early closure és közvetlen exit. A játékos választását nem helyettesíti a timer.

### 3.4 Variánsok és feloldási szabályok

- Időprofilok: konkrét szakaszonkénti időkulcsok, omit-lista, alapértelmezett profil. A feloldás ellenőrzi a teljes időt, a választott csoportok és alternatívák időértékét. Alternatíva megtarthatja az eredeti szakasz időkulcsát; külön idő esetén a tényleges összeg látható. Nincs automatikus arányos skálázás v1-ben, kivéve külön authorált korlátos szabályt.
- Horgonyválasztás: explicit csoporttagok, minimum/maximum, default, szerzői sorrend megőrzése, integráció/lezárás kompatibilitása. A több részre bontás egy előre authorált szakaszcsoporttal történik. Minden érvényes választásnak konkrét tervet kell adnia; hiányzó ág invalid. Ne kombináljunk függetlennek látszó, de össze nem illő variánsokat.
- Phrase set: az egyéni szöveg megadása nem kötelező; ahol engedélyezett, a szükséges alakok külön mezők, trim után nem üresek, hosszkorláttal. Nem küldjük hálózatra. A cél (pl. jóindulat) és a szerzői megkötések láthatók; automatikus validátor nem igazolja a szöveg spirituális megfelelőségét. A kiejtési segéd és jelentés authorált, nem automatikusan generált.
- Reminders: `all|essential`; opcionális események eltávolítása az időtartamot nem rövidíti. `independent` módban default essential, de explicit szerzőileg engedett választás felülírhatja az opcionális alapértéket. Szükséges cue és instrukció nem kapcsolható ki egyszerű emlékeztető-szűréssel. A hanghiba kezelése külön biztonságos út.
- Megjelenítés: `single|dual` ott, ahol van tartós tartalom. A clock `hidden|subtle|exact`, alapból hidden. A feloldott terv tartalmazza az effektív értékeket, nem csak a felhasználói override-okat.
- Session revision: Definition ID+hash ellenőrzése; új revízióra nem cserélünk folyamatban lévő tervet. Hibás vagy elavult config esetén ajánlott beállításokkal újraindítható, de nincs csendes, részleges feloldás.

### 3.5 PlaybackPlan: végrehajtási szerződés

Top-level: `schema`, `source` (kind `authored|free`, ID/revision/hash ha releváns), `entryNodeId`, `closureNodeId`, `earlyClosureNodeId`, `nodes[]`, `presentation`, `audio`, `durationSummary`. Minden node konkrét feloldott szöveggel, practice idővel vagy becsléssel, event offsettel, choices/next célponttal rendelkezik. Nincs unresolved durationKey, phraseSet-ref, source URL vagy authoring-only mező. A hang binding ellenőrzött asset/cue ID és repeat; nem tetszőleges URL. Az összegzés külön mutatja a garantált időzített gyakorlást, opcionális ágak tartományát, saját tempójú részt és becslést, nem állít hamis pontosságot. A private QA fixture ugyanezt a formátumot használja, külön nem publikálható forráseredettel.

### 3.6 Mettā referencia és javítások

A mellékelt fixture a `Határok nélkül` 10/20/30 perces csendes útjait írja le. Rövid: 60+120+120+120+60+120=600s; standard: 120+180+240+180+180+180+120=1200s; hosszú: 120+300+300+300+300+240+240=1800s. A nehezebb személy helyett ugyanakkora idejű kedves személy szakasz választható. Az univerzális jókívánság külön nyelvtani alak. A standard alapút és a rövidítő mechanizmus referenciája nem helyettesíti a szakmai forráskutatást. A fixture cue bindingjei a repó deklarált ID-it használják szemléltető defaultként, nem hallás alapján jóváhagyott hangokként. Szerzői UX-szabály a TAM-02 tulajdonosi próba alapján: a vezetés nem hivatkozhat még be nem mutatott figyelmi tárgyra, jókívánságra vagy mantrára; az első használat előtt egyértelműen jelenjen meg a szükséges szöveg. Elfogadás/kiadás tilos, amíg pending forrás- és hangellenőrzés állapotú.

## 4. B – Player: állapotmodell és UX

### B01–B03 – Belépés és megjelenítések
Meghívó: cím, rövid szándék, eredet, ajánlott idő, testhelyzet és releváns tájékoztatás. Elsődleges gomb: ajánlott gyakorlás indítása. Haladó panel opcionális, csak támogatott beállítások. A vizuális állapotok: instrukció, tartós horgony, csend, saját tempójú választás. Az utóbbi nem külön vizuális motor. A meglévő Tamayura arculatból indulj; a korábbi zöld/sötét vázlat nem pixelpontos designkötelezettség. Kép nélküli, nyugodt felület; nincs pulzáló vagy légzést diktáló dekoráció.

### B04 – Olvasás és időmérés
A player állapotát tiszta reducer/state machine és monoton időforrás vezesse. Javasolt állapotok: `idle`, `opening`, `intro`, `practice`, `event`, `choice`, `closure`, `finished`, `exited`; pause mint az aktuális állapotot megőrző ortogonális felfüggesztés. Hibás vagy elavult timer callbacket run-token zárjon ki. Az aktuális node, event ID, eltelt aktív practice idő, pending cue és visszatérési állapot explicit. Nem kell minden állapothoz önálló oldal.

| Esemény | Következő viselkedés |
|---|---|
| Start | User gesture-ben audio unlock; nyitóhang ha van; entry intro |
| Intro megerősítés | A releváns cue lejátszása/indítása után, a szükséges olvasás befejeztével practice indul |
| Opcionális párhuzamos event | Átmeneti szöveg, a practice óra tovább fut, végén tartós tartalom visszatér |
| Megállító event | Óra megáll, szöveg authorált olvasási ideje vagy confirm, majd ugyanazon practice pont folytatódik |
| Timer elérte a határt | Egyetlen, determinisztikus boundary; nem dupla cue vagy két továbblépés |
| Saját tempó / választás | Csak megengedett cél; ha új figyelmi feladat, új intro |
| Normál vég | Closure, szerzői lezárás, záró hang, minimalista finished |
| Korábbi befejezés | Early closure; azonnali kilépés külön, mindig elérhető |
| Pause / app hidden | Aktív óra és hang/cue felfüggesztése; nincs automatikus felzárkózó eseménysor |
| Resume | Felhasználói művelet; az aktuális, korábban látott instrukció vagy practice pont folytatódik |
| Exit/unmount | Timerek, event listener, wake lock és hang erőforrások felszabadítása; késő callback hatástalan |

A teljes session eltelt ideje külön a tényleges gyakorlási időtől. A megerősítendő intro, kötelező megállító event, előkészítés és lezárás nem számít bele a csendes/timed practice időbe. Cue idő kezelését explicit teszteld: ha a hang lezár egy szakaszt, ne indítsd meg kétszer az új szakaszt, és a következő kötelező instrukció ne tűnjön el. A párhuzamos cue nem indít önkényes extra szünetet. Self-paced szakasz tényleges ideje eltérhet a becsléstől. A hidden óra nem látható; pontos módban egyértelmű legyen, hogy szakaszidő vagy összidő (alapértelmezett javaslat: aktuális timed szakasz). Nincs hátralévő idő visszaszámlálás self-paced résznél.

### B05 – Kettős mantra és vezetés

| Szakasz | Desktop / landscape olvasási sorrend | Mobil portrait | Egyfelületes |
|---|---|---|---|
| Bevezetés vagy új horgony | Bal: vezetés; jobb: mantra | Vezetés fent, mantra lent | Vezetés, confirm után mantra |
| Önálló gyakorlás | Csak mantra, középre rendezve | Csak mantra | Mantra |
| Emlékeztető | Bal: mantra; jobb: vezetés | Mantra fent, vezetés lent | Ideiglenes vezetés, utána mantra |
| Csend tartós tartalom nélkül | Nyugodt üres felület | Ugyanaz | Ugyanaz |

Ne jelenjen meg üres félpanel önálló mantrázáskor. Az átmenet vizuálisan nyugodt; a mantra nem cserélődik másik szövegre, amíg a horgony nem változik. A mobilos elrendezés a tartalom olvashatóságához igazodik, ne legyen horizontális scroll vagy szükségtelen oldalszintű görgetés. Képernyőolvasó DOM-sorrend az aktuális prioritást kövesse; opcionális event ne okozzon agresszív fókuszváltást. Kontraszt, billentyűzet, fókusz-visszaállítás, csökkentett mozgás, érintési célméret ellenőrzendő.

### B06 – Hangrendszer
A meglévő cue-k: `bells`, `cymbal`, `windchime`, `singing-bowl-hit`, `bell-hit-crown-chakra`, `bell-hit-root-chakra`; külön nyitóhang az `opening-signature` útvonalon, nem választható normál cue ID. A `custom-meditation-cues.ts` sprite: `/audio/timer/meditation-sprite.mp3`, 7s klip, 9s slot, 63–153s néma zóna; a user gesture-rel indított egy médiaforrás folyamatos használata a meglévő iOS-megoldás. Tartsd meg vagy igazolt regressziómentes adapterrel használd. Nincs kitalált asset. A hangok pontos szerepkiosztását a valós hangok meghallgatása után kell elfogadni; szerzői cue-role → készlet ID feloldás. V1-ben a meglévő hangalap és cue két logikai réteg; új authorált meditáció alapból háttér nélkül, szabadban választott ellenőrzött loop, legacy eredeti audio map. Ütközés, hangerő és unlock teszt; ne állítsd, hogy a ZIP alapján a hanglejátszás igazolt. Hiányzó audio: jól látható, nyugodt fallback; kötelező átmenetnél szöveg+confirm, ne automatikusan ugorjon át; a kiadási QA blokkolja hiányzó kötelező assetet.

### B07–B08 – Saját tempó és számolás
Csak valódi cselekvést jelölő felirat: Tovább, Másik támpontot kérek, Befejeztem a málákört, Lezárom. Az analitikus kérdés alapból időzés, nincs redundáns Elidőzöm. Ha vizsgálódásról stabilizálásra való tényleges váltás szükséges, külön authorált instrukció/út. A választott kérdések száma független a haladóságtól. A számolásnál automatikus számsor az első kísért ciklusban, kényelmesen választható közelítő ritmus; nincs légzésmérés vagy számonkénti koppintás. A természetes légzés elsőbbsége explicit, a ritmus kihagyható. Az indítási támasz szöveg, szám nélkül. A rendszer ne állítsa, hogy tudja, mikor ért a gyakorló ténylegesen tízig. A ritmusértékeket tényleges privát próba alapján kell véglegesíteni.

### B09–B12 – Preferenciák, csend, pause, lezárás
A lejátszás előtt feloldott terv; session közbeni előre authorált választások engedélyezettek. Az egyfelületes/kettős mód session-preferencia. Alapból rejtett idő; opcionális statikus/finom körív vagy pontos timer. Background/lock esetén default pause, nincs esemény-catchup, a folytatás explicit. Wake lock best-effort, hiánya nem akadályozza a kilépést. Nem mentünk több napra lejátszást. A befejező nézet minimalista, nem kér értékelést és nem mutat pontszámot; az authorált normál/korábbi lezárás megelőzi. Közvetlen exit mindig lehetséges, még pause, intro, hanghiba vagy choice állapotban is.

## 5. E – Szabad meditáció

A jelenlegi saját meditáció belépési pontját használja. Az egyetlen szakasz az egyszerű default; javasolt 20 perc, beállítható záró hang, nyitóhang opcionális. A felhasználó hozzáadhat, törölhet és sorrendezhet szakaszokat; perc/másodperc, szakaszvégi cue vagy csend, repeat (haladó), opcionális állandó szöveg/mantra (haladó). Globális háttérhang vagy csend, idő láthatósága. Nincs admin, szerzői review, távoli mentés, új preset írás vagy kötelező hosszú űrlap. A default csak tervezési kiindulás, nem kötelező 20 perc. Tulajdonosi pontosítás (2026-12-16): a publikus alapbeállítás később adminból szerkeszthető, közösen kiadott konfiguráció legyen; a publikus felhasználó külön, teljesen üres szerkesztőből állíthat össze aktuális munkamenetre szóló saját gyakorlást. A böngészőhelyi legacy default nem válik automatikusan közös alapbeállítássá. TAM-03a a publikus konfigurátort és a közös lejátszót köti be a 20 perces verziózott kezdőbeállítással; TAM-03b a helyi közös admin default mentését és natív admin playbacket valósítja meg: kizárólag a meglévő, külső KCL Műhelyben, a `tamayura/free-default.json` fix kulcson, hitelesített same-origin admin írással, native FreeSession/PlaybackPlan validációval, bájthash-alapú CAS-sal és readbackkel. A helyi admin és public ugyanazt a validált objektumot olvassa; még nem mentett helyi objektumnál a verziózott kód-default az induló állapot, hibás objektumnál nincs csendes helyettesítés. A normál/production nézet egyelőre a verziózott defaultot olvassa, nem nyit helyi fájlírást vagy Blob-útvonalat. A módosított helyi alapbeállítás éles, repo-projekcióba történő kiadása a TAM-08 explicit kiadási kapuhoz tartozik, nem automatikus admin mentés. A publikus egyszeri szerkesztésben nincs gyakorlás- vagy szakasznév-mező: a terv címe Szabad meditáció, a szakaszcím az aktuális sorrendből képződik. TAM-03B-P03: az admin legfeljebb 50 elnevezhető gyakorlást menthet, szerkeszthet, indíthat és külön jelölheti ki a public alapot. A helyi fix objektum a tamayura.free-preset-library.v1 sémát kapja, egyetlen defaultId-val, stabil ID-kkal, presetenként szigorú FreeSession/PlaybackPlan validációval; a korábbi egyetlen FreeSession objektum változatlanul bekerül az olvasott gyűjteménybe, a lemezformátum csak explicit mentéskor változik CAS és backup mellett. Az aktuális alap nem törölhető, előbb másikat kell választani; másik preset mentése nem változtatja az alapot. A régi böngészőhelyi mentések az admin listában jelennek meg, csak explicit másolatként kerülnek a Műhelybe, az eredeti byte-ok változatlanok. Public saját szerkesztőben nincs legacy lista, üres szakaszlista, kikapcsolt nyitóhang, csend, rejtett óra; legalább egy szakasz hozzáadása után indítható. A public csak a kijelölt configot kapja, nem a teljes admin gyűjteményt. Admin előnézetéről a nem mentett konfigurációhoz lehet visszatérni. Az első kiadás időzített szakaszokra szorítkozhat; szabad self-paced külön opcionális későbbi bővítés, nem feltétele az első vertikális szeletnek.

A meglévő `custom-meditation-types.ts` limitek: 15–7200 másodperc/szakasz, legfeljebb 20 szakasz, 1–8 cue ismétlés (null cue-nál 1), korábbi preset max. 50. Ne csökkentsd csendben a kompatibilis repeat maximumát 3-ra. Az új session teljes időtartama a szakaszidők összege, a cue-k/olvasás ideje külön. A `FreeSession` új ID-je csak futásidejű, a szöveg nem személyes profil. Hibás, üres, negatív, túl hosszú vagy ismeretlen cue config ne induljon el. A teljes szakaszlista és cue választás a resolveren keresztül ugyanarra a PlaybackPlan motorra kerül.

Régi localStorage: `kincstarto.customMeditations.v1`. A `parseCustomMeditations` és a meglévő legacy cue aliasok (`accent_chime_soft_02`→`bells`, `accent_resonance_airy_01`→`singing-bowl-hit`) olvasásban megmaradnak. Korábbi beállítás betöltése másolatot képez, sem automatikus törlés, sem átírás, sem sync. Sérült preset esetén tájékoztatás, az eredeti bájtok változatlanok. Ellenőrizd a mount-time default initialization régi írásait is: az új UI nem érintheti a legacy kulcsot. A régi presetek tárolási sémáját ne konvertáld háttérben. Friss oldalon az új konfiguráció nem kerül vissza automatikusan. Pause/resume/restart és cue/wake-lock regresszió tesztelendő.

## 6. C – Tamayura Műhely és GPT-adatcsere

### 6.1 Információs architektúra

- **Áttekintés:** 22 legacy külön jelölve, új authorált rekordok státusz/revízió szerint, figyelmi lefedettség. Szűrők eredet, hagyomány, szándék, tárgy, szerkezet, idő és terhelés; kiválasztott cellából új authoring feladat. Üres cella szerzői lehetőség, nem kötelező pótlás. A legacy besorolás hiányát ne jelentsd nulla figyelmi lefedettségnek.
- **Meditációk:** kereshető bal oldali katalógus, jobb oldali munkaterület; részfülek Partitúra / Szövegek / Változatok / QA. A kijelölt szakasz teljes és rövid instrukciója, anchor/role, timing, event, audio és átmenet együtt látszik. Konfigurációváltással tényleges resolver preview, idő és út újraszámolva; eredeti és feloldott nézet elkülönítve. Saját tempójú szakaszt a grafikon ne ábrázoljon hamis fix idővel. Források és adaptációs jegyzet az adatlapon. Hiba esetén konkrét mező/node és üzenet, nem csak általános piros jelzés.
- **Útvonalak:** a meditációk közötti opcionális szerzői gyakorlási utak, nem azonos a meditáción belüli route-tal. Natív `path` rekord: ID, cím, szándék, rövid leírás, sorrendezett stabil meditationId-k és opcionális átmeneti szöveg; csak létező, megfelelő állapotú meditációk. Nincs automatikus haladási rangsor, kötelező user tracking vagy útvonalspecifikus runtime. Privát path hivatkozhat tervezetre, publikus csak azonos kiadásban elérhető meditációkra; eltávolítás esetén explicit függőségi hiba.

Desktop: katalógus és főpanel, a részletes ellenőrző felület csak szükség esetén. Mobil: lista → adatlap → kontextusos visszaút az aktuális draft ID-hoz, függőleges partitúra-szakaszlista. Javasolt útvonalak `/admin/tamayura`, `/admin/tamayura/meditations`, `/admin/tamayura/paths`, `/admin/tamayura/legacy`; ne hozz létre párhuzamos adminrendszert. A meglévő `/admin/meditations` alias továbbra is működik. Közös `/admin/kcl-release` és meglévő admin auth. A legacy editor read-only a KCL helyi módban (mind UI, mind szerver), amíg nincs jóváhagyott migráció; ne maradjon direkt repóíró kerülőút. A normál legacy publikus olvasás nem változik.

### 6.2 Figyelmi szótár és mátrix
Közös kontrollált értékek v1: domains `body, breath, sound, sight, touch, person, living-beings, verbal, mantra, thought, concept, imagery, environment, open-field`; structures `stable, sequential, layered, cyclic, expanding, dissolving, open, alternating`; operations `sense, sustain, return, repeat, recall, investigate, expand, release, stabilize`; intentions `collect, presence, benevolence, devotion, insight, release`; breadth `point, local, broad, open, variable`; resolution `broad, detailed, fine, variable`; roles `primary, secondary, background, maintained-condition, released-content`; load levels `low, moderate, high, variable` + note. A lista induló szerzői szótár, nem tudományos skála; verziózott, bővíthető, nem külön CRUD entitás. A konkrét horgonyok és műveletek a meditáció saját rekordjában maradnak. A mátrix a tényleges szakasz- vagy authorált profil-párokból származzon, ne vak Descartes-szorzatból; deduplikálás meditationId szerint. Mutasd a besorolás forrását, a privát/publikus scope-ot és az unclassified rekordokat. Egyedi szöveges szerzői megjegyzés nem hoz létre automatikusan új szótári kategóriát.

### 6.3 Startup / Result

Feladattípusok: `new-meditation`, `revise-meditation`, `expand-coverage`, `author-path`. A coverage feladat szerzői célt ad, nem automatikusan publikálható tömeges tartalomgyártást. V1: egy meditation/path teljes javaslat feladatonként; több új gyakorlatra külön feladat, hacsak a natív contract később explicit batch-et nem enged. A már meglévő KCL ZIP csomagolót, fájlbájtonkénti hash-t, mentett taskot, natív baseSha és target/related ID-kat használd. A baseSha nem a ZIP hash és nem feltétlenül Git SHA; a tényleges konzisztens natív alapállapot digestje a meglévő KCL minták szerint.

Javasolt Startup tartalom: `manifest.json` (közös KCL, `module: tamayura`, `imageSlots: []`), `TASK.md`, `authoring-standard.md`, `authoring-contract.json` (futtatható, verziózott séma + dokumentált szemantikai szabályok), `attention-vocabulary.json`, `audio-catalogue.json`, `meditation-index.json`, `coverage.json`, opcionális teljes `meditation.json`/`path.json` vagy kapcsolódó releváns kontextus. A task rögzíti a cél ID-t, alaprevíziót/hash-t, katalogusfüggőségeket, kért változtatást és exportált natív contract verziót. A manifest fájljai és szerepei konzisztensen ellenőrzöttek, ZIP size/path védelem változatlan. Privát szerzői szövegek csak szükséges scope-ban.

Result JSON: `{schema, taskId, module, task, baseSha, targetIds, payload:{kind, definition|path}, notes}`. Pontosan egy payload-típus. Nincs hallgatólagos merge, live kulcsfoglalás, törlés, publikálás, jóváhagyási nyugta vagy release flag a GPT által. A szerver mentett taskból ellenőrzi a manifestet, a feladat típusát, célokat, dependency snapshotot, frissességet és az eredeti bájtokat. A payload teljes natív javaslat. A korábbi tartalom módosításánál az ID megmarad. Preflight read-only, majd CAS-védett mentés; közben változott alap → konfliktus, új export vagy kézi dokumentált reconciliation; nincs force-import. Replay idempotens vagy explicit elutasított, de ne legyen dupla revízió. A preview token/revision binding és KCL auth/origin/size/path policy meglévő mintáját vedd át.

### 6.4 QA és elfogadás

1. Szerkezeti: strict schema, ID, referenciák, enum, hossz, méret, audio ID, választási feltétel, tiltott mezők.
2. Runtime: minden finite kombináció és in-session ág bejárása, belső idő, eseményhatár, essential coverage, reachable closure, bounded ciklus. A kombinációs robbanásra explicit határ; ha teljes bejárás nem lehetséges, nem adható automatikus teljes PASS, egyszerűsítsd a contractot vagy adj igazolt módszert. Egyéni szöveg véges forma/limit ellenőrzés, nem minden string felsorolása.
3. Szakmai: forrás, magyar szöveg, setting, terhelés, alternatíva, útvonal jelentése, tényleges audio és valós ritmusú privát próba. A jelentésbeli hibát nem állíthatja automatikusan kizártnak a szerkezeti validátor.

Gyorsított QA és valós idejű player ugyanazt a motort használja. Fast-forward csak admin-fixture/preview, jól látható jelzéssel, nem elég szakmai elfogadáshoz. A felhasználó explicit tulajdonosi jóváhagyása pontos immutable revízió/hash + playback-függőség snapshot alapján; változás érvényteleníti az új elfogadást, korábbi kiadott revízió marad. Külön állapotok: authoring task → import előellenőrzés → privát draft → ellenőrzött → accepted → release candidate → frozen/commit/push/kiadott (KCL szerinti tényleges állapotok). A draft, acceptance, kiadás nem ugyanaz. Nem kell új közös workflow-motort építeni.

## 7. F – KCL integráció és auditált baseline

### 7.1 Forrásban újra ellenőrzött tények

| Forrás | Tény / jelentőség |
|---|---|
| `data/meditations/` | 22 JSON; legacy tartalom külön marad |
| `data/audio/meditation_audio_map.json` | 22 `items` |
| `data/audio/audio_library_metadata_v1.json` | 34 `assets`; metaadat nem asset-elérhetőség |
| `src/app/tamayura/page.tsx` | `MeditationSpace`, `loadMeditations`, `loadMeditationAudioMap`, isAdmin=false |
| `src/app/admin/tamayura/page.tsx` | jelenlegi admin MeditationSpace, `isAdminRequest` |
| `src/app/admin/meditations/page.tsx` | kompatibilitási redirect `/admin/tamayura` |
| `src/app/api/admin/meditations/reader-save/route.ts` | `requireAdmin`, közvetlen repo JSON temp+rename, nincs KCL CAS; helyi módban lezárandó |
| `src/features/meditations/components/CustomMeditationPlayer.tsx` | `performance.now`, pause/resume, visibilitychange, wakeLock, cue életciklus |
| `src/features/meditations/lib/custom-meditation-{types,storage,cues,timeline}.ts` | preset, legacy storage alias, cue sprite, boundary segéd; újrafelhasználási alap |
| `src/features/meditations/components/{MeditationSpace,MeditationRing,MeditationReader,CustomMeditationsDialog}.tsx` | legacy és konfigurátor integrációs felületek; pontos UI-t az aktuális checkoutban ellenőrizd |
| `src/features/audio/hooks/useAudioEngine.ts` | meglévő audio engine, legacy regresszió szükséges |
| `src/lib/kclWorkspace.ts` | `KclRoom` három modul; explicit helyi mód, repón kívüli gyökér, source-mode conflict, production tiltás, path/symlink védelem |
| `src/lib/kclStartupManifest.ts`, `kclStartupZip.ts` | közös Startup manifest, hárommodulos típus, sha256 és méretkorlát |
| `src/lib/kclReleaseCandidate.ts` | hárommodulos KclModule union, szűk modulroot és fájl-allowlist |
| `src/lib/kclRelease{Overview,Selection,Journal,Transaction,Rollback,GitOverview}.ts` | közös release integrációs pontok, pontos függőségeket újra auditáld |
| `docs/KCL01_IMPLEMENTATION_LOG.md` | aktuális C04/A fixture runner teszt-only checkpoint; pozitív tartalom HTTP, C01 teljes böngészős út és operator proveniencia nyitott |
| `package.json` | Next.js ^16.2.1, React 19.2.3, Ajv és Zod jelen van; meglévő szerzői sémaeszközt használd, ne vezess be felesleges függőséget |

A ZIP-ben nincs MP3; nincs igazolt runtime/build vagy tényleges git HEAD. A ZIP digest az auditforrás azonossága, nem live checkout base. A fenti forrásállapot a csatolt archívumra érvényes, a Codex aktuális mainje eltérhet.

### 7.2 Helyi adat és publikus projekció

KCL közös repón kívüli `fileWorkspace`/CAS, modulon belüli konzisztens snapshot lock, immutábilis draft + accepted pointer és nyugta. Javasolt névtér: `tamayura/tasks/`, `drafts/`, `accepted/`, `paths/`; a tényleges workspace objektumútvonalat a meglévő adapter szabályai szerint határozd meg. Egy task export és acceptance a konzisztens snapshothoz kötődik; a native írót és importot ugyanaz a védelem fogja. Backup/restore és reboot után egyező adatok; más modul adata nem módosul. Local mód nem elérhető productionben. Új repo read kapcsoló csak explicit és a meglévő source-mode konfliktus szabályokkal összhangban; local/repo/legacy keverése nem megengedett. A legacy reader külön, változatlan forrásút, nem fallback az új authorált katalógusra.

Javasolt publikus allowlist: `data/content/tamayura/catalogue.json`, `data/content/tamayura/meditations/<safe-id>.json`, `data/content/tamayura/paths.json`. Csak elfogadott és futtatható tartalom, explicit projection mezőlista (identity publikus része, score/anchors/variants/preferences/audio szükséges része). Privát forráshelyek, review, task, acceptance receipt, draft ledger és custom session semmilyen publikus HTML/JSON/API payloadban nem jelenhet meg. A publikus figyelmi meta csak akkor kerüljön bele, ha a felületnek szüksége van rá; v1-ben a részletes terhelési jegyzet belső. A kiadásnál teljes kiválasztott modulprojekció, hash és függőségi ellenőrzés; ne engedj tetszőleges `data/content/**` útvonalat. Legacy `data/meditations/` és `data/audio/meditation_audio_map.json` nem Tamayura új release root.

Az üres induló új katalógus provenienciája külön operator által igazolt, nem a meglévő három modul éles inventory-jának álcája. Fixture origin mindig nem kiadható; fixture teszt nem legitimál kiadást. Release adapter integráció csak a közös KCL kapuk megtartásával, a pozitív operator provenance hiányában BLOCKED_OPERATOR. A TAM-08 ne kényszerítsen minden más modult új migrációra, ne csökkentse a meglévő ellenőrzéseket. Git freeze/commit/push/rollback csak meglévő külön jóváhagyások szerint; teszt Git repó és bare remote lehet, nem valódi remote. A kiadás nem automatikus a tartalom elfogadása után.

## 8. Tíz szakmai stresszteszt (technikai fixture-k)

| ID | Gyakorlat | Kötelező viselkedési bizonyítás |
|---|---|---|
| 001 | Egytől tízig – zen | 1–10 automatikus, közelítő ritmusú számsor, saját légzés elsőbbsége, indítási szöveg szám nélkül, önálló ciklus; pause/restart határ |
| 002 | A fény visszatükröződése – Wang | lépcsőzetes setting, elsődleges tan-tien, fenntartott feltételek, légzés, alkalmi setting-körbejárás; kéztartás/source review pending |
| 003 | Csak ülni – shikantaza | horgony nélküli hosszú csend, setting és lezárás; opcionális emlékeztető eltávolítása nem csökkenti a csendet |
| 004 | A dolgok elengedése – zuowang | átmeneti horgony megszűnik, nyitott gyakorlat; bevezető adaptáció, nem teljes történeti út |
| 005 | Határok nélkül – mettā | 10/20/30p; teljes/rövid/saját szöveg négy alakban; intro/reminder sorrend; nehezebb személy elhagyása vagy alternatíva |
| 006 | A név csendje – japa | mantra megtartása, hallható/belső ismétlés authorált átmenete, málákör saját tempóban; nincs kötelező gombnyomás ismétlésenként |
| 007 | Semmi sem marad ugyanaz – analitikus | 1 vagy több kiválasztott kérdés, alternatív támpont, valódi figyelmi váltás, saját tempójú tovább; nincs Elidőzöm redundáns gomb |
| 008 | Testközelben – body scan | tág és finom előre authorált felbontás, teljes test integráció, elérhető alternatíva, időösszeg |
| 009 | Ami továbbúszik – ACT-inspired | képi/koncepcionális támasz, külön jelölt verbális változat, nem terápia, horgonyváltozat illeszkedése |
| 010 | Ami körülvesz – érzékszervi | legalább 1 választható érzékelési terület; szerzői sorrend és megfelelő integráció/lezárás; hiányzó horgonyra nincs utasítás |

Minden fixture jelölten `test-only`, nem katalógusba telepített tartalom. A teljes szakmai authoring és hitelesítés a TAM-09 pilot feladata. A korábbi beszélgetés címei, szövegei és időzítései szerzői alapanyagok; technikai fixture nem publikáció. A tíz tesztet ne tíz külön playerrel vagy meditáció-ID-specifikus if/else kóddal oldd meg.

## 9. Implementációs roadmap és elfogadási kapuk

A TAM-01–09 az új Tamayura program egységei, nem a KCL meglévő C/M-azonosítóinak átnevezései. Külön `docs/TAMAYURA_IMPLEMENTATION_LOG.md` napló: minden szeletnél baseline, scope, fájlok, döntések, parancsok, tényleges kimenet, IMPLEMENTED/TESTED/OPEN_CODE/BLOCKED_OPERATOR, következő konkrét lépés. Teszteredmény ne legyen általános státusz a nem futott ellenőrzésre. A következő sorrend a függőségeket mutatja, nem párhuzamos munkára vonatkozó automatikus engedély.

### TAM-01 – Natív contract, resolver, validátor
**Függőség:** jóváhagyott A, B és jelen specifikáció. **Első ticket.**

Deliverable: szerverfüggetlen natív séma, TypeScript típusok, szótár, determinisztikus resolver, tiszta validációs hibák, 10 test-only fixture és sémaexport a későbbi Startupnak. A példafájlt igazítsd a végleges natív sémához, ne publikáld. A meglévő Ajv/Zod megoldások közül válassz a repo mintái alapján; egyetlen authoritative séma, generált export konzisztenciája tesztelve. TDD: először a korrigált mettā-útvonal és az eltérő kontraktuspéldák, majd általános feloldás. Az immutable inputot ne mutáld.

Elfogadás:
- T01.1: valamennyi fixture valid, a feloldott tervben nincs unresolved hivatkozás. Ugyanazon inputból byte-stabil vagy canonical-egyenértékű output.
- T01.2: 10/20/30 perces mettā pontos összeg, a rövid útról difficult preferencia elmarad, alternatíva megtartja az időt, a négy megszólítási alak külön működik; a hiányos egyéni alak reject.
- T01.3: minden finite preference/choice kombináció lezárható; negatív teszt duplikált ID, rossz enum/ref, null/NaN/negatív idő, unreachable node, essential omission, végtelen ciklus, eltérő sorrend, hiányzó event/asset, tiltott custom, törött választási csoport, érvénytelen hang-ID, ismeretlen schema.
- T01.4: teljes és rövidített instrukció, independent fallback, optional event eltávolítása, valódi figyelmi átmenet, eseményhatár és overlap, input immutabilitás; audio-katalógus fixture ellenőrzött, nem éles.
- T01.5: az exportált natív séma a runtime validatorral azonos elfogadási határt dokumentál; a tíz próba nem tíz külön runtime. Teljes releváns regresszió, TypeScript, build és diff-check ahol környezet rendelkezésre áll.

**Stop gate:** TAM-01 után ne menj tovább automatikusan a következő milestone-ra, amíg a contract és a teszteredmény nem review-zható. Ha a jelen specifikáció egy reprezentációs részlete ellentmondásos, a legkisebb megoldással rögzíts döntést; terméksemantikai eltéréshez tulajdonosi döntés.

### TAM-02 – Lejátszómotor
**Függőség:** TAM-01. Deliverable: tiszta state machine, runtime timer/event/cue adapter, UI megjelenítés, privát fixture player. A legacy reader nem migrálandó.

Elfogadás: T02.1 deterministic fake-clock intro/confirm/timed/sequence/self-paced; nincs olvasásból elvett practice; T02.2 párhuzamos és megállító event, elhagyott opcionális cue, nincs dupla határ/callback; T02.3 minden mantra állapot mindkét layoutban, mobil olvasási sorrend; T02.4 pause/resume, hidden → pause, timer drift, screen lock, gyors dupla action, restart/exit/unmount; T02.5 in-session choice/alternatíva/early exit, valós figyelmi váltás; T02.6 audio unlock, sprite hiány/failure, kötelező átmenet safe fallback, clean teardown; T02.7 valós időben legalább egy rövid fixture, desktop és mobil (390/420/425 px), iOS fizikai próba külön operator státusz, ha nem elérhető. A tíz technikai fixture ugyanazzal a motorral.

### TAM-03 – Szabad meditáció
**Függőség:** TAM-02. Deliverable: egyszerű egy szakaszos belépés, több szakasz, opcionális haladó beállítások, közös resolver/player, régi preset read-only load.

Elfogadás: T03.1 15s és 7200s határ, 1–20 szakasz, 1–8 cue repeat, null cue, sorrendmódosítás, total; T03.2 régi default és cue alias, sérült localStorage, 8 ismétlésű preset, eredeti storage byte-identical (mount/load/exit/restart/reload után); T03.3 új preset nem mentődik, hálózati személyes szöveg nincs; T03.4 szabad és authorált terv azonos runtime; T03.5 meglévő timer és cue audio/visibility regresszió. Hangalap csak valós ellenőrzött assetből. T03.6 közös helyi admin mentés → public friss betöltés (új böngésző és szerver restart), stale mentés reject, sérült objektum fail-closed, csak read-only seed normál/production módban; a session-only névmezők hiánya, anonymous projection és visszatérés után nincs perzisztens public módosítás. T03.7 két vagy több admin gyakorlás mentése és külön kijelölése, nem default szerkesztése, törlési védelem, P02 single objektum megőrzése és recovery backup, régi browser preset átvétele, üres public draft minden újranyitásnál. Éles config kiadás TAM-08.

### TAM-04 – Helyi Tamayura-adattár
**Függőség:** TAM-01; aktuális KCL workspace szerződés. Deliverable: moduladapter, immutable draft/accepted pointer, task snapshot, CAS/lock, backup, local source mode; KCL shared unionok csak szükséges mértékben bővítve. Productionben local tiltott, legacy direkt save lezárása local mód alatt.

Elfogadás: T04.1 init/restart/restore ugyanazon fixture; T04.2 párhuzamos mentés és stale base reject, snapshot lock közös a natív íróval; T04.3 path traversal/symlink/oversize/foreign task/replay negatív; T04.4 auth/origin/production/mixed-source fail-closed, legacy writer local bypass reject; T04.5 zero Blob a local fixture útvonalakon instrumentáltan, más modulok változatlan regressziója. KCL checkpoint és éles proveniencia nem cserélhető le fixture-re.

### TAM-05 – Műhely, Startup/Result és privát QA
**Függőség:** TAM-02, TAM-04. Deliverable: három munkaterület shell, Meditációk teljes vertikális szelete, task export, manifest, native Result preflight/save, QA és preview, acceptance receipt. Az Útvonalak funkcionális bővítése TAM-06.

Elfogadás: T05.1 új feladat és revision feladat export → külső JSON → preflight → immutable draft → visszaút az exact ID-ra; T05.2 elavult/módosított task/base/target/schema/audio context reject, preflight nem ír; T05.3 preview minden authorált preferenciára és branchre; T05.4 teljes és gyorsított admin próba egy runtime, gyorsított próba nem szakmai pass; T05.5 explicit exact-revision acceptance, módosítás után új elfogadás szükséges, korábbi kiadott revízió marad; T05.6 auth negatív, local mód production tiltás, mobil és desktop browser walkthrough; T05.7 GPT-feladat exportból elegendő teljes Definition elkészítéséhez, nincs külön módszertár.

### TAM-06 – Figyelmi katalógus és gyakorlási utak
**Függőség:** TAM-05. Deliverable: ténylegesen számított coverage matrix, szűrés, cellából feladat, path contract + authoring, hivatkozás ellenőrzés.

Elfogadás: T06.1 10 fixture ismert kombinációs mátrixa, duplikáció és hamis keresztpárok kizárva; T06.2 unclassified legacy külön, privát/publikus scope világos, üres cella nem hiba; T06.3 cella → task context a valódi snapshotból; T06.4 path sorrend, hiányzó/eltávolított/unaccepted függőség reject, path nem runtime graph; T06.5 mobil olvasható táblázat/lista és kontextusos visszaút. Nincs személyes figyelemértékelés.

### TAM-07 – Publikus UI integráció
**Függőség:** TAM-02, TAM-03; read-only új katalógus/projekció fixture vagy explicit privát pilot. Deliverable: meglévő belső kör mellett külső bal/jobb ív, meghívó, szabad bejárat, public reader új natív formátumhoz. Production új tartalom csak TAM-08 után.

Elfogadás: T07.1 22 legacy ID, kategória, szöveg, audio map változatlan, régi útvonal/reader viselkedés; T07.2 üres új katalógus, 1 és több authorált meditáció, megfelelő ívelrendezés, selection és close; T07.3 desktop 1440, mobil 390/420/425 és landscape, touch/keyboard/DOM olvashatóság; T07.4 draft és privát QA nem public, nincs véletlen mock/fixture megjelenés; T07.5 szabad bejárat és visszatérés működik. A UI arányokat tényleges böngészős képekkel ellenőrizd, ne screenshot-vázlatból tekintsd késznek.

### TAM-08 – KCL kiadási integráció
**Függőség:** TAM-04–07 és meglévő KCL bizalmi kapuk. Deliverable: szűk projection allowlist, release candidate, selection/overview/journal/transaction/rollback, explicit új modul proveniencia. Izolált Git és HTTP fixture megengedett; valódi kiadás külön engedély.

Elfogadás: T08.1 csak elfogadott exact revision + dependency snapshot, publikus mező-allowlist, no private paths/text/receipt; T08.2 új modul add/modify/remove, dangling path és nem engedélyezett fájl reject, más modul és legacy fájl érintetlen; T08.3 freeze → commit → push → readback → rollback izolált tesztrepóban, stale/conflict/recovery negatívak; T08.4 meglévő auth/origin/confirmation és operator-provenance gate változatlan, fixture origin nem kiadható; T08.5 repo/local/legacy releváns HTTP-mátrix, zero Blob ahol előírt, production build és regresszió. Valódi induló proveniencia, hiányzó C01/C04 vagy operator QA esetén BLOCKED_OPERATOR; sem automatikus éles push, sem workaround.

### TAM-09 – Authoring Skill és pilot
**Függőség:** stabil TAM-01 contract, működő TAM-05 Műhely és privát player. A skill külön készítési feladat; a mostani átadás nem hoz létre vagy telepít skillt. A kiadási pilot TAM-08 kapuitól is függ.

Deliverable: Tamayura Authoring Skill, authoritative aktuális Startup használata, A01–A17, forráskutatás és ellenőrzött hivatkozás, teljes natív JSON, offline séma/útvonal QA, proposal-only. Tíz korábbi prototípus szakmai kidolgozása (ne állítsd, hogy korábbi szövegek már véglegesek), tényleges privát próbák és javítások. A skill ne írjon appot, ne generáljon képet, ne importáljon vagy publikáljon automatikusan. Hiányzó audio/source/schema függőség esetén explicit blocker.

Elfogadás: T09.1 friss Startup → teljes Result → preflight → draft → valós próba visszaút; T09.2 tíz gyakorlat A01–A17 review, Wang kéztartás és légzés, tibeti setting, japa/mettā tradíció és személyes szöveg, body scan, ACT adaptáció ellenőrzése; T09.3 kezdő és önálló belépések, magyar szövegezés, alternatíva és terhelés gyakorlatban; T09.4 tulajdonos konkrét revíziót fogad el; T09.5 első publikus kiadás csak külön operator döntéssel, TAM-08 gate után. A pilot tartalmi elfogadása nem egyetlen automatikus teszt.

## 10. Közös technikai QA és átadási szabályok

- Minden milestone előtt aktuális `git status`, HEAD/branch és KCL log ellenőrzése; baseline-ba tartozó módosításokat ne törölj, ne stash-elj automatikusan. Elkülönített worktree/branch, ha a tulajdonos engedi, vagy ellenőrzött patch; a párhuzamos KCL fájlkonfliktusnál ne merge-ölj vakon.
- A checkoutban meglévő Node/TypeScript/Next eszközlánc, lockfile szerint. Windows helyi futtatásnál a repó runbook és telepített binárisok követése. Ne telepíts felesleges csomagokat vagy válts framework verziót.
- Célzott `scripts/qa/` regressziók (a ténylegesen létrehozott tesztfájlok pontos neveivel), `tsc --noEmit`, lint releváns fájlokra, production build, `git diff --check`. Browser QA valódi routes, auth, desktop/mobile; hiányzó környezet esetén explicit NOT_RUN. Tesztfolyamatok leállítása és fixture cleanup igazolása, a KCL C04 meglévő lifecycle runner mintájával. Nem állítható PASS egy korábbi vagy más baseline buildre.
- Fixture-k kizárólag izolált adattár, test-only forrásproveniencia. Nincs real Blob-token, élő deploy/push, éles forrásváltás vagy release flag. Személyes adatok és session szövegek ne kerüljenek logba vagy publikus payloadba.
- Minden milestone végén összefoglaló: mit teljesített, milyen fájlok, milyen reprodukálható parancsok, konkrét PASS/FAIL/NOT_RUN és operator kapuk, következő lépés. Checkpoint commit csak explicit felhatalmazás szerint, a valódi remote push mindig külön döntés. A jelen megbízás nem engedély commit/push/deploy végrehajtására.

## 11. Nyitott döntések és felelősök

| Tétel | Státusz / lezárás |
|---|---|
| Natív v1 mezőnevek, schema union és exact graph representation | TAM-01 implementációs ellenőrzés; szemantika kötött, a melléklet tervezési fixture |
| Légzésszámlálás számonkénti időzítés | TAM-02 privát teszt; természetes ritmus prioritása, nincs manuális számlálás |
| Hangok valódi elérhetősége, jelentésük és iOS működés | helyi asset audit + operator meghallgatás / valódi eszközpróba; ZIP-ben nincs MP3 |
| Meghívó és körívek konkrét képernyőarányai | TAM-07, meglévő arculat és vizuális review |
| Szabad meditáció default 20p, hangválasztás és layout finomítás | TAM-03; javasolt default, nem hard limit |
| Wang pontos forrás és kéztartás, többi gyakorlat forrás-QA | TAM-09; szakmai review nélkül nem publikálható |
| KCL aktuális pozitív HTTP és operator kapuk | KCL saját program, TAM-08 csak ezek megőrzésével; nem Tamayura workaround |
| Új katalógus üres kiindulásának éles igazolása | tulajdonosi/operator döntés, nem fixture eredet |
| Műhely végleges UI és import/acceptance ergonomia | TAM-05–06 valódi böngészős és tulajdonosi próba |

**Összefoglalás:** a Tamayura szakmai intelligenciája az authorált meditációban van. A runtime általános, determinisztikus és egyszerű. A Műhely közös KCL infrastruktúrán dolgozik. Az új szerzői modell nem írja felül a régi üveggyöngyöket, és a személyes gyakorlás nem válik adminisztrálandó adattá.
