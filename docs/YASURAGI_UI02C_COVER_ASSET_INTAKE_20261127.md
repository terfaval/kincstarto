# Yasuragi UI-02c: privát cover asset befogadás (2026-11-27)

## Szerepek, nem összekeverendők
- **Yasuragi Cover Studio**: kizárólag eredeti coverképet állít elő; nem választ ászanát, nem módosít JSON-t, nem publikál.
- **Yasuragi Unified Authoring**: a `yasuragi.practice.v2` dokumentumba írja a `catalogue.featuredPoseIds` szerkesztői 6–8 pózazonosítóját; opcionálisan átveszi a megadott `catalogue.coverAssetId`-t.
- **Kincstartó**: fogadja az előállított PNG/WebP-t, privát, tartalomcímzett képként tárolja, feloldja és megjeleníti adminban, illetve később külön engedélyezett publikus kiadásban.

## UI-02c működés
- Privát v2 szerkesztő, **Alapadatok**: PNG/WebP (max. 6 MB, 400×240 – 8192×8192, maximum 35 MP) feltöltése, admin-védett előnézet, hivatkozás eltávolítása a helyi másolatból.
- Szerveroldali MIME/fejléc, méret és képdimenzió-ellenőrzés; az asset ID `yc_<sha256>_<png|webp>` és a privát tárolókulcs `yasuragi/cover-proposals/<id>.<ext>`.
- A feltöltés önmagában **nem módosít immutable tervezetet**. Az ID csak a szerkesztő helyi JSON-másolatába kerül; a meglévő `preview` → `save` ellenőrzéssel új, privát tervezetverzió menthető.
- A `featuredPoseIds` a meglévő v2 JSON-ból olvasott, *csak olvasható* 6–8-as ászanasor a ténylegesen hozzáférhető képekkel. Hiányzó képeket jelzi, nem gyárt helyettesítőt.
- Privát GET/POST: `/api/admin/yasuragi/covers`. Admin session, POST same-origin, no-store, nosniff, tartalomellenőrzés. Nem fogad el URL-t vagy SVG-t; nincs delete, tömeges migráció vagy publikus terjesztés.
- A meglévő külön Yasuragi privát Blob-tokenből (`YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN`) ír/olvas; fejlesztésben ennek hiányában az elkülönített `private/yasuragi-cover-proposals` mappa használható. Production token hiányában fail-closed, mint a v2 tervezetstore.

## Határ és további kör
- A publikus `/yasuragi` ma **v1 publikus kiadásokra** épül, amelyek nem tartalmaznak ilyen borítóazonosítót. Ezt a patch nem változtatja meg és nem tesz ki privát v2 képet publikus URL-re.
- A v2 publikus kiadásakor később egy külön **jóváhagyott publikus médiakópia, manifest, jogkezelés és publikációs ellenőrzés** szükséges. A privát `yc_*` azonosítóból nem keletkezhet automatikusan publikus média.
- A privát tárban feltöltött, de végül tervezethez nem rendelt borító megmarad; automatikus törlést, garbage collectiont később külön auditálva lehet bevezetni.
- A következő UI-körben a képek értelmes, karakter nélküli coverként szerepelhetnek a valódi v2 katalóguskártyákon, a 6–8 kiemelt ászana alattuk. Az UX/arculat külön feladat.

## Kötelező helyi QA
1. Adminban `/admin/yasuragi/practices/v2/edit/<létező draftId>` → Alapadatok → PNG/WebP feltöltés. Kép előnézetben látszik; az oldal még nem mentette a tervezetet.
2. Szerkezeti ellenőrzés, v2 új verzió mentése, később újranyitás: coverAssetId és kép megmarad. A régi tervezet nem változott.
3. Érvénytelen file, túlméret, hamis SVG átnevezve `.png`, nem létező assetId: nem jut át ellenőrzésen; publikus vagy kijelentkezett felhasználó GET/POST 401/403 választ kap.
4. 6–8 ászana az Authoring JSON-ból látszik, nem szerkeszthető a coverfelületen. Hiányzó kép figyelmeztetéssel jelenik meg.
5. Mobil 390/420 px és normál desktop, nappali/sötét téma. Publikus `/yasuragi` változatlan.
6. Production Blob: külön privát tokenből próbafeltöltés, visszaolvasás és izoláció ellenőrzése külön, deploy előtt. A helyi teszt nem igazolja ezt.
