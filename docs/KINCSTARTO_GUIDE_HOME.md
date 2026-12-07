# Kincstartó – Diszkrét eligazodás és tartalmi átjárások

*HOME-GUIDE · v0.3 · 2026. december 6. · egyeztetett irány és tervezési javaslat, nem implementáció*

## 1. Határ és szemlélet

A Kincstartó személyes gyűjtemény. Az eligazodás a gyűjtemény bejárását, nem a látogató személyes útjának irányítását szolgálja. A főoldali körmenü elsődleges marad. Három elkülönülő réteg: bemutatkozás, helyi útmutatók és lehetséges szerkesztett tartalmi kapcsolatok. A korábbi v0.1 központibb szöveges linkje és szándékalapú Útkeresője helyett diszkrét ikon és helyi bejárás a javasolt irány.

## 2. Főoldali iránytű

- Jóváhagyott iránytű ikon (a meglévő lucide-react Compass komponens vizuális próbája javasolt) a jobb felső sarokban, megfelelő kontraszttal, legalább 44 × 44 CSS px-es érintési felülettel, látható billentyűzetfókusszal és „A Kincstartóról” akadálymentes névvel. Az ikon típusa eldöntött; mérete és pontos elhelyezése vizuális próbát igényel.
- Az ikon nem módosítja a körmenü kompozícióját, az előnézetet és az admin gesztust; figyelembe veszi a mobil safe area-t. Nem jelenik meg automatikus overlay és nem kerül az admin körmenübe.
- A bemutatkozás megnyílhat külön, görgethető oldalon (javasolt `/a-kincstartorol`) vagy egy nyugodt, megfelelően kezelhető dialógusban. Elsőként a külön oldalt próbálnám, természetes visszalépéssel. A pontos route és felülettípus még nyitott.

### Bemutatkozási szöveg – szerkesztési tervezet

A Kincstartót eredetileg magamnak kezdtem építeni. Szerettem volna egy helyen összegyűjteni és rendszerezni azokat a könyveket, gondolatokat és gyakorlatokat, amelyek a belső béke keresésében és önmagam jobb megismerésében kísérnek.

Számomra ez nemcsak arról szól, hogy időnként megtaláljam a nyugalmat, hanem arról is, hogy idővel olyan viszonyulást alakítsak ki az élethez, amelyben a belső békének természetesebb helye van.

A Kincstartóban különböző terek alakultak ki. Mindegyik más módon kapcsolódik ehhez a személyes kereséshez. A gyűjtemény a teljesség igénye nélkül, a saját érdeklődésem és tapasztalataim mentén formálódik. Idővel új terek is születhetnek, ahogyan a meglévők is változnak.

Ha van kedved, nézz körül. Talán találsz itt valamit, ami számodra is érdekes vagy kedves lehet.

## 3. Önálló onboarding szövegek – szerkesztési tervezetek

A jóváhagyott HOME-01 tagline-ok és leírások változatlanok. Az alábbi szövegek kizárólag az iránytű mögötti bemutatkozásban vagy a helyi guide bevezető lépésében használhatók, további szerkesztési jóváhagyással.

| Tér | Rövid bevezető tervezet |
|---|---|
| Shiori | Könyvek és gondolatok, amelyekhez szívesen visszatérek. Egy személyes gyűjtemény, amelyben egymás mellett kapnak helyet különböző nézőpontok. |
| Tamayura | Meditációk és a csendben töltött idő. Az üveggyöngyök egy-egy ilyen pillanatnak adnak helyet. |
| Yasuragi | Jóga és figyelem a testre, a hétköznapok ritmusához igazodva. |
| Kagami | Egy készülő tér az írásos önreflexióhoz. |
| Kaori | Teák és elkészítésük apró részletei. Egy hétköznapi rítus, amelyhez szívesen visszatérek. |

Kagami esetében az írásos önreflexió az egyetlen rögzített fókusz. A jelenlegi HOME-01 leírás tarotfunkciókat említ; ez most nem módosítandó, de nem használható az új guide szövegének alapjaként vagy egy későbbi implementáció követelményeként. Kagaminak nincs publikus útvonala; helyi guide csak annak létrejötte után készül.

## 4. Helyi útmutatók

