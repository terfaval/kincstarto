# AK03/1 — Ászanacsalád-modell és csak olvasható pilot

Forrás: a felhasználó 2026-12-06-i `kincstarto-main.zip` exportja (ASANA-REVIEW-004 checkpoint), a 74 tételes 2026-12-06T11:14:07.524Z `yasuragi.asana.startup.v1` és az AK03 családpilot v0.1. A repóban található 72 tételes helyi `data/yogi/poses.json` nem az élő katalógus. A patch sem ezt, sem a Blob-adatokat nem írja felül.

## Döntés és határ

A pózcsalád nem a `PoseSchema` új mezője, hanem külön, verziózott szerkesztői registry. Ebben a lépcsőben **forráskódhoz kötött, jóváhagyatlan pilot**, nem élő szerkesztői tároló. Így a meglévő U07c CAS-mentés, az illusztrációs felülvizsgálat és a `poses-relink` nem tudja felülírni a családokat. Az általános `related_pose_ids` mező és a régi automatikus relink működése nem változik. Nincs új adatbázis, Blob-kulcs, migráció vagy pose ID.

A reprezentatív tag kizárólag megjelenítési alap, nem minőségi rangsor és nem gyakorlás-alapértelmezés. Egy póz legfeljebb egy családba tartozik, az önálló pózok teljes értékűek. Legalább két konkrét tag kell egy családhoz; egy később bővítendő egytagú családot most nem kell mesterségesen létrehozni. Minden tag továbbra is saját, változatlan azonosítójú adatlap.

A tagokat a 74 tételes szerkesztői export alapján választottuk. A hét pilotcsalád: Alacsony kitörés (3), Magas kitörés (2), Harcos II (2), Harcos III (2), Lefelé néző kutya (2), Deszkapóz (2), Csónak (2). A Deszkapóz/alkartámasz, Csónak/Alacsony csónak stb. közeli katalóguscsalád, nem azonos terhelésű tartás. A Galamb és a négyes nyújtások nem kényszerülnek egyetlen családba. A besorolás szerkesztői javaslat, nem képi vagy anatómiai jóváhagyás.

## Szerződés

`data/yogi/pose-families.pilot.v1.json`:
- `format: yasuragi.pose-families.pilot.v1`, `status: proposal_only`, `sourceCatalogueRevision`, `sourceGeneratedAt`;
- `families[]`: stabil, új **családazonosító** (`family_...`), `labelHu`, `representativePoseId`, `rationaleHu`, `members[]` (meglévő `poseId`, `differenceHu`);
- `relations[]`: irányított `fromPoseId`, `toPoseId`, `kind`, `rationaleHu`. Öt javaslattípus: `related_movement` (rokon mozgás), `functional_relative` (rokon cél, eltérő terhelés), `functional_alternative` (adott kontextusban mérlegelhető alternatíva), `movement_from_base` (alaphelyzetből indított mozgás), `sequence_component` (mozgássor összetevője). Egyik sem futtatási utasítás, és nincs automatikus inverz vagy tranzitív következtetés.

A `pose-families.ts` szigorú parser visszautasítja az ismeretlen mezőket, státuszokat/típusokat, ismételt családazonosítókat, tagságokat, irányított duplikált kapcsolatokat, önhivatkozásokat, egytagú családot és családon kívüli reprezentánst. A feloldás a teljes aktuális kanonikus snapshotból történik. Hiányzó tagnál/kapcsolatvégnél hiba-diagnosztika (`referencesValid: false`), a hivatkozás látható marad; nem választunk helyette másik tagot. Nem aktív/publikált vagy hiányzó képmetaadatú családtag megjelenik, külön értesítéssel, nem válik automatikusan elérhetővé. `imageReady` csak a meglévő képstátusz/ref jelenlétének jelzése, nem képi QA vagy URL/bájt-ellenőrzés. `validated` az eredeti adatlap jelzője, nem módosítjuk. Az eltérő forrásrevízió jelzés, nem automatikus újrajóváhagyás. A családok száma és hivatkozásai nem kötik meg a teljes katalógus méretét; az önálló ID-ket mindig a jelenlegi snapshotból képezzük.

## Privát ellenőrző végpont

GET `/api/admin/yasuragi/asanas/families`: meglévő `requireAdmin`, Node runtime, dinamikus, private/no-store. Egy `readPoseSnapshot()` hívás; csak a szükséges pose ID, aktuális név, státusz és kép/validáció metaadat jut a válaszba. Nem ad nyers asset refet. A válasz `yasuragi.pose-families.review.v1`, `mode: review_only`, `status: proposal_only`, `saved: false`, `runtimeAlternatives: false`. Strukturálisan hibás konfiguráció/olvashatatlan snapshot: 503. Érvényes konfigurációban feloldhatatlan ID: 200, explicit diagnosztika és `referencesValid: false` (ellenőrzési riport, nem alkalmazható állapot). Nincs POST, PATCH, mentés, jóváhagyás vagy publikálás.

A 74 rekordos exportban: 7 család, 15 családtag, 59 önálló póz, 18 irányított kapcsolatjavaslat; minden hivatkozás létezik, forrásrevízió egyezik. A 72 rekordos helyi forrásadatban minden családtag létezik, de a két támasztott munkaülés hiánya miatt a közöttük javasolt kapcsolathoz 2 hiba jelenik meg. Ez nem indok hiányzó rekordok létrehozására. Az export óta végzett párhuzamos képi módosítás új revíziót adhat, amit a végpont jelez.

## Ellenőrzés és következő lépcső

- 14/14 AK03/1 Node teszt, 25/25 U07a-c regressziós teszt, izolált strict TypeScript a tiszta modellen: sikeres a forrásmásolaton. A tényleges 74 tételes exporttal külön futtatott ellenőrzés sikeres. A 72-es repófixture eltérését külön teszteltük.
- A függőségmentes ZIP-ből teljes Next build, projekt typecheck, auth/böngészős vagy Blob-integrációs teszt nem futott. Helyben `node --experimental-strip-types --test scripts/test-yasuragi-ak03-family-model.mjs scripts/test-yasuragi-u07-asana-studio.mjs scripts/test-yasuragi-u07b-asana-authoring.mjs scripts/test-yasuragi-u07c-asana-apply.mjs`, `npx.cmd tsc --noEmit`, `npm.cmd run build`.
- Helyi admin sessionben (nem éles adatírással) nyisd meg a fenti GET útvonalat. Ellenőrizd a `mode`, `counts`, `sourceRevisionMatches`, `referencesValid`, `diagnostics` mezőket. Kijelentkezve 401. Nincs admin UI vagy mentőgomb ebben a körben. A helyi fixture-rel a két hiányzó, csak kapcsolatban szereplő munkaülés diagnosztikája várt.
- AK03/2: privát családnézet és szerkesztési/mentési workflow. Perzisztencia csak külön, revízióbiztos terv után; új családszerkesztésnél ellenőrizni kell a család- és pózrevíziót is. Az U07 és illusztrációs workflow-t nem kell lecserélni.
- AK03/3: az authoring kit és a gyakorlásszerkesztő opcionális családfelfedezése, konkrét authorált alternatívák és önálló be-/kilépési szövegek. AK03/4: biztonságos explicit variációváltás. A jelenlegi `hold.alternatives`, `sequence.substitutions`, közös T/exit és cue-időzítés itt változatlan. Semmilyen családtagságból nem képezünk automatikus futtatási alternatívát.

Nem történt import, deployment, Git commit, push, póz-, kép- vagy státuszmódosítás.
