# Yasuragi UX01 — közös Műhely-navigáció és lejátszóvezérlők

## Miért van két külön admin?

A v1 és v2 eltérő import-kontraktusokat, privát piszkozatkezelést, jóváhagyási szabályokat és kiadási képességeket használ. A külön admin fejlesztési védőkorlát volt, nem végleges információs architektúra. V1 és v2 adatot nem szabad hallgatólagosan összevonni vagy automatikusan migrálni.

## Mostani változás (UI/UX-01)

- Az adminok közös Yasuragi Műhely-navigációt kapnak, világos V1 projektek / V2 tervezetek fülekkel és azonos tájékozódási pontokkal.
- A tényleges közös tervezetlista a **következő UX-fázis**, ez a patch még megtartja a két védett külön oldalt és az összes változatlan backendet.
- A 2026-11-23-as aktuális Authoring Kit `yasuragi.authoring.v1` importot támogat; ezt a letöltőcímke nyíltan jelzi.
- A V2 lejátszó **Kész** vezérlője már nem takarja el az ászanaképeket: az alsó vezérlősávban található. A motor `finish` eseménye változatlan.
- Pózinfó / eszköztipp legalább 44×44 px-es célfelület; változatválasztó minimum 44 px. 420 px-nél teljes szélességű Kész gomb és alul maradó vezérlősáv.
- A helyi UI-próba `/admin/yasuragi/practices/v2/demo` útvonalon, **csak adminként és csak development módban** érhető el. Valódi ászanatári illusztrációkat használ a feltöltött 2026-11-23-as kitben szereplő, aktív pózazonosítókkal, de a teljes forgatókönyv szintetikus és **nem szakmailag jóváhagyott gyakorlat**. Képhiánynál elutasítja az indítást.
- A régi V1 lejátszó, publikálás, piszkozatok, privát tárolók, middleware/proxy és API-k érintetlenek.

## Következő UX-kör

1. Egy közös, formátumot jelző *tervezetlista*; szükség szerint backend adapterekkel, jogosultság vagy tároló összevonása nélkül.
2. Azonos részletező szerkezet a V1/V2 adatok felett: tartalom és képek → ellenőrzés → lejátszópróba; a kiadás csak a támogatott verziónál elérhető.
3. Belső v2 UI-demó gyakorlati böngészős értékelése 420 px vagy kisebb nézetben, fókusz-, olvashatóság- és képkivágási próbával.
4. Az elfogadott UI után közös tervezetlista és projekt részletezőjének tervezése.

## Verifikáció

Célzott tesztek: `node --experimental-strip-types --test scripts/test-yasuragi-ux01.mjs scripts/test-yasuragi-y1db.mjs scripts/test-yasuragi-y1c.mjs`.

Windows teljes kapu: `node scripts/yasuragi-p08-release-gate.mjs --full`. Ez csak helyi buildet ellenőriz, nem éles Blob-ot, nem tényleges böngészős UI-elfogadást.
