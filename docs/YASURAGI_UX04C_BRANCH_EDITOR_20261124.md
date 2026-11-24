# Yasuragi UX04c – helyi választási és elágazásszerkesztő

**Dátum:** 2026. november 24.
**Forrás:** `kincstarto-main(20261124-001409).zip`
**Határ:** privát v2 szerkesztő, nem publikus kiadás.

## Mit tesz lehetővé?

A hárompaneles Műhelyben egy tartás vagy mozgássor után új időzített döntés hozható létre. A meglévő útvonal automatikusan megmarad alapfolytatásnak, és egy új, szerkesztendő alternatív tartás vagy kétképes átvezető egység indul a második opcióból. Az új ág **újracsatlakozási pontját a szerkesztő választja ki** a meglévő alapfolytatás következő pontjai közül; a rendszer nem következtet jógaoktatási vagy anatómiai átvezetésre. A közös pont ugyanazt az egységet használja, nem készít külön másolatot.

Közvetlen indulásból külön, időkorlát nélküli induló választás hozható létre, szintén megőrzött eredeti alapúttal. Meglévő választásnál szerkeszthető a képes opció, a folytatási cél, az alapértelmezett út és az elérhetőség; hozzáadható legfeljebb nyolc opció, a kettőnél több opcióból pedig biztonságosan törölhető. A magyar vezetőszövegek és címkék a már létező UX04a szerkesztőben változtathatók.

A szerkezeti műveletek **mindig teljes, változatlan eredetiből készült másolaton** dolgoznak, minden esetben a valódi v2 validátor előtt és után. Ciklus, hiányzó célpont, elérhetetlenné váló szakasz, blokkolt alapút, túl sok útvonal vagy tiltott teljes idő esetén elutasítás történik, változás nélkül. Az opció törlése **nem törli automatikusan** a kizárólagosan elérhető ág-egységeket: ha emiatt árva egység keletkezne, a műveletet elutasítja. Ilyenkor a szakaszok és kapcsolatok tudatos, külön szerkesztésére van szükség.

A frissen beszúrt szövegek, időtartamok és képek **szerkesztői helyőrzők**, nem ellenőrzött pedagógiai tartalmak. Egyetlen gomb sem jelent szakmai validálást, publikálást vagy automatikus v1-migrációt. Mentés csak a meglévő privát, szerkezetileg ellenőrzött, új immutable v2 verziót író API-val lehetséges; eredeti verzió és publikus oldal érintetlen.

## Korlátok

- Nem általános gráfszerkesztő: az új választás egyetlen szerkesztendő alternatív egységet hoz létre; később az UX04b egységszerkesztővel bővíthető.
- Egy meglévő opció célpontjának változtatása csak akkor sikerül, ha minden korábbi egység továbbra is elérhető. Nem végez rejtett összekötést, ág-levágást vagy automatikus törlést.
- Nem lehet a hiányzó képek alapján új, ellenőrizetlen ászanát feltételezni. Az új opciók képei a tervezetben már szereplő ászanákból választhatók.
- A helyi ellenőrzés nem bizonyít szakmai jógaoktatási jóváhagyást, éles Blob állapotot, vizuális mobil-QA-t vagy Vercel-deployt.

## Ellenőrzés és kézi próba

- Új UX04c viselkedési tesztek: 11 teszt; ciklus, árva ág, blokkolt alapút, nyolc opció, valódi validátor és immutable forrás ellenőrzésével.
- Felhasználói oldal: az UX01–UX04b és Y1a–Y1d-b regresszió, P08 `--full`, TypeScript és Next.js build elvégzendő Windows alatt, célzott commit előtt.
- Kézi próba: egy lineáris egység után hozz létre választást; válassz későbbi csatlakozási pontot; módosítsd a döntési kérdést; nézd meg mindkét útvonalat az idővonalon; teszteld az alappont átkötését és a visszautasított kört; ellenőrizd álló és fekvő telefonon, 420 px szélességen és billentyűzettel; csak ezután készíts új privát verziót.
