# Yasuragi UX04a – hárompaneles, privát v2 vizuális szerkesztő

**Dátum:** 2026-11-24
**Kiinduló ZIP:** `kincstarto-main(20261123-233046).zip`
**Státusz:** implementált első szerkesztői iteráció; a felhasználói teljes build és vizuális QA még szükséges.

## Tartalom

- Új, admin-only szerkesztő: `/admin/yasuragi/practices/v2/edit/[draftId]`, csak ellenőrzött immutable v2 tervezetazonosítóval, `noindex` metaadattal.
- Bal panel: az **alapértelmezett útvonal valódi kapcsolatai** szerint bejárt egységek és az alternatív ágak külön felsorolása. Az elágazások gráfját a UI nem módosítja. Hibás gráf nem okoz végtelen ciklust a szerkesztő navigációjában.
- Középső panel: a kiválasztott tartás, rendezett mozgássor vagy döntés tényleges ászanaképeinek előnézete; azonnal frissülő szerkesztett T/D-szöveg és M-instrukciósor, teljes/rövid szövegváltás. Nem szimulált óra.
- Jobb panel: cím, rövid ismertető, intenzitás, elsődleges napszak és verziójelölés; egység neve, meglévő időzítési mód paraméterei, T-szöveg, M-időzítés és szöveg, E-eszköztippek, D-szövegek és opciófeliratok. A maximális/időzítési korlátokat a valódi v2 validátor ellenőrzi.
- Szerkesztés külön **böngészőmemóriás másolaton**. Nem mentett állapotjelző, böngészőlap elhagyási figyelmeztetése, saját belső navigációnál megerősítés.
- A meglévő privát API `preview` ellenőrzése után **csak a változatlanul egyező** ellenőrzött JSON menthető a meglévő `save` művelettel új, immutable privát tervezetként. Az eredeti tervezet megmarad. Ismeretlen vagy képhiányos, de szerkezetileg érvényes piszkozat menthető; a valódi lejátszópróbához a külön kép-/szakmai ellenőrzés továbbra is szükséges.
- Új belépés a meglévő v2 adminban egy megnyitott tervezetnél.

## Kifejezett UX04a korlátok

- **Nincs** új API, v2 publikálás, v1-migráció, új tartós tárolás, autosave, tárolt lejátszási előrehaladás vagy időzített előnézet.
- Az egységek/ágak hozzáadása, törlése, másolása, átrendezése, gráfkapcsolatok módosítása, a timing-mód váltása, ászanahelyettesítések és a katalógus összes metaadatának szerkesztése az UX04b–c kör feladata.
- Az admin hárompaneles szerkesztő első iterációja mobilon egy oszlopra vált. A teljes többágú szerkesztés elsősorban asztali cél.
- V2 nyilvános publikálása továbbra is tiltott. A képek/anatómia szakmai jóváhagyását nem helyettesíti a v2 validátor.

## Ellenőrzés

A feltöltött, függőségek nélküli forrás-ZIP-en lefutott:

- `node --experimental-strip-types --test scripts/test-yasuragi-ux01.mjs scripts/test-yasuragi-ux02.mjs scripts/test-yasuragi-ux03.mjs scripts/test-yasuragi-ux03b.mjs scripts/test-yasuragi-ux04a.mjs` — 26/26 PASS.
- `node --experimental-strip-types --test scripts/test-yasuragi-y1a.mjs scripts/test-yasuragi-y1b.mjs scripts/test-yasuragi-y1c.mjs scripts/test-yasuragi-y1d.mjs scripts/test-yasuragi-y1db.mjs` — 64/64 PASS.
- `node scripts/yasuragi-p08-release-gate.mjs --quick` — PASS; a lokális ellenőrzés `NO_LOCAL_DATA`, nem az élő Blob bizonyítéka, függőségek hiányában egy korábbi ellenőrzés kihagyható.
- A módosított/új TypeScript-fájlok izolált szintaktikai fordítása — PASS, és a tisztán TypeScript szerkesztő segédfüggvények szigorú típusellenőrzése — PASS.

A tényleges **teljes `--full` kaput (TypeScript + production Next.js build)** a felhasználói, telepített repóban futtatni kell, mielőtt az UX04a-t célzottan commitoljuk.

## Manuális UI QA

1. Admin belépéssel nyiss egy már mentett v2 tervezetet, majd „Hárompaneles szerkesztő megnyitása”. Kijelentkezve az editor nem érhető el.
2. Módosíts T/M/E/D szöveget, változtass időtartamot, és ellenőrizd, hogy a képek és az élő szövegelőnézet azonnal frissülnek.
3. Próbálj érvénytelen M-időablakot létrehozni; a validátor jelezzen hibát, mentés ne lehetséges.
4. Javítsd a hibát; az ellenőrzött és változatlan tartalom új privát verzióként menthető, az eredeti változat változatlan marad.
5. Teszteld a 390×844, 420×800, 844×390 és asztali nézeteket; fókusz, 200%-os nagyítás és csökkentett mozgás.
6. Az UX04a képelőnézete nem időzített lejátszó; a kiinduló privát lejátszópróba a saját útvonalán nyílik. Publikus v2 route vagy kiadási művelet nem került hozzáadásra.
