# Yasuragi UI-04c - a lejátszó végleges vezérlőelrendezése

Alap: a 2026-11-29 01:34:20 Base ZIP, sikeresen telepített UI-04b (fixed). A felhasználó 127/127 tesztet, sikeres buildet és működő háttérben futást igazolt; a megérkezés, a háromképes elrendezés és a lezárás alapstruktúrája elfogadott. Az UI-04c még kézi vizuális elfogadásra vár.

## Módosítások

- A középső Tovább-vezérlő és a demo összehasonlító kapcsolója megszűnik. A demo és a mentett v2 tervezetek ugyanazt a jobb oldali láblécgombot használják. A gomb saját ritmusú szakaszban jelenik meg, szünetben és a hozzá tartozó kötelező átvezetésben inaktív marad. A runtime engedélyezi a finish eseményt; rögzített időzítés nem ugorható át.
- Az indulás és a Tovább gomb megőrzi a mon rétegekből képzett vízjelet, jól elkülönülő aktív/inaktív, hover, pressed és fókuszállapotokkal.
- Az eszköztipp két hasábos: balra a közös, meglévő `/yogi/props/` képkomponens, jobbra cím és a szerkesztett tipp. Nem változik az eszközök tárolása és az óra működése.
- A megérkezési és döntési választások képei nagyobbak; a kérdés és választások sorrendje, a választás és időzítés működése változatlan. Mobilon és rövid fekvő nézetben az elrendezés korlátozza a képmagasságot.
- A teljes oldal 100dvh marad; a lábléc tartalomhoz igazodhat, kis mobilon két sorba rendeződik. Kivételesen hosszú szöveg esetén az érintett belső tartalom görgethető.

## Határ és QA

A runtime, a böngészőóra, az Authoring, a privát/publikus jogosultságok, az ászanák és a média változatlanok. A demo oldalban kizárólag az elavult `layoutStudy` prop eltávolítása történt. Öt korábbi elrendezésteszt-fájl aktualizálva, három új teszt hozzáadva. Az izolált böngészős vizsgálat helyettesítő képekkel történik, nem teljes React-interakcióval. Helyben: TypeScript, build, majd a 3000-es porton a demo és mentett v2 tervezet. Ellenőrizendő a gomb aktív/inaktív állapota, a kötelező átvezetés, az eszköztipp, a döntési és indulási képek, a 390/420 px és rövid fekvő nézet. A korábbi cache-hiba esetén tiszta fejlesztői újraindítás; ne módosítsuk az auth szabályait.
