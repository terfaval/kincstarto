# G01 – A főoldali Iránytű

**Státusz:** implementációra előkészített tervezet, felületi és szöveges jóváhagyásra. 2026. december 6.

## 1. Cél és forrásalap

A publikus főoldal diszkrét, opcionális Iránytű belépési pontja röviden bemutatja a Kincstartó eredetét, szemléletét és jelenlegi tereit. Nem életvezetési útmutató, nem kötelező onboarding. Forrás: `KINCSTARTO_FOUNDATION_v0.4.md`, `KINCSTARTO_GUIDE_HOME_v0.3.md`, a felhasználó döntései és `kincstarto-main.zip` célzott forráskód-áttekintése. Ez a ticket a korábbi guide-terv nyitott főoldali felületi döntését konkretizálja: külön útvonal helyett lokális, háromlépéses dialógust javasol. A két alapdokumentum változatlanul érvényes; G01 részleteiben ez a ticket az irányadó jóváhagyás után.

## 2. Terjedelem

- Publikus `/` főoldal: jobb felső Iránytű ikon, a már telepített `lucide-react` `Compass` komponensével. Ikon önmagában, látható szöveg nélkül; 44 × 44 CSS px vagy nagyobb érintési cél, kb. 22–24 px grafikai jel. Akadálymentes név: „Iránytű – A Kincstartóról”; opcionális tooltip: „Iránytű”.
- Felhasználói aktiválásra megnyíló, háromlépéses dialógus; bezárható bármelyik lépésben, mindig újranyitható. Újranyitáskor 1. lépés. Nem szükséges URL, localStorage, cookie, profil vagy olvasottsági állapot.
- A `KincstartoMenu.tsx` jóváhagyott `rooms` HOME-01 tagline és description értékei, a jelenlegi előnézet, a navigációs viselkedés és a `HiddenAdminEntry` érintetlenek. A Kagami meglévő HOME-01 szövegét sem módosítjuk. Az Iránytű külön szövegforrásból jelenít meg tartalmat.
- Csak `adminMode === false` esetén legyen jelen. Nincs új ikon az admin főmenüben vagy más útvonalakon ebben a ticketben.
- A helyi spotlight guide motor, G02/G03, és a Kapcsolati műhely ZIP/JSON workflow külön munkaszakasz, nem G01. Nincs új függőség, API, adatbázis, publikációs vagy auth változás.

## 3. Publikus szöveg – javasolt végleges copy

A címsorban az Iránytű név kisebb, kiegészítő szövegként szerepelhet. Az alábbi szövegek csak a dialógushoz tartoznak.

### 1/3 – A Kincstartóról

A Kincstartót eredetileg magamnak kezdtem építeni. Szerettem volna egy helyen összegyűjteni és rendszerezni azokat a könyveket, gondolatokat és gyakorlatokat, amelyek a belső béke keresésében és önmagam jobb megismerésében kísérnek.

### 2/3 – A belső béke keresése

Számomra ez nemcsak arról szól, hogy időnként megtaláljam a nyugalmat, hanem arról is, hogy idővel olyan viszonyulást alakítsak ki az élethez, amelyben a belső békének természetesebb helye van.

A Kincstartó a teljesség igénye nélkül, a saját érdeklődésem és tapasztalataim mentén formálódik. A meglévő terek tartalma változik, és idővel új terek is születhetnek.

### 3/3 – A Kincstartó terei

A különböző terek a személyes keresésem egy-egy részéhez kapcsolódnak. Ha van kedved, nézz körül közöttük.

| Tér | Iránytű-leírás | Publikus cél |
|---|---|---|
| Shiori – 栞 | Könyvek és gondolatok, amelyekhez szívesen visszatérek. Egy gyűjtemény, amelyben különböző nézőpontok kapnak helyet. | `/shiori` |
| Tamayura – 玉響 | Meditációk és a csendben töltött idő. Az üveggyöngyök egy-egy ilyen pillanatnak adnak helyet. | `/tamayura` |
| Yasuragi – 安らぎ | Jóga és figyelem a testre, a hétköznapok ritmusához igazodva. | `/yasuragi` |
| Kagami – 鏡 | Egy készülő tér az írásos önreflexióhoz. | nincs; „Készülő tér” nem interaktív jelzés |
| Kaori – 香り | Teák és elkészítésük apró részletei. Egy hétköznapi rítus, amelyhez szívesen visszatérek. | `/kaori` |

Zárómondat: „Talán találsz itt valamit, ami számodra is érdekes vagy kedves lehet.”

