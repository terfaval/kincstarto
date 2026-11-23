# Yasuragi UX03b — V2 privát lejátszó: útmutatás, döntések, lezárás

**Dátum:** 2026. november 23.
**Kiinduló forrás:** `kincstarto-main(20261123-210309).zip`
**Státusz:** megvalósított, privát UX-iteráció; nem publikus v2 kiadás.
**Kapcsolódó specifikáció:** Yasuragi Egységes UI/UX-specifikáció v1.0, 3.2–3.7 és 4. fejezet.

## Változtatások

1. **Egységes vezetőszöveg:** a T/M/D és a szerkesztett kilépési szöveg továbbra is egy közös fő szöveghelyet használ. Az aktuális M-jelzés elkülönített, halk terrakotta jelölést kap; nem kerül rá animált időzítés, automatikus képcsere, gyors egymásra torlódó üzenetsor.
2. **Pózinfó és eszköztipp:** a pózinfó egyértelműen jelzi az időzítés szünetelését, a nyitható eszköztipp pedig azt, hogy önmagában nem állítja meg az órát. A korábbi Tab/Shift+Tab/Escape/fókuszvisszaállítás és a v2 pause reason kezelés változatlan. A tipp és a nyitógomb között ARIA-kapcsolat van.
3. **Döntés:** az eddigi puszta dekoratív kör helyére az aktuálisan választható utak **valódi ászanaillusztrációs kártyái** kerülnek a képoldalra. A szövegoldal megjeleníti a kérdést és az előre szerkesztett, érvényes alapfolytatást, így a gyakorló tudja, mi történik érintés nélkül. Szünetben a döntési gombok nem aktívak. Az automatikus döntési időablakot változatlanul a v2 reducer kezeli; új visszaszámláló nem készült.
4. **Mozgássor:** a rendezett pózképek diszkrét sorszámokat kapnak; kisméretű álló kijelzőn 2+ képnél kétoszlopos rács jelenik meg. Minden kép azonos időben elérhető, nincs carousel vagy animált váltás.
5. **Lezárás:** levegősebb, semleges befejezés, pontszám / teljesítménystatisztika nélkül. A fókusz a záróképernyő címére kerül, amikor a munkamenet véget ér. Mivel ez **privát admin-előnézet**, a visszalépés a Műhelybe vezet; a későbbi publikus kiadásban a specifikáció szerint a gyakorláskatalógusba kell vezetnie.
6. **Fejlesztői demó:** az egyetlen, kizárólag development és admin környezetben elérhető `v2/demo` mintagyakorlás kapott háromképes átvezetést és eszköztippet, hogy a fenti helyzetek végigtesztelhetők legyenek. Az új UI-nézet nem jelent szakmailag validált jógagyakorlást.

## Szigorú határok

- **Nem módosult:** v1 publikus katalógus/lejátszó, v2 szerződés, validátor, reducer/időzítés, tárolás, jóváhagyás, jogosultságok, kiadás, API, hangvezérlés, munkamenet-perzisztencia.
- Az UX03a **Alsó sáv / Középen** Kész-összehasonlítása továbbra is csak a fejlesztői demóban szerepel. Az igazi privát v2 tervezet-előnézet marad az alsó Kész-gombnál. Az elhelyezés végleges jóváhagyása továbbra is nyitott.
- A kilépési, döntési és szüneteltetési motor változatlan. A UI önmagában nem igazolja az anatómiai vagy jógaoktatási tartalmat.
- A teljes Next.js build, a 390×844 / 420×800 / 667×375 / 844×390 mobilnézet és az eszköztipp/infó/lezárás billentyűzetes ellenőrzése a felhasználó telepített repójában és böngészőjében végzendő.

## Ellenőrzési parancsok

```powershell
node --experimental-strip-types --test scripts/test-yasuragi-ux01.mjs scripts/test-yasuragi-ux02.mjs scripts/test-yasuragi-ux03.mjs scripts/test-yasuragi-ux03b.mjs
node --experimental-strip-types --test scripts/test-yasuragi-y1a.mjs scripts/test-yasuragi-y1b.mjs scripts/test-yasuragi-y1c.mjs scripts/test-yasuragi-y1d.mjs scripts/test-yasuragi-y1db.mjs
node scripts/yasuragi-p08-release-gate.mjs --full
```

## Kézi UI-átvétel

Admin + fejlesztői szerver: `/admin/yasuragi/practices/v2/demo`.

1. Kezdés: válassz útvonalat, majd külön nyomd meg a Gyakorlás indítása gombot; előtte az óra ne induljon.
2. Két képes saját ritmusú mozgássor: ellenőrizd a sorszámokat, az időzített M-szöveg kiemelését és mindkét Kész-elhelyezést; a Kész egyszer váltson az authored exit szövegre.
3. Háromképes átvezetés: az összes kép legyen hozzáférhető és követhető sorrendű; telefonon se bújjon vezérlő alá.
4. Egyképes pihenő: az E gomb nyisson eszköztippet, Escape zárja, és a tipp önmagában ne állítsa meg az órát. Pózinformációnál a működés ellenkező: az óra áll, bezárás után folytatódik, hacsak más szünetok is aktív.
5. Döntés: a bal oldali kártyák képei és a kérdés együtt legyen olvasható; az alapfolytatás világos; kézi egyérintéses döntés és időkorlátos alapfolytatás is működjön.
6. Lezárás: nincs idő/progress/teljesítményértékelés; a cím fókuszt kap; Vissza a Műhelybe az adminhoz visz.
7. Ismételd meg legalább 390×844 és 844×390 méretben, 200%-os nagyításnál és `prefers-reduced-motion` módban. A csupán fejlesztői demó production alatt továbbra is 404.

**Korlát:** kódszintű, motor- és gyorskapu-teszt nem egyenlő böngészős képi, valós Blob vagy éles kiadási ellenőrzéssel.
