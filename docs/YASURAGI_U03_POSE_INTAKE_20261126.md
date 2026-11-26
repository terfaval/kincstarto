# Yasuragi U03 – GPT ászanajavaslatok külön, ellenőrzött felvétele

Dátum: 2026-11-26. Forrás: `kincstarto-main(20261126-220017).zip` (U02 commit: `732d019`).

## Funkció

A v2 admin **Megőrzött GPT projektek** részében egy U02 privát, immutábilis projekt betöltése után külön **Ászanajavaslatok átvétele** blokk nyílik. Kattintás nélkül nincs pózírás. Egyesével megtekinthető minden javaslat szerkesztői státusza és illusztrációs briefje. A valódi, jelenlegi ászanatárból olvasott CAS-revízió alapján az alábbi állapotok jelennek meg:

- `ready`: új, jóváhagyatlan és kép nélküli, aktuális `PoseSchema`/minőségellenőrzésen átment javaslat;
- `collision`: ID vagy normalizált slug már szerepel az ászanatárban, felülírás tilos;
- `invalid`: teljes sémának vagy szerkesztői minőségnek nem megfelelő;
- `unsafe`: jóváhagyott/aktív vagy képpel rendelkező, eltérő ID-jú, validálóval jelölt rekord.

A felvétel külön jelölőnégyzetet, natív megerősítést és szerveroldali `confirm:true` mezőt igényel. A szerver **minden POST esetén** újraolvassa és ellenőrzi az eredeti U02 projektet, annak SHA-256 lenyomatát, az adott `poseId` tagságát, a teljes `PoseSchema`-t és a minőségellenőrzést, valamint a jelenlegi katalógus revízióját. Csak `store.savePoses([...poses, record], expectedRevision)` CAS-műveletet használ. Párhuzamos vagy ismételt ütközés 409, nem update és nem automatikus retry.

### Privát API

`GET /api/admin/yasuragi/practices/v2/pose-intake?project=<projectId>` – adminjog, no-store; aktuális read-only állapotok, revízió és projekt SHA, nincs nyers ászanatár-snapshot.

`POST /api/admin/yasuragi/practices/v2/pose-intake` – adminjog és same-origin védelem, max. 4096 bájt; kizárólag `{projectId,projectSha256,poseId,expectedRevision,confirm:true}`. Egyetlen új draft póz mentése a meglévő CAS ászanatárba.

### Kifejezett határok

- Nem módosítja az eredeti U02 projektrekordot vagy a gyakorlás `yasuragi.practice.v2` scriptjét.
- Nem importál képet, nem lépteti a pózt `active`/`published`/`validated` állapotba, nem készít review-pecsétet, és nem publikál.
- A mentés után nem olvassa automatikusan újra a potenciálisan késleltetett Blob-snapshotot; másik pózhoz külön friss ellenőrzés szükséges.
- A v1 Unified Authoring, a v2 publikus lejátszó és a v2 önálló gyakorlásimport változatlan. Az U04 lesz a v2 script külön, verzióhoz kötött tervezetmentése.
- Éles Blob-írás és visszaállítás, manuális böngészős QA és mobil <=420px még ellenőrzendő. A forrás ZIP nem tartalmaz `node_modules`-t; a teljes TypeScript/Next build a Windowsos helyi telepítő kötelező kapuja.

## Manuális átvételi próba

1. A `/admin/yasuragi/practices/v2` oldalon nyiss meg egy U02-ben megőrzött, legalább egy teljes pózjavaslatot tartalmazó GPT projektet.
2. A megnyíló **Ászanajavaslatok átvétele** blokkban nézd meg az aktuális állapotokat; válassz egy `ready` rekordot.
3. Ellenőrizd a slugot és a briefet, pipáld ki a megerősítést, majd fogadd el a második megerősítő dialógust.
4. Az új póz az ászanatárban `draft`, `content_status:draft`, `validated:false`, kép nélkül jelenjen meg. A GPT-projekt és a v2 tervezet maradjon változatlan.
5. Próbáld újra ugyanazt: az import 409-es ütközést jelez, nem ír felül. Két külön, korábban ismeretlen javaslat között mindig frissítsd az ászanatár revízióját.
6. Ellenőrizd 420 px szélességen. Ha nincs mentett GPT-projekted, csak az üres lista és az API read-only ellenőrzése végezhető el; valós importot nem szimulálunk titokban.
