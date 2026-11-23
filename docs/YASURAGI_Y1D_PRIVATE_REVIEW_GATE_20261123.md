# Yasuragi Y1d-a – Privát v2 szerkesztői jóváhagyási kapu

Dátum: 2026-11-23 · Forrás: `kincstarto-main(20261123-144522).zip` · Szülő-commit: `1311b92`

## Biztonságos szakaszolás

A **Y1d-a** csak v2 szerkesztői kaput és megváltoztathatatlan privát jóváhagyási nyugtát ad. **Nem aktiválja a v2 kiadást**, nem változtat a v1 jóváhagyási és publikációs útvonalakon, nem tesz v2 tartalmat publikus katalógusba, és nem módosítja a v2 scriptet. A v2 publikus lejátszó, a biztonságos borítóasset-feloldás és a v2 release store/olvasó hiányzik. A jelenlegi adminban megjelenő `publication.eligible` minden esetben `false`; nincs `publish`/`revoke` API-ág.

## Működés

1. Kizárólag mentett, változatlan `yasuragi.practice.v2` tervezet nyitható meg a `/admin/yasuragi/practices/v2` felületen.
2. A `/api/admin/yasuragi/practices/v2/review?draft=<azonosító>` GET auth után egyszerre olvassa az immutable tervezetet és az aktuális élő ászanakönyvtárat. A szerkezetet újraellenőrzi, külön blokkolja az elérhető ágak képhiányát, az ismeretlen eszközt, a nem aktív / nem validált / nem ellenőrzött tartalmat vagy képet, illetve a privát képlinket. A kép-URL ellenőrzése formátum- és célhost-alapú; nem helyettesít tényleges hálózati képbetöltési próbát.
3. A kapu a szükséges és kiegészítő képhivatkozásokat is ellenőrzi, az érintett teljes kanonikus pózrekordok és a felhasználható nyilvános kép-URL-ek lenyomatát rendezetten SHA-256-tal számítja ki.
4. A szerkesztő három nyilatkozatot saját ellenőrzése alapján jelöl; a szerver egyiket sem fogadja el hiányzó vagy nem `true` értékkel. A POST `signoff` kizárólag a GET-ben kapott draft- és könyvtárhash pontos egyezésekor ment új, privát, immutable naplóbejegyzést.
5. A nyugta az új `yasuragi/practice-v2-reviews/<draft-id>/<receipt-id>` privát tárban él. Nem keveredik a v1 naplóval vagy a nyilvános kiadásokkal; a szerver a privát tár hozzáférés-elkülönítését érvényesíti. A GET megmutatja, hogy a legfrissebb nyugta aktuális-e. Ha a script vagy bármely érintett élő pózrekord/kép hivatkozása megváltozik, új ellenőrzés és új nyugta kell.
6. A régi nyugták nem törlődnek; a GET `history=1` és `cursor` csak adminnak ad lapozható előzményeket.

**Korlátok:** Az aláírás emberi szerkesztői állítás; nem helyettesít klinikai/szakértői felülvizsgálatot vagy minden böngészős QA-t. A v2 runtime még nem fut nyilvános környezetben. A jelenlegi v2 admin próba virtuális órás, nem valós időzítési teszt. A v2 coverAssetId egyelőre csak opaque azonosító; nyilvános borítóellenőrzése külön munka.

## Következő szakaszok

- **Y1d-b (csak a teljes publikus v2 player és assetlánc után):** változtathatatlan v2 kiadás, release-integritás, külön privát publikációs tár, CAS/revoke, frozen képek, publikált-piszkoszat visszaolvasási tesztek, nem publikálható hibás ágak; v1 változatlan.
- **Publikus v2 player:** felhasználói óra, mobil/desktop képelrendezés, per-pose info, E-popover, Kész overlay, prestart és in-session döntések, biztonságos kilépés, szünet/hidden-tab, vége; nincs folytatási mentés.
- Éles Blob-tár, backup/restore, jogosultság, böngészős és <=420px mobil QA külön végzendő. Sem a patch, sem a teszt nem jelenti ezek igazolását.

## Fájlhatár

Újak: `practice-v2-review.ts`, `practice-v2-review-store.ts`, `api/admin/yasuragi/practices/v2/review/route.ts`, `YasuragiV2ReviewPanel.tsx`, `test-yasuragi-y1d.mjs`, ez a dokumentum.
Módosul: kizárólag `YasuragiV2DraftAdmin.tsx` (a jóváhagyási panel megjelenítése mentett v2 tervezet mellett).