Vezérlők: „Vissza”, „Tovább”, utolsó lépésben „Bezárás”; minden lépésben külön X bezáró (akadálymentes név: „Iránytű bezárása”). Az első lépésben nincs Vissza. Lépésszám szövegesen, nem teljesítménymutató. A megnyitható terek neve vagy egész sora valódi link, akadálymentes névvel pl. „Shiori megnyitása”. Nem kötelező eljutni a harmadik lépésig. Nincs új tagline, mottó, lelkiállapot-választó vagy gyakorlatindítás.

## 4. Interakciós és vizuális szerződés

1. Zárt állapot: a főoldalon csak az ikon új elem; a körmenü és mobil kétzónás kompozíció mérete, elrendezése nem változik. Az ikon a safe area-n belül van, az admin jelzővel nem találkozik, nem fedi a gyöngyöket vagy címkéket.
2. Nyitás: a dialógus a meglévő napszakfüggő palettát és tipográfiát használja (`--panel`, `--foreground`, `--muted`, `--line`, `--focus-ring` stb.). A háttér visszafogottan tompítható. Asztalon kb. 520 px maximális szélesség, mobilon a rendelkezésre álló helyhez igazodó, belül görgethető felület; ezek kezdeti méretezési irányok, nem pixelpontos elfogadási kritériumok.
3. Az első lépés címe kapjon fókuszt vagy azzal egyenértékű képernyőolvasó-barát belépést. A dialógus modális: háttér ne legyen kezelhető, billentyűzetfókusz maradjon belül. Cím `aria-labelledby`, a natív dialógus vagy azzal egyenértékű, ellenőrzött akadálymentes megoldás. Escape és X bezár; backdrop ne legyen az egyetlen bezárási lehetőség. Lépésváltáskor címfókusz és a tartalmi görgetés kezdőpontjának visszaállítása.
4. A fejléc és vezérlők kis magasságon is elérhetőek, a harmadik lépés listája önállóan görgethető. Nincs vízszintes görgetés, levágott szöveg vagy csak hoverrel elérhető funkció. A `prefers-reduced-motion` tiszteletben tartandó.
5. Bezáráskor a fókusz visszatér az Iránytű gombra, a főoldali kiválasztott tér és előnézet nem kerül szándékosan resetelésre. A meglévő desktop hover/focus viselkedést nem írjuk felül; tesztelni kell, hogy a guide megnyitása/bezárása nem okoz új regressziót. A mobil kiválasztás megőrzendő. Útvonalra kattintáskor normál Next Link navigáció, nem közvetlen gyakorlatindítás; a Kagami nem link. Visszatérés a főoldalra zárt guide-dal.

## 5. Forráskód és implementációs határ

Ellenőrzött snapshot: `src/app/page.tsx` a `KincstartoMenu` komponenst rendereli; `KincstartoMenu.tsx` klienskomponens, `adminMode` és lokális `focus` állapot, a publikus href-ek és a Kagami null értéke léteznek. `wreath.module.css` .page rögzített 100dvh magasság, overflow hidden; mobil <=600px kétzónás. Az admin jelző jobb felső helyen található, feltételes. A root `layout.tsx` `TimeThemeEffect` komponenst használ, `globals.css` nappali/éjszakai CSS változókkal. `package.json` szerint `lucide-react` már rendelkezésre áll. A forrásból ellenőrizhető négy publikus belépő route; nem kell élő katalógusadatot olvasni.

Javasolt minimális fájlhatár (új nevek javaslatok):

- `src/app/KincstartoMenu.tsx`: csak publikus trigger/integráció; megőrzendő a teljes HOME-01 blokk.
- `src/app/wreath.module.css`: trigger pozicionálása, ha szükséges.
- `src/components/guide/HomeCompass.tsx`: lokális megnyitás, lépések, hozzáférhetőség, navigáció. Kicsi, később újrahasználható megoldás, de ne legyen előre általánosított spotlight motor.
- `src/components/guide/home-guide-copy.ts`: önálló copy és stabil térkulcsok. A route-okat a létező publikus forrásból adja át a főmenü, vagy ellenőrzött konstansból oldja fel; admin URL-t soha ne adjon át. A Kagami null marad. Ne duplikálja a HOME-01 tartalmat.
- `src/components/guide/home-compass.module.css`: modális felület, reszponzivitás és fókusz.
- Dokumentáció: a jóváhagyott alapdokumentum és G01 ticket repo-beli elhelyezése külön fájlokként (pl. `docs/KINCSTARTO_FOUNDATION.md`, `docs/KINCSTARTO_G01.md`); a guide tervet is őrizzük meg, ha a checkoutban még nincs. `docs/HANDOFF.md` csak valódi ellenőrzött checkpoint után frissüljön.

A konkrét fájlneveket a fejlesztő a friss snapshot alapján minimalizálhatja. Nincs root layout módosítás vagy külön `/a-kincstartorol` route ebben a javasolt megoldásban.

