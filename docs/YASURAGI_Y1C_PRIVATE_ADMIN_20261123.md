# Yasuragi Y1c – külön v2 import és privát admin-szimuláció

**Forrás:** `kincstarto-main(20261123-134652).zip`, commit `ced5402` az Y1b végén. Az új Y1c kizárólag v2 piszkozatokat kezel; nem migrálja, nem módosítja a v1 scriptet, tárolót, szerkesztőt, jóváhagyást vagy publikációt.

## Fájlok

- `src/features/yasuragi/lib/practice-v2-draft-store.ts`: append-only, SHA-256 ellenőrzött v2 tervezetek. V2 prefix `yasuragi/practice-v2-drafts/`, helyi `private/yasuragi-practice-v2-drafts/`, a már védett `YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN` tároló használatával. Az új tároló nem nyúl a v1 privát verziókhoz. Éles környezetben nincs local fallback.
- `src/app/api/admin/yasuragi/practices/v2/route.ts`: admin-only GET lista és egyedi tervezet, POST `preview` vagy `save`; UTF-8 kérésméret maximum 600000 bájt, csak v2 `draft`. Bounded, forward-only előzménylapozás. Az előnézet az aktuális élő ászanatár képeivel és a jógaeszköz-listával ellenőriz, de nem módosítja azokat.
- `src/app/admin/yasuragi/practices/v2/page.tsx`: szerveroldali admin-védelem. Nincs publikus felület.
- `src/features/yasuragi/components/YasuragiV2DraftAdmin.tsx` és a hozzá tartozó CSS: JSON-fájl kiválasztása, szerkezeti ellenőrzés, új piszkozatmentés, előzmények megnyitása, Y1b-alapú kézi, virtuális idejű szimuláció. A szimulációhoz a valid v2 mellett az összes **kötelező** aktív útvonal-illusztráció megléte szükséges. Ez nem valódi órával futó lejátszó, nem hangkezelés és nem szakmai validáció.
- `src/features/yasuragi/components/YasuragiPracticeAdmin.tsx`: egyetlen link az új v2 adminoldalra; a v1 kezelő többi része változatlan.
- `scripts/test-yasuragi-y1c.mjs`: validátor/runtime forgatókönyvek és a v1/v2 elhatárolás forrásellenőrzése.

## Szerződés és hibahatárok

- A `yasuragi.practice.v1` és `yasuragi.authoring.v1` **nem érvényes** v2 input. A v2 egyelőre nem támogat egységes poseProposal authoring borítékot, tényleges szerkesztést vagy élő játékosforgalmat.
- Egy v2 forrás szerkezetileg helyes lehet hiányzó ászanaképekkel. A mentés ilyenkor engedélyezett, de a manuális szimuláció zárolt; a képi függőségek később újraellenőrizhetők. A jóváhagyás és publikálhatóság ettől külön ellenőrzési réteg (Y1d).
- A tervezetlista és az egyedi tervezet csak adminhitelesítéssel, `no-store` fejléc mellett olvasható. Az egyedi mentés véletlenazonosítót és tartalomhash-t használ, soha nem felülír. Bizonytalan Blob-mentési eredménynél **ne próbáld automatikusan újra**; előbb nézd meg a tervezetlistát.
- A v2 admin API nem tartalmaz `publish`, `signoff`, `revoke`, v1-adatmigrációs vagy nyilvános olvasási műveletet. A v1 publikus `/yasuragi` útvonal és a v1 publikáció változatlan.
- A szimuláció a Y1b reducer tiszta, memóriabeli sessionjét használja; minden kattintás explicit, a +1/+10/+60 másodperces gombok legfeljebb egy fázisig léptetnek. A teszt-óra **nem** helyettesíti a későbbi valós böngészőórát, háttérbe helyezési és eszközteszteket.

## Ellenőrzések

```powershell
node --experimental-strip-types --test scripts/test-yasuragi-y1c.mjs
node --experimental-strip-types --test scripts/test-yasuragi-y1b.mjs scripts/test-yasuragi-y1a.mjs
node scripts/yasuragi-p08-release-gate.mjs --full
```

A forrás-ZIP nem tartalmaz `node_modules` mappát. A telepített Windows repóban a teljes P08 gate futtatja a típusellenőrzést és a Next.js production buildet; utána manuálisan ellenőrizd a védett `/admin/yasuragi/practices/v2` oldalt normál és ≤420px mobil szélességen. Az éles Blob-tároló és szakmai publikáció ellenőrzése **nem** része ennek a patchnek.
