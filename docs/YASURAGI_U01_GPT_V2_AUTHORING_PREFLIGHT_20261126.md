# Yasuragi U01 – GPT v2 Authoring Kit és import-előellenőrzés

Dátum: 2026-11-26. Forrás: `kincstarto-main(20261126-210546).zip`.

## Szerkesztői döntés

- Elsődleges alkotó: GPT Unified Authoring; a hárompaneles Műhely csak szöveg-/időzítés-finomhangolás, nem a fő gyakorlásépítő.
- V1 `yasuragi.authoring.v1` és V2 `yasuragi.practice.v2` változatlan formátumként és privát tárként marad meg.
- U01 hozzáadja a v2 `yasuragi.authoring-kit.v2` exportot és az opcionális `yasuragi.authoring.v2` boríték **read-only előellenőrzését**. Az önálló `yasuragi.practice.v2` fájl továbbra is importálható.

## Felhasználói út

1. Admin: `/admin/yasuragi/practices/v2` → **Aktuális v2 Authoring Kit letöltése** (`GET /api/admin/yasuragi/authoring-kit/v2`).
2. A Kit átadása a GPT Unified Authoring munkafolyamatnak. A v2 gyakorlás közvetlen exportja `yasuragi.practice.v2`. Ha új ászana is szükséges, az output `yasuragi.authoring.v2`: `{format,status,projectId,practice,poseProposals[]}`; a `practice` önálló teljes v2 script, a javaslat teljes `PoseSchema` rekordot és képi briefet tartalmaz.
3. V2 adminon JSON feltöltése, opcionálisan mentett privát v2 draft kiválasztása összehasonlításra, **Előellenőrzés**.
4. A szerver adminvédelem mögött, egy aktuális katalógussnapshotból ellenőrzi a v2 struktúrát, a kötelező/opcionális ászanákat, a jelenlegi képállapotot, a javaslatok teljes `PoseSchema`-ját és új ID/slug ütközéseit. Az összehasonlítás csak az egységazonosítók, metaadatok és kezdőútvonal változásait listázza (a mentett alapverzió tartalma nem kerül a válaszba).
5. **Önálló v2 vagy nulla javaslatos boríték:** sikeres előellenőrzés után a már létező szerveroldali v2 `save` API-val új, immutábilis privát tervezet menthető. A szerver a teljes v2-t újravalidálja. A lejátszhatósághoz továbbra is minden szükséges kép kell.
6. **Új pózjavaslatot tartalmazó boríték:** a mentés U01-ben SZÁNDÉKOSAN NEM ELÉRHETŐ, mert a pózjavaslatok tartós, ellenőrizhető, v2-höz rendelt tárolása még hiányzik. Az eredeti helyi JSON-fájlt meg kell őrizni.

## Kötött határok

- `POST /api/admin/yasuragi/practices/v2/authoring-preflight` **nem ír** semmilyen tárba; nincs publikáció vagy jóváhagyás. Méretkorlát 600 KB kérésenként; fájlfeltöltés a UI-n 500 KB.
- `GET /api/admin/yasuragi/authoring-kit/v2` admin-only, `private, no-store`, a valódi PoseSchema JSON Schema exportja. Nem tartalmaz privát gyakorlásokat, titkokat vagy nyers képadatot.
- A `validated` könyvtári mező nem jelent teljes gyakorlásjóváhagyást. A javasolt póz nem aktív képpel rendelkező póz, és nem oldja fel a lejátszási blokkert.
- Nincs változás: v1 import, v1 pose-create, v2 raw `preview/save`, v2 draft store, v2 review/publikáció, lejátszó, editor, Blob-útvonalak és admin jogosultság.
- `yasuragi.authoring.v2` U01 új, opcionális output-szerződés. A GPT skillnek ezt később az aktuális v2 Kit alapján kell exportálnia. A kit/előellenőrzés nem módosítja önmagától a skill instrukcióit.

## Következő mérföldkövek – nem részei U01-nek

**U02** – v2 authoring-boríték pózjavaslatokkal: új, privát, append-only, integritásvédelemmel ellenőrzött authoring projekt tárolása, a v2 draft és javaslatok összekapcsolása. Nincs automatikus könyvtári import. Pontos idempotencia/konfliktus politika szükséges.

**U03** – javaslatonként explicit, CAS-verziózott új ászanatervezet felvétel a meglévő Unified Admin/ászanatár munkafolyamatába, slug/ID ütközés- és állapotellenőrzéssel. Kép külön jóváhagyva.

**U04** – v2 gyakorlás változatlan scriptjének ellenőrzött felvétele/összehasonlítása a pózfüggőségek rendezése után; privát lejátszópróba, majd külön szakmai review. Publikáció továbbra sem következik az importból.

## Tesztelés és fennmaradó ellenőrzés

- A tiszta helper, frontend-integráció és API határok célzott tesztjei; UX01–UX05e és Y1a–Y1db regresszió változatlanul passzolnak az offline forráson.
- Nincs becsomagolt `node_modules`; a felhasználó Windows gépén kötelező a teljes `P08 --full`, amely tartalmazza a TypeScript és Next.js build ellenőrzést.
- Manuális admin böngészős tesztek: régi v2 JSON és új Kit letöltése; nulla javaslatos boríték; hiányzó/javasolt ászana; meglévő v2 verzió összehasonlítása; 420px mobilnézet. Ne indíts teljes vagy ismételt importot a pózjavaslatos csomaggal.
- A helyi adat- és buildteszt nem igazol Vercel Blobot, éles deployt vagy szakmai jóváhagyást.