Az arra alkalmas publikus böngészőfelületek ugyanazt az iránytű ikont használják, a saját kontextusuknak megfelelő tartalommal. A felhasználó kérésére induló rövid, 3–5 lépéses bejárás mutathat tényleges kezelőelemekre, magyarázó szöveggel. Vissza, tovább, bezárás minden lépésben; fókusz helyreállítása, Escape, képernyőolvasó-barát alternatíva; szükség esetén a célponthoz görgetés, de nincs gyakorlatindítás vagy felhasználói tartalom módosítása. Hiányzó célpontnál szöveges fallback vagy lépés kihagyása. Aktív meditáció, jóga, teakészítési dialógus idején ne takarjon kezelőelemet; első verzióban a nyugalmi katalógusfelületekre szűkítendő.

Tamayura pilot: tér áttekintése; üveggyöngy választása és előnézete; tematikus szűrők; saját meditáció lehetősége. A konkrét sorrend és anchorok az implementációkor ellenőrizendők. Hasonlóan később Shiori, Kaori, Yasuragi. Kagami csak tényleges publikus felület után.

Közös komponens és térspecifikus konfiguráció, stabil szemantikus anchorok, nem törékeny CSS-szelektorok. Nem globális, feltétel nélküli overlay, nem kötelező első látogatás, nem szükséges új adatbázis vagy felhasználói állapot. Az existing lucide-react függőség rendelkezésre áll. A jobb felső sarok ütközéseit és a teljes képernyős állapotokat célzottan ellenőrizni kell.

## 5. Tartalmi átjárások – elkülönített munkaszakasz

A cél konkrét elemek személyes, szerkesztett összekapcsolása. Nem algoritmikus személyre szabás, nem kötelező folytatás vagy minden elemet lefedő tudásgráf. A forrás és cél a tér, tartalomtípus és stabil ID együttese; a megjelenítés irányított (A → B nem implikál B → A). Egy kapcsolat tartalmazhat megjelenési helyet (pl. természetes befejezés vagy adatlap), rövid indoklást, szerkesztési státuszt. Megjelenő cím, elérhetőség és navigáció a publikus forrásból feloldva, nem duplikált URL-ből vagy kézzel beírt címekből. Az admin szerkesztési rekord sosem kerül nyersen a publikus felületre.

Pilot: Kaori tea → Tamayura üveggyöngy, a tea elkészült állapotában. 5–10 kézzel kiválasztott kapcsolat felső korlátként, csak ténylegesen ellenőrzött publikus célpontok. Egyszerre 0–1 ajánlás; a normál befejezés ugyanolyan természetes marad. Példa: „Ha van kedved még egy kis időt a csendben tölteni” + konkrét üveggyöngy címe + „Megnézem”. Nem indul automatikusan. A szöveg szerkesztési példa, nem tényleges jóváhagyott pár. Nem minden teához szükséges társítás, nincs hiánylista vagy kötelező lefedettség. Megszűnt, elavult, átmenetileg elérhetetlen cél esetén nem jelenik meg ajánlás; szerkesztői nézetben ellenőrizhető legyen a hivatkozás állapota. Nincs automatikus újrapárosítás.

A pilot kis terjedelmű, verziózott konfigurációval próbálható. A belső kapcsolati authoring önálló, elfogadott fejlesztési irány, nem függ a teljes katalógus lefedésétől. A pilot tapasztalatai alapján méretezendő; nem szükséges nagy admin modul. A szerkesztő felületen ellenőrzött forrás/cél elemválasztó, megjelenési hely, rövid belső indoklás, opcionális publikus kísérőszöveg, előnézet, jóváhagyás és visszavonás legyen. A tárolási mód és az admin integráció technikai audit után választható ki. Nincs közös kötelező címkeszótár; a napszak és a koffein vagy gyakorlat megfelelősége szerkesztői szempont, nem automatikus következtetés.

### 5.1. Külső szerkesztés: Startup ZIP / Result JSON

A ZIP export / JSON import a jóváhagyott authoring irány része. Az alábbi fájlnevek és szerződési elemek munkajavaslatok, nem létező API-k vagy végleges sémák.

