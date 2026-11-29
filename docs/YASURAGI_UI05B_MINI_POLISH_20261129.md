# UI-05b — Minilejátszó: információ, fejléc és lezárás

Alap: a 2026-11-29 021144 snapshot és a telepített UI-05a patch. Csak a megjelölt fájlok módosulnak; a telepítő ellenőrzi a pontos alapfájllenyomatokat. A UI-05a natív PiP ablaka a felhasználó Chrome-próbájában működött, átméretezhető és munka közben is látható volt.

- Mini pózinformáció: a képek átmenetileg rejtettek, a teljes gyakorlótér a szövegé. Tudnivalók/Igazítás, görgethető tartalom, Vissza, fókuszvisszaállítás. Az információ szünetelteti az órát; az eredeti kézi szünet megmarad.
- Mini lezárás: nincs Kaori/Tamayura ajánlás; teljes nézetben természetes befejezés után változatlanul elérhető.
- A böngésző saját fejlécének színe és X-e nem webes CSS-tulajdonság. A `disallowReturnToOpener` csak a natív visszatérési ikont rejtheti el. Belső fejléc: keret nélküli Teljes nézet, külön Megszakítás (megerősítéssel, X nélkül), privát próba jelzés.
- Teljes méretben a mini megnyitása a jobb alsó sávban, a Tovább előtt; kis szélességen ikon, feliratozott hozzáférhető név. A Tovább továbbra is az egyetlen finish művelet.
- Eszköztipp, időzítés, munkamenet, authoring, jogosultság és publikus v1 változatlan. Nincs új függőség, nincs tárolás vagy publikálás.

## Ellenőrzés

Helyben: regresszió, TypeScript, build és célzott Git whitespace ellenőrzés. Chrome-ban: 420×390 és kisebb/nagyobb álló vagy fekvő ablak; mindkét információs fül, hosszú szöveg végiggörgetése, Vissza és kézi szünet megőrzése; eszköztipp; mini lezárás, teljes lezárás, natív X és Teljes nézet; teljes lejátszó jobb alsó mini gombja. A böngésző saját fejlécét nem módosítjuk. Nincs automatikus commit/push/deploy.
