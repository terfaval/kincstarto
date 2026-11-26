# Yasuragi UX05e – helyi Visszavonás / Újra

2026-11-26 · Privát hárompaneles v2 Műhely · célzott szerkesztői ergonómia.

## Használat

- A szerkesztő fejlécében **Visszavonás** és **Újra** gombok láthatók. Legfeljebb 50 helyi szerkesztési lépést őriz a böngésző memóriájában. A gombok csak akkor aktívak, ha valóban van visszaléphető vagy újraalkalmazható módosítás.
- Folyamatos gépelés azonos, fókuszban lévő szövegmezőben egy lépésnek számít. Másik mezőbe lépés, új egység beszúrása, átrendezése, képcsere vagy elágazásszerkesztés külön lépést képez.
- A visszavonás a szerkesztett állapot mellett az adott lépéshez tartozó kijelölést is visszaállítja. Új módosítás visszavonás után törli az „Újra” ágat. Az előzmények számát 50 lépésnél korlátozzuk.
- Szövegmezőn kívüli fókuszban Ctrl+Z / Cmd+Z: visszavonás; Ctrl+Y vagy Ctrl+Shift+Z / Cmd+Shift+Z: újra. Aktív szövegmezőnél a böngésző natív karakter-/szöveg-visszavonását nem írjuk felül; a fejléc gombjai ekkor is a Műhely-lépésekkel működnek.
- Elvetés és sikeres új privát verziómentés után az előzmények kiürülnek. Ellenőrzés, képbetöltés és puszta egységkijelölés nem hoz létre szerkesztési előzménylépést.

## Változatlan biztonsági határok

- A teljes állapot a kliens memóriájában van. Nincs új API, mentési háttérszál, automatikus adatírás, böngészőtároló, kiadás vagy migráció.
- Visszavonás/újra után a korábbi szerkezeti ellenőrzés és mentési jogosultság törlődik: a v2 ellenőrzést **újra** el kell végezni, mielőtt új változtathatatlan privát verzió menthető.
- A változatlan forrásverzió és a v1/publikus lejátszó érintetlen marad.
- A `dirty` és a módosításjelölők mindig az aktuális szerkesztett JSON-t a legutóbbi sikeres mentéshez viszonyítják, nem az előzmények darabszámához.

## Ellenőrzés

Célzott: `node --experimental-strip-types --test scripts/test-yasuragi-ux05d.mjs scripts/test-yasuragi-ux05e.mjs`.
Teljes UX/v2 regresszió és Windowsos `node scripts/yasuragi-p08-release-gate.mjs --full` szükséges. A kézi UI-próbán ellenőrizd a két gomb inaktív állapotát, több szövegmódosítás összevonását, az egységbeszúrás Visszavonás–Újra párját, a szerkezeti ellenőrzés érvénytelenítését, az elvetést, valamint a 420px-es szélességet és a sötét/világos témát.
