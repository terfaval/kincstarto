# Yasuragi UX02 – közös privát tervezet-áttekintő

Dátum: 2026-11-23. Forrás: felhasználói `kincstarto-main(20261123-184406).zip` + Egységes UI/UX-specifikáció v1.0.

## Mi került a patchbe?

- Új, adminhitelesítést igénylő áttekintő: `/admin/yasuragi/workshop` (noindex, dinamikus és szerveroldalon védett oldal).
- V1 és V2 privát tervezetmetaadatokat a létező, külön, adminvédett GET API-kon keresztül olvassa. Nem ad hozzá összekötött tárolót, új API-jogosultságot, vagy új backend-műveletet.
- Keresés a **betöltött** cím, gyakorlásazonosító és verziómezőkben; formátumszűrés; közös létrehozási idő szerinti rendezés az eddig betöltött oldalakon; külön lapozás V1/V2 formátumonként. Részleges adat/API-hiba esetén az egyik verzió hibája nem törli a másik adatait.
- Új közös áttekintőfül a meglévő Yasuragi Műhely navigációjában.
- Immutable tervezet URL-ről való mélymegnyitása a meglévő V1 és V2 adminban `?draft=<azonosító>` paraméterrel. Az URL-azonosítót a szerver validálja, az admin-jogosultság változatlan, az adatok továbbra is a megfelelő verzióhoz tartozó API-ból érkeznek.

## Biztonsági és termékscope

NEM változott: V1 és V2 script-adatmodell, validátor, v2 motor/lejátszó, v1 közzététel, v2 publikálási tiltás, két privát tároló, jóváhagyási folyamat, API-auth, a publikus `/yasuragi/*` oldalak, képkatalógus, eszközök. Az áttekintő kizárólag olvasásra szolgál, nincs közös formátumú mentés, automatikus konverzió, rejtett publikálás.

Az összesített tervezetlista nem egy teljes verziótörténet. Az első betöltés minden formátumból egy-egy oldalra korlátozódik. Nagy tároló esetén a történet további oldalai külön betölthetők. A listában a „privát tervezet” címke nem jelenti a publikus kiadás állapotának ellenőrzését; egy v1 scripthez létezhet külön publikált kiadás.

## Telepítés

A patch ZIP a projekt gyökérútvonalaihoz viszonyított teljes forrásfájlokat tartalmazza. Az eredeti ZIP minden egyéb fájlja változatlan. Alkalmazás előtt ellenőrizni kell, hogy a módosított célfájlok között nincs megőrzendő helyi eltérés; más, nem érintett staged/unstaged/untracked fájlokat meg kell őrizni. **A patch nem tartalmaz Git-műveletet vagy deployt.**

## Ellenőrzés

Futtatva a forrásból, Node 22.16.0-n:

- `node --experimental-strip-types --test scripts/test-yasuragi-ux02.mjs scripts/test-yasuragi-ux01.mjs`: 8/8 PASS
- `node --experimental-strip-types --test scripts/test-yasuragi-y1a.mjs scripts/test-yasuragi-y1b.mjs scripts/test-yasuragi-y1c.mjs scripts/test-yasuragi-y1d.mjs scripts/test-yasuragi-y1db.mjs`: 64/64 PASS
- `node scripts/yasuragi-p08-release-gate.mjs --quick`: 64/64 + 7/7 + 12 PASS, 1 Zod-teszt SKIP a node_modules hiánya miatt; helyi audit NO_LOCAL_DATA, nem az éles store
- Módosított TSX-fájlok izolált TypeScript szintaktikai transzpilációja: PASS.

**Külön szükséges a telepített felhasználói repóban:** `node scripts/yasuragi-p08-release-gate.mjs --full` (TS + Next build), majd admin bejelentkezéssel asztali/mobil böngészős ellenőrzés. A feltöltött ZIP nem tartalmaz `node_modules`-t. Ebben a munkakörnyezetben a `npm ci --offline` hiányzó csomag-cache miatt meghiúsult, online telepítés sem fejeződött be. Teljes buildet, éles Blob hozzáférést, deployt, vagy böngészős QA-t NEM igazoltunk.

### Manuális ellenőrzési lista

1. Nem admin böngészőben a `/admin/yasuragi/workshop` belépést kér; privát lista nem szivárog.
2. Bejelentkezve betöltődnek a V1/V2 tervezetek vagy külön, érthető tárolóhiba látszik.
3. Kereső, V1/V2 szűrő, frissítés, lapozás és dátumrendezés működik; minden szám a betöltött rekordokra vonatkozik.
4. V1/V2 tétel „Megnyitás” gombja a saját adminban a pontos mentett verziót nyitja meg, az URL nem nyitja meg a másik verzió fájlját.
5. 390 px, 420 px, 768 px és széles asztali nézet; fókuszgyűrűk, szövegtörések, érintési célfelület, nagyított betűméret.
6. V1 publikálás és V2 publikálási tiltás az eredeti adminoldalakon változatlan.

## Következő UI/UX-fejlesztési döntések

- UX03: a végleges V2 lejátszó ergonomikus és akadálymentes kialakítása (központi Kész vezérlő vs. kép- és szövegtakarás, landscape breakpoints, fókuszvisszaállítás, modal, nagybetűs és reduced-motion QA).
- UX04: hárompaneles vizuális v2 szerkesztő (idővonal, egység-előnézet, T/M/E/D, route preview), először a már meglévő immutable JSON mentési határok tiszteletben tartásával.
- UX05: a publikus katalógus/borító/kiemelt ászanasor a v2 frozen asset és release-lánc kialakítása után; a v1 publikált rekordokból hiányzó katalógusmezőket nem pótoljuk kitalált adatokkal.

Az UX v1.0 specifikáció és a legutóbbi UX01 patch eltér a Kész kör helyét illetően; feloldás nélkül egyik sem válhat végleges implementációs döntéssé.
