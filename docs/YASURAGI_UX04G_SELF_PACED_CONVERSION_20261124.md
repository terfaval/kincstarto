# Yasuragi UX04g – saját ritmusú egység szerzői létrehozása

**Kiinduló forrás:** `kincstarto-main(20261124-071754).zip`
**Hatókör:** privát v2 hárompaneles szerkesztő. Nem érinti a v1-et, a lejátszómotort, a tárolót vagy a publikációs API-t.

## Új szerkesztői művelet

- Egy már létező, **rögzített idejű** tartás vagy mozgássor külön, visszavonható művelettel `self_paced` egységgé alakítható a helyi szerkesztői másolaton.
- A szerkesztő előre bekéri a maximális és becsült aktív időt, az **önálló kilépési szakasz időtartamát**, valamint annak külön megírt teljes és rövid vezetőszövegét. A vezetőszöveg nincs automatikusan lemásolva a fő T-útmutatásból.
- A Kész az aktív szakaszt azonnal lezárhatja, **de nem ugorhatja át az időzített kilépést**. A felső időkorlát szintén erre a kilépésre vezet; ezt a meglévő Y1b runtime biztosítja, nem új időzítő.
- Az eredeti pózok, képsorrend, M-útmutatások, eszköztippek, kapcsolatok és a mentett immutable tervezet érintetlenek.
- A művelet elutasítja a hibás időértékeket, hiányzó szövegeket, a már eleve érvénytelen tervezetet, az aktív időből kilógó M-instrukciókat és a teljes gyakorlás érvénytelen útvonalait. Sikertelen művelet nem módosít semmit.

## Korlát és ellenőrzés

- A konverzió **csak fixed → self_paced**. A fordított, potenciálisan veszteséges átalakítás nincs a felületen, és nem történik rejtetten.
- A bekért számok induláskor a rögzített időből, felső korlátok közé szorítva töltődnek ki. A kilépési szöveg szándékosan üres, mert ezt az oktatónak kell megírnia; a 15 mp-es javasolt kilépési idő átírható.
- Módosítás után továbbra is szükséges a meglévő privát API szerkezeti ellenőrzése, majd külön **új privát verzió** mentése. Nem történik szakmai jóváhagyás vagy publikálás.
- Célzott UX, v2 regresszió és P08 gyors gate helyben; teljes TypeScript/Next.js build, privát böngészős és mobilos (≤420 px) QA a Windows checkoutban.
