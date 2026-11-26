# Yasuragi U02 – v2 GPT projektek privát megőrzése

Dátum: 2026-11-26. Forrás: `kincstarto-main(20261126-212332).zip`, előfeltétel: U01 `e1ee823`.

## Szerkesztői cél

A GPT Unified Authoring marad a fő gyakorlástervező; a vizuális Műhely ellenőrzésre, szöveg- és időzítésfinomításra szolgál. Ha az új `yasuragi.authoring.v2` csomag a teljes v2 gyakorlást **és új pózadatlap-javaslatokat** is tartalmaz, a felhasználó egy művelettel megőrizheti az egészet egyetlen privát, immutábilis projektrekordban.

## Az U02 tényleges határa

- Új admin API: `GET/POST /api/admin/yasuragi/practices/v2/authoring-projects`.
- Új független, append-only namespace: Blob `yasuragi/v2-authoring-projects/<projectId>.json`; lokálisan `private/yasuragi-v2-authoring-projects/<projectId>.json`.
- Egy tárolt rekord: eredeti v2 authoring-boríték (`practice` és minden `poseProposals[]` + illusztrációs brief), ellenőrzött opcionális kapcsolat egy **létező** korábbi privát v2 draft `draftId`/`sha256` értékéhez, létrehozási idő, kanonikus SHA-256 lenyomat.
- A fájl írása egyszeri (`flag:wx`, privát Blob `allowOverwrite:false`); azonos `projectId` és azonos tartalom idempotens találat, eltérő csomag vagy eltérő alapverzió **409 ütközés**. Bizonytalan Blob-siker esetén explicit ellenőrzési figyelmeztetés, automatikus újraírás nélkül.
- Az aktuális ászanatárból újraellenőrzi a v2 szerkezetet, a teljes `PoseSchema`-t, a draft/illusztráció/validált állapotot, a szerkesztői kötelező mezőket, illetve a slug/ID ütközéseket. Nem bízik egy korábban futott kliensoldali előellenőrzésben.
- V2 admin felület: `GPT projekt megőrzése` (csak sikeres előellenőrzés után), privát projektlista és egy régebben megőrzött csomag visszatöltése új előellenőrzésre. A lista csak cím/azonosító/javaslatszám/hash adatokat ad; a teljes csomag külön, adminvédett GET-tel tölthető vissza.

## Kifejezetten NEM történik meg

- **Nincs automatikus ászanafelvétel** a könyvtárba (`savePoses`), illusztrációfeltöltés, állapotváltás vagy jóváhagyás.
- **Nincs automatikus új `yasuragi.practice.v2` draft** a külön v2 draft tárban. A megőrzött projekt tartalmazza az új scriptet és a régi tervezet explicit hivatkozását. Ez tudatosan egyrekordos, atomi megőrzés, nem két külön store-ba író veszélyes kvázi-tranzakció.
- Nincs v1 migráció, nincs v2 publikáció, nincs állandó megnyitott gyakorlásmunkamenet és nincs új nyilvános API.
- Egy már megőrzött projekt nem frissül a katalógus változásától; később történő felvételkor mindent ismét ellenőrizni kell.

## Idempotencia és konfliktus

- A projektnév/ID tartós, 1–80 karakteres, betű/szám/kötőjel/aláhúzás. A fájlútvonal szigorúan a belső prefix alá kerül.
- A hash a teljes csomag és a kiválasztott korábbi draft-hivatkozás kanonikus JSON-jából készül, nem tartalmazza a mentési időpontot. Az objektumkulcsok sorrendje vagy a JSON behúzása nem befolyásolja a hash-t.
- A visszaolvasás szigorúan ellenőrzi az engedélyezett tárolási mezőket, az összefűzött csomag formátumát, a v2 szerkezetet és a SHA-256-ot. Hiányzó, módosult vagy hibás fájl nem alakul át üres projektté.
- Versengő, eltérő tartalmú írás elutasítva. Két azonos írás egyetlen rekordot hagyhat hátra.
- Éles környezetben nincs helyi fájltárolós fallback: hiányzó külön Yasuragi private Blob konfiguráció esetén leáll. Az U02 **ugyanazt a privát, elszigetelt Yasuragi store tokent** használja, külön prefixszel; nem ír a publikációs, Shiori vagy Kaori tárba.

## Következő körök

**U03:** megőrzött pózjavaslatok egyenkénti, kifejezett megerősítéssel végzett átvitele a meglévő CAS-revíziós ászanatárba, aktuális snapshot és újbóli szakmai/séma ellenőrzéssel. Képek/validáció külön.

**U04:** az eredeti v2 script külön, privát verzióba emelése a pózfüggőségek rendezése után, pontos alapverzió-összehasonlítással, lejátszópróbával és későbbi manuális review-val. Nincs automatikus publikáció.

## Ellenőrzés

- `node --experimental-strip-types --test scripts/test-yasuragi-u02-authoring-projects.mjs`: rekord integritás/kanonikus hash/ültközés/hozzáférés és UI/API határ.
- Valamennyi UX01–UX05e, U01 és Y1a–Y1db teszt; P08 quick a forrásban.
- Kötelező user-side `node scripts/yasuragi-p08-release-gate.mjs --full` és helyi Git ellenőrzés **commit előtt**.
- Böngészős manuális teszt: új v2 csomag egy új pózadatlap-javaslattal, mentés, projektlista, visszatöltés, új előellenőrzés, ugyanazon csomag idempotens újraküldése, ütköző ID esete, 420px mobilnézet. Éles Blob-hozzáférést és backupot ez a forrásoldali teszt nem bizonyítja.