## 6. Elfogadási kritériumok

- AC01: Publikus `/` oldalon az Iránytű jól megtalálható, nyugalmi állapotban a főoldal többi eleme változatlan. Admin főmenüben nincs Iránytű.
- AC02: Nem nyílik meg önműködően; többször megnyitható. Újranyitás 1/3, Vissza/Tovább helyesen működik, nem lép határon túl, minden lépés bezárható.
- AC03: A jóváhagyott HOME-01 copy és tagline-ok diffje üres; mobil első tap előnézet/második tap navigáció, desktop hover/focus és rejtett admin gesztus nem romlik.
- AC04: Négy publikus link a megfelelő tér nyitóoldalára visz, nem indít gyakorlatot. Kagami csak „Készülő tér”, nincs route, tarot- vagy egyéb funkcióígéret az új guide-ban.
- AC05: 320/360/390/420 px mobil, normál desktop és alacsony magasság / fekvő képernyő; nappali és éjszakai téma; nincs ütközés, levágás, vízszintes scroll, a vezérlők elérhetők. A harmadik lépés mobilon olvasható és görgethető, az alapfőoldal nem válik görgethetővé a guide bezárásakor.
- AC06: Billentyűzet Tab/Shift+Tab, Enter/Space, Escape, látható fókusz, logikus címsor és fókusz visszaállítása, képernyőolvasóval használható lépések; 200% zoomnál is kezelhető. Reduced motion. Nem módosítja a napszak témaváltást.
- AC07: Nincs új függőség, storage, hálózati vagy admin adatkezelés. A kapcsolati authoring nem része a diffnek.

## 7. Implementáció utáni ellenőrzés és átadás

Kövessük az `AGENTS.md` és `docs/DEVELOPMENT_WORKFLOW.md` előírásait. A friss checkoutban scope-olt `git diff --check`, `git status --short`, meglévő függőségekkel `npx.cmd tsc --noEmit`, érintett TS/TSX fájlokra ESLint, manuális dev-server QA. Új route/szerver wiring nincs; production build a tényleges patch kockázata szerint, illetve meglévő release workflow szerint. Nincs `npm test` script. A ZIP csak új/módosított fájlokat tartalmazhat; pontos fájlokkal egy PowerShell ellenőrző blokkot az elkészült patchhez kell összeállítani. Commit/push csak sikeres ellenőrzés és külön megerősítés után. A forrás ZIP szándékosan nem teljesen telepített projekt, ne telepítsünk függőségeket csak emiatt.

## 8. Nyitott döntések és korlátok

Az Iránytű szimbóluma, az önkéntes bejárás, a HOME-01 változatlansága és Kagami egyetlen rögzített fókusza felhasználói döntés. A három lépés, a modális forma, a szövegek, a közvetlen térlinkek, a méretezés és a fájlstruktúra e ticket szerkesztési/tervezési javaslatai. A jelenlegi Kagami HOME-01 tarot-szövege ismert, de nem módosítható G01-ben. Kódmódosítás, runtime QA, vizuális eszközteszt, Git commit vagy deploy nem történt. A projekt aktuális checkoutját implementálás előtt ellenőrizni kell.

## 9. Implementációs állapot — 2026. december 7.

A friss `kincstarto-main.zip` alapján elkészült helyi jelölt. A főmenübe egy import és egy kizárólag publikus módban renderelt komponens került; a HOME-01 blokk és minden korábbi menükód változatlan. Az ikon pozicionálása az önálló komponens CSS-moduljában van, ezért a `wreath.module.css` módosítása nem szükséges. A publikus célok és megnevezések a főmenü meglévő `rooms` listájából érkeznek, az Iránytű szövege külön forrásból. A natív `dialog.showModal()` adja a modális működést; nincs új útvonal, függőség, perzisztencia vagy adminfunkció. Az alapdokumentum és a guide-terv a történeti tervezési állapotot őrzik; G01 konkrét megvalósításában e ticket az irányadó.

Ellenőrzés: három TS/TSX szintaktikai ellenőrzés, eredeti menükód pontos összehasonlítása, négy publikus route fájljának és a Kagami új szövegének ellenőrzése; 272 izolált Chromium-állítás (8 viewport × 2 téma), a tényleges CSS és szöveg, sematikus HTML és natív dialógus-interakciók alapján. Ez nem a React/Next.js alkalmazás futtatott tesztje. A teljes telepített tsc/ESLint, a tényleges vizuális ellenőrzés, Safari/iPhone, billentyűzet és képernyőolvasó elfogadása helyi feladat. A HANDOFF a megerősített integráció után frissítendő; ebben a csomagban nincs módosítva, így más párhuzamos fejlesztések bejegyzései nem sérülnek. Nem történt commit, push vagy deploy.
