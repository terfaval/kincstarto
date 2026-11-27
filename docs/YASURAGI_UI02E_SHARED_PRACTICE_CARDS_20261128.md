# Yasuragi UI-02e — közös gyakorláskártya, szigorú adathatárokkal

Forrás: `kincstarto-main(20261127-232218).zip`, helyi HEAD a felhasználói napló szerint `f0d2cb7`.

## Döntés

- A publikus `/yasuragi` v1 katalógus és az admin-only `/admin/yasuragi/practices/v2` **ugyanazt a** `YasuragiPracticeCard` megjelenítő komponenst használja.
- Ez **nem** jelenti a két adatforrás vagy a jogosultság összevonását. A kártyakomponens csak cím, időtartam, opcionális, hívó által már biztonságosan feloldott cover URL, Authoringból származó opcionális `featuredPoseIds` és hívó által feloldott képadatok megjelenítésére képes.
- A publikus v1 summary **nem tartalmaz** cover vagy featured pose információt: a közös kártya ezért diszkrét, színváltozatban stabil, **nem valódi** dekoratív felületet mutat. Nem talál ki ászanákat, és nem kér privát admin endpointtól adatot.
- A privát v2 admin kártyákhoz az UI-02d admin-védett URL-feloldása és pose mapje érkezik; hiányzó covernél vagy pózképnél hiba/üres hely látszik, nem helyettesítő alkotás.
- A normál borítókat a Cover Studio készíti külön; a 6–8 kiemelt ászanát a Yasuragi Authoring jelöli ki. A repo tárol, engedélyez és megjelenít.
- A napi ajánlás, kereső, időszűrő, a privát fixture és a v1 publikációs kapu változatlan.
- Nincs új npm-függőség, adatbázis, publikáció, privát route-kitettség, automatikus mentés, v2 lejátszómódosítás vagy publikus cover URL.

## Böngészős elfogadás

1. Admin `/admin/yasuragi/ui-preview`: nappal/este, 6 inaktív minta, kereső és időtartamszűrő. A kártyákon absztrakt, változó színű, egyértelműen dekoratív helyettesítő van, **nem** generált gyakorlatborító; nincs fake ászanasor.
2. Admin `/admin/yasuragi/practices/v2`: mentett v2 kártyák ugyanazzal a cím–időtartam–kép–gombsor felépítéssel, admin-badge, valódi cover/ászanák. `Megnyitás`, `Szerkesztés` működik.
3. Cover nélkül admin kártyán „Még nincs borító”; hibás privát cover URL esetén „Borító nem elérhető”. Ismeretlen ászanáknál nincs fiktív pózkép.
4. 390 és 420 px mobil, desktop, nappal/este, billentyűs navigáció: kártya nem lóg ki, ászanasor vízszintesen görgethető, gombok kezelhetők.
5. Kijelentkezve az admin v2 lista és cover GET/POST továbbra sem elérhető; a publikus `/yasuragi` csak a jóváhagyott v1 összefoglalókat olvassa.

## Következő külön fejlesztés

A jóváhagyott v2 kiadások publikus megjelenítéséhez továbbra is egy önálló, ellenőrzött v2 publikációs szerződés, publikus képfeloldás/asset manifest és kiadási kapu kell. Az UI-02e ezeket **nem** hozza létre. Az arculat festői cover-családja külön assetmunkafolyamatban érkezik, és az új kártya csak az ellenőrzött URL-t fogadja majd.