- Startup ZIP: verziózott manifest exportazonosítóval és katalógus-revízióval; aktuális publikus, kapcsolható elemek normalizált katalógusa (tér, típus, stabil ID, cím, rövid tartalmi kivonat, rendelkezésre álló releváns metaadatok); meglévő kapcsolatok és státuszuk; szerkesztői szabályok és Result JSON séma/minta. Lehetőleg teljes kapcsolható katalógus, opcionálisan kiválasztott térpár vagy forráselemek. Nem exportálunk személyes használati adatot, naplóbejegyzést, tokent vagy nem szükséges privát tartalmat.
- Result JSON: az exportazonosító és formátumverzió visszahivatkozása, új vagy módosítandó kapcsolatok javaslatai, stabil forrás- és célazonosító, megjelenési hely, belső indok, opcionális publikus kísérőszöveg. Módosítás vagy visszavonás csak explicit azonosítóval és művelettel; a hiányzó rekord nem törlési utasítás.
- Import preflight: formátum és verzió, exportazonosság, aktuális katalógus/revízió, létező és publikus forrás/cél, érvényes megjelenési hely, duplikáció és konfliktus ellenőrzése. Elavult exportnál az érintett elemek újraellenőrzése; konfliktus esetén nincs csendes felülírás. Ismételt import ne hozzon létre duplikátumot.
- Admin előnézet: a javasolt változások külön jelenjenek meg, egyenként vagy csoportosan elfogadhatóak legyenek. A JSON import nem publikáció és nem módosítja az egyes terek katalógusait. Publikus megjelenés csak explicit jóváhagyás és aktuális célfeloldás után.
- A kapcsolatok hiánya nem hiba; nincs automatikus kapcsolati generálás, kötelező párosítási kvóta vagy teljességi mutató.

## 6. Forráskód-megállapítások és kockázatok

- `src/app/KincstartoMenu.tsx`: a jelenlegi HOME-01 szövegek és admin/publikus navigáció közös komponensben; Kagami href null. A jobb felső ikon csak publikus módban legyen.
- `src/app/layout.tsx`: globális layout, nem önmagában megfelelő hely feltétel nélküli guide-hoz.
- `src/features/kaori/components/KaoriApp.tsx`: kiválasztott tea kliensállapot, elkészítés külön `stage === "done"` lezárással. `src/features/kaori/lib/public.ts`: publikus projekció stabil tea-ID-val; nincs admin tartalom publikálása.
- `src/features/meditations/components/MeditationSpace.tsx`: kiválasztott és olvasott meditáció kliensállapotban, a `src/app/tamayura/page.tsx` nem fogad elemre mutató query-t. A konkrét üveggyöngy előnézetéhez ellenőrzött deep-link adapter szükséges; nem automatikus olvasóindítás. A loader csak `is_published` meditációkat ad vissza.
- Yasuragi: `/yasuragi/[practiceId]` már részletútvonal; `practice-public-read.ts` a jelenleg is érvényes publikus release-eket ellenőrzi. Nem elég az ID puszta létezése.
- Shiori: `src/lib/shioriCatalog.ts` publikus projekció, könyv-ID-k; a személyes olvasási adatokat nem szabad a kapcsolati rétegbe beemelni. A konkrét elem navigációja további auditot igényel.
- A forrás ZIP nem bizonyítja az élő, privát tárolóban lévő tea- és jóga-katalógus tartalmát. Konkrét párok csak aktuális publikus katalógus alapján választhatók.

## 7. Javasolt szakaszolás

1. HOME-GUIDE-01: diszkrét iránytű ikon és külön bemutatkozó szöveg; HOME-01 érintetlen; mobil/desktop, nappali/éjszakai, fókusz, admin és előnézet ellenőrzése.
2. ROOM-GUIDE-01: közös útmutató és Tamayura pilot, valós felületi anchorokkal, aktív gyakorlatok zavartalanságával. Eredmény alapján további terek.
3. CROSS-LINK-00: aktuális publikus katalógusok és az elemre mutató navigáció auditja, kézi párosítási próba; nincs runtime vagy admin bővítés.
4. CROSS-LINK-01: csak jóváhagyás után egyirányú Kaori → Tamayura pilot, szűk, ellenőrzött konfiguráció; hibás cél elrejtése, normál lezárás érintetlen.
5. CROSS-LINK-AUTHORING: önálló, jóváhagyott tervezési ág, minimális admin szerkesztő, Startup ZIP export, Result JSON import, preflight és jóváhagyás. A konkrét kontraktus és az ütemezés a pilot után pontosítandó. Nincs kötelező teljes lefedettség vagy közös ontológia.

Forrás: `KINCSTARTO_FOUNDATION_v0.4.md`, `KINCSTARTO_GUIDE_HOME_v0.2.md`, a felhasználói pontosítás és a feltöltött `kincstarto-main.zip` célzott forrásolvasása. Nem történt kódmódosítás, futtatott alkalmazásteszt, élő katalógusellenőrzés vagy publikáció. Az iránytű, a HOME-01 érintetlensége és az export/import authoring elfogadott irány; az onboarding szövegek, a pilot iránya, a pontos felületi és adatkontraktus részletek még tervezési javaslatok.
