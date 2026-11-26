# Yasuragi U04 — GPT-projekt → új privát v2 tervezet

Kiindulás: `kincstarto-main(20261126-222555).zip` (U03, `eab040a`).

## Funkció

- Megőrzött U02 GPT-projekt alatt külön, összecsukható projektlistán belüli **Mentés előtti ellenőrzés** és **Új v2 tervezetverzió mentése**.
- A szerver **kizárólag** a megőrzött, SHA-256-tal ellenőrzött projektrekordból veszi a gyakorlást. Kliens nem küldhet v2 gyakorlás-JSON-t a mentési műveletnek.
- Ismét ellenőrzi az aktuális teljes ászanatár-snapshotot (revízió), a `PoseSchema`-t, a v2 topológiát és az eszközlistát. Az U03-ban már felvett póz ugyanazzal az ID-val és normalizált sluggal **átvett**, nem ütközés. Még fel nem vett vagy ütköző javaslat blokkol.
- Az összes aktív útvonalhoz kötelező pózazonosítónak léteznie kell. Az illusztráció/aktív státusz továbbra is a lejátszás és a publikáció ellenőrzésének része: a **privát draft** mentését önmagában nem akadályozza.
- A projektben rögzített alapverzió SHA-ja és az aktuális *legfrissebb, azonos practiceId-jú* v2 tervezet azonossága szükséges. Ha nincs alapverzió, ugyanilyen `practiceId`-val még nem létezhet másik mentett tervezet. A teljes előzménylista maximum 40 lapon át járható be; ismeretlen vagy hibás végpontnál a rendszer megáll.
- A vizsgált állapot SHA-256 lenyomatát mentésnél újraszámítja. Külön jelölőnégyzet és megerősítés szükséges. Változatlan gyakorlás nem generál duplikátumot.
- A mentés kizárólag a meglévő `savePracticeV2Draft` append-only, visszaellenőrzött privát írását használja. A GPT projektet, v1 tervezeteket, ászanatárat, kiadást, publikációt és approval recordokat nem írja.

## Határok

- Nincs új projekt- vagy ászanatár, nem kerül új mező a v2 JSON-ba, nincs automatikus publikálás.
- Az új pózok jóváhagyása, képfeltöltése külön U03 és ászanatár-feladat marad.
- A tervezetelőzmény-ellenőrzés **optimista**: nincs hozzá atomikus, gyakorlásonkénti head-pointer CAS. Párhuzamos mentésekre nincs teljes szerializációs garancia. Mentési bizonytalanságnál a listát ellenőrizni kell, nem automatikusan újrapróbálni.
- A privát, helyi P08 kapu nem helyettesít éles Blob backup/restore tesztet vagy böngészős QA-t. Mobil ellenőrzés <=420px szükséges.

## Próba

1. U02 projektrekord betöltése a v2 adminban, benne már U03-mal átvett, de még képnélküli `draft` pózokkal.
2. A projekt alján U04 előellenőrzés: minden javaslat `már átvéve`, a kötelező azonosítók léteznek, a korábbi tervezet egyezik.
3. V2 mentés csak külön jóváhagyással. Új draft jelenik meg a listában; a régi és a projekt érintetlen.
4. Próbálj ugyanazt még egyszer ellenőrizni: az elavult alapverzió vagy az azonos tartalom megakadályozza a második írást.
5. Hiányzó ászana, rossz slug, elavult alapverzió, korábbi azonos `practiceId`, katalogusrevízió-változás esetén nincs mentés.

Teszt: `node --experimental-strip-types --test scripts/test-yasuragi-u04-project-commit.mjs`, teljes UX/U01–U04 + v2 regresszió, `node scripts/yasuragi-p08-release-gate.mjs --full` helyi Windows-repóban.
