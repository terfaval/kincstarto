# Yasuragi UX04e – teljes aktív ászanakatalógus a Műhelyben

**Kiinduló ZIP:** `kincstarto-main(20261124-063425).zip`
**Hatókör:** csak privát v2 szerkesztői élmény, nem publikus kiadás.

## Működés

- Új, adminvédett, csak olvasható `/api/admin/yasuragi/practices/v2/pose-catalogue` GET útvonal. A meglévő `loadYasuragiPosePreviews` szolgáltatásból, annak biztonságosan feloldott képeivel dolgozik.
- Csak **aktív** ászanák jelennek meg, és csak a biztonságosan megjeleníthető illusztrációval rendelkezők választhatók. Hiányzó képeket nem helyettesít fantomillusztrációval. A teljes, aktív forráskészlet számát is jelzi. A kapacitáskorlát túllépésénél hibát jelez, nem csonkol titokban.
- A szerkesztő igény esetén tölti be a teljes katalógust. Kereshető magyar név és azonosító szerint. A képek választhatók a tartásokhoz és mozgássorokhoz, illetve a döntési kártyákhoz.
- A `validated` mező állapota látható: az **aktív** katalógusrekord nem egyenlő a szakmai/szerkesztői jóváhagyással. A feltöltött 2026. november 24-i Base ZIP-ben 70 aktív póz rekord szerepel, a `validated` mindegyiknél `false`. Az aktuális éles adatok ettől eltérhetnek.
- A helyi másolat, az M-utasításokhoz kötött képcserét védő logika, a v2 szerkezeti validátor és az új, változtathatatlan privát verzió mentési határa változatlan. A szerver minden új mentés előtt a tényleges aktuális katalógussal ellenőriz.

## Szándékos korlátok

- Nincs új pose CRUD, nincs image upload, nincs automatikus publikus image URL, nincs új perzisztencia, v2 kiadás vagy jóváhagyási automatizmus.
- Nem teszünk úgy, mintha `validated=false` esetén szakmai jóváhagyás történt volna. A szerkesztői képcseréhez kapcsolódó oktatási szövegeket manuálisan át kell vizsgálni.
- A `Base` ZIP képfájlokat kihagyhat; a böngészős képi QA-t a telepített projektben kell végezni, 420px-en is.
