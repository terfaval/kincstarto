# Yasuragi UX04b - biztonságos szerkezeti szerkesztés

**Dátum:** 2026-11-24
**Kiinduló forrás:** `kincstarto-main(20261123-235425).zip`
**Státusz:** privát szerkesztői patch, csak telepített projektben végzett teljes build és böngészős QA után commitolható.

## Megvalósított funkciók

A v2 privát hárompaneles szerkesztőjében a kiválasztott tartás és mozgássor után új tartás, legalább két képes mozgássor vagy átvezető mozgássor illeszthető. A kiválasztott lineáris egység másolható, egyértelmű szomszédos kapcsolat esetén fel/le mozgatható, illetve megerősítés után biztonságosan eltávolítható. Az eredeti privát tervezet változatlan marad.

A valódi elágazásoknál helyi, csak olvasható útvonal-összefoglaló mutatja a folytatási célokat, az alapértelmezett opciót és a jelenleg blokkolt utakat. Az UX04b nem tartalmaz általános gráfszerkesztőt, döntési ágak átkötését, új választási opciókat vagy automatikus újracsatlakozás-kitalálást.

A szerkezeti segédfüggvény minden művelet előtt és után a valódi v2 validátort hívja meg. Nem egyértelmű, többszörös bejövő kapcsolat, hibás képkészlet, időtartam-túllépés, hiányzó cél vagy kör esetén az egész művelet visszautasításra kerül: a korábbi böngészőmemóriás állapot változatlan marad. Az új egységek a már használt ászanákból választanak kiinduló képeket; ezek szerkesztői helyőrzők, nem ellenőrzött oktatási tartalmak.

A módosított tervezet továbbra is csak külön szerkezeti ellenőrzés után menthető az eddig is létező, új immutable privát verziót létrehozó v2 API-val. A mentés nem publikál, nem módosít v1-et, nem vezet be tárolót, nem ment munkamenetet és nem végez szakmai jóváhagyást.

## Korlátok / következő kör

- A választási gráf szerkesztése, valódi elágazás létrehozása, elő-/utóátvezetések szakmai beállítása és elágazások újracsatlakozási pontjainak átállítása UX04c feladat.
- Az új szakaszok kezdő ászana- és T-szövege csupán szerkeszthető alapérték. A kiválasztott ászana nem tekinthető pedagógiailag vagy anatómiailag alkalmasnak automatikus ellenőrzés nélkül.
- Közös találkozási ponton nem rendez át vagy töröl automatikusan szakaszt, hogy ne változtassa meg több útvonal jelentését.
- A szerkesztő privát, a v2 publikus publikálása továbbra is tiltott.
- Teljes böngészős QA (asztali, 420 px, 390 px, fekvő telefon, billentyűzet, fókusz) és teljes Next.js build szükséges.

## Forrásoldali ellenőrzés

- UX01-UX04b tesztek: **35/35 PASS**.
- Y1a-Y1d-b v2 regresszió: **64/64 PASS**.
- P08 `--quick`: **PASS**, a P04.1 élő Zod tesztje telepített `node_modules` hiányában kihagyva; ez a csomag nem igazolja a production Blob állapotot.
- Szigorú TypeScript ellenőrzés a struktúraműveletek és direkt függőségeik esetén: PASS.
- TSX szintaktikai fordítás: PASS. A teljes projekt typecheck és Next.js build csak a Windows telepítőben ellenőrizhető.

## Manuális ellenőrzés

1. Az adminban nyiss egy meglévő, szerkezetileg érvényes v2 tervezetet a hárompaneles szerkesztőben.
2. Válassz lineáris tartást vagy mozgássort. Illessz utána tartást, majd mozgássort és átvezetést; ellenőrizd az új sorrendet és előnézetet.
3. Másolj egy M-instrukciókat tartalmazó egységet: az új ID legyen külön, a vezetőszöveg legyen szerkeszthető, a következő kapcsolat helyes.
4. Próbálj lineáris, egyértelmű szomszédokat mozgatni és törölni; a tartalom ne veszítsen el további egységeket.
5. Egy alternatív útvonalakból egyesülő egységnél a fel/le/törlés utasítás álljon meg, ne módosítsa a gráfot.
6. A döntés kiválasztásakor csak olvasható útvonal-összefoglaló jelenjen meg; nem legyen új elágazás-mentési felület.
7. Ellenőrzés után ments új privát verziót; a kiinduló változat maradjon érintetlen.
