# Yasuragi UI-05a – Lebegő minilejátszó (privát v2 próba)

Alap: a `kincstarto-main(20261129-021144).zip` forrás és a felhasználó által elfogadott UI-04c. A v2 publikációs kapu, a v1 lejátszó, a validátor, az Authoring, a katalógus és az adatlap változatlan.

- A Minilejátszó gomb csak aktív/átvezetési/választási szakaszban és a Document Picture-in-Picture API elérhetősége esetén jelenik meg. A natív ablak kezdeti méretkérése 420 × 390 px, amelyet a böngésző korlátozhat. Az ablakot a felhasználó mozgatja és méretezi; nincs automatikus megnyitás.
- Egyetlen React állapot és reducer marad a kiinduló lapon. A portal a teljes gyakorlási felületet kompakt CSS-sel jeleníti meg a PiP dokumentumban, az eredeti lapon csak státusz és visszatérés marad. A rövid vezetőszöveg a már szerkesztett `mini` mező; visszatéréskor a teljes nézet korábbi Rövid útmutatás beállítása érvényes.
- A PiP saját dokumentumába csak stíluslapok, betűosztályok, a relatív képútvonalak base URL-je és a napszaki téma kerül. Nincs új adat- vagy jogosultsági útvonal, új munkamenet vagy perzisztencia. A téma változása szinkronizálódik. Natív X, Teljes nézet, a kiinduló oldal visszatérésgombja és unmount esetén a megfelelő erőforrások felszabadulnak. A természetes zárás és a megszakítás megkülönböztetése megmarad.
- A meglévő böngészőóra egyetlen intervalja az aktuális megjelenítő ablakban fut. Az opener monoton órájának utolsó tickje az áthelyezések között megmarad; a kézi/info/kilépési pause és a 2000 ms-os felfüggesztési védelem változatlan. Háttérfuttatási vagy OS-alvási garancia nincs.
- Ha nincs támogatás, marad a teljes nézet. Megtagadott megnyitáskor a teljes nézetben egy állapotüzenet jelenik meg, nem indul második ablak vagy session. Nincs mobil OS-szintű mindig-felül ígéret. Navigáció/frissítés esetén a munkamenet nem folytatható.

## Ellenőrzés

A korábbi 130 regresszió + 5 új teszt: 135/135. A mini-window segédmodul önálló strict TypeScript ellenőrzése sikeres. A böngészős geometria ellenőrzése izolált HTML-fixture-ökkel történik, nem teljes React/Next.js alkalmazásban. A natív PiP próba ebben a környezetben a böngésző loopback elérési korlátozása miatt nem volt végrehajtható. A tényleges Windows Chrome PiP-lifecycle, interaktivitás és teljes build helyi ellenőrzést igényel.

Kézi QA: helyi demo és mentett v2 tervezet. Indítás, Minilejátszó, natív ablak méretezése, másik alkalmazás előtérbe hozása, T/M és átvezetés, információ-szünet, eszköztipp, alternatív póz, döntés, kézi szünet, visszatérés és újranyitás, natív X, zárás, kilépési megerősítés. Ellenőrizd a monoton eltelt időt és az egyszeri safe exit-et. Az eredeti tabot ne zárd be munka közben. A böngésző korlátozásait valós körülmények között kell felmérni.
