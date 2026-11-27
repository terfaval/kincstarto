# Yasuragi UI-02d — privát v2 gyakorláskártyák, cover + kiemelt ászanák

Forrás: `kincstarto-main(20261127-230329).zip`, helyi HEAD a felhasználói napló szerint `9b4df16`.

## Szerepek

- **Cover Studio**: csak a borítóképet állítja elő. Nem válogat ászanát, nem módosít gyakorlást.
- **Yasuragi Authoring**: a v2 `catalogue.featuredPoseIds` mezőben 6–8 valódi ászanaazonosítót jelöl ki; a `coverAssetId` hivatkozást a v2 tervezet átveheti.
- **Kincstartó**: tárol, adminjogosultság mellett felold, és bemutatja az adatokat. Jelen patch **nem publikál v2-t**, nem hoz létre publikus borítóútvonalat.

## UI-02d hatókör

- A privát v2 tervezetlista (`/admin/yasuragi/practices/v2`) kompakt, reszponzív gyakorláskártyákat jelenít meg.
- A listázó API csak adminjogosultsággal adja vissza a **már mentett, ellenőrzött tervezetek** `catalogue.coverAssetId` és `catalogue.featuredPoseIds` mezőit. Külön, csak az érintett ászanákat tartalmazó név/kép mapet küld.
- A borító az UI-02c admin-védett `/api/admin/yasuragi/covers?id=yc_...` útvonalát használja, kizárólag érvényes privát coverazonosító esetén. Nem tesz privát képet `public/` alá.
- A közös `YasuragiPracticeMedia` megjelenítőréteg nem ír adatot és nem feltételez publikus elérhetőséget. A privát státusz a hívó komponenstől érkezik; később külön jóváhagyott publikus URL-lel használható.
- A 6–8 kiemelt póz kiválasztása változatlanul **csak az Authoring dolga**. A lista nem szerkeszti a mezőt. Hiányzó képeket/azonosítókat megnevezve jelez, nem generál helyettesítő pózt.
- Képhiba esetén a v2 tervezetek listája továbbra is betöltődik, és jelzi, hogy az ászanaképek nem ellenőrizhetők.
- Nincs új npm-függőség, séma- vagy tárolómigráció, privát adatmódosítás, új publikus API és automatikus publikáció.

## Manuális elfogadás

1. Admin `/admin/yasuragi/practices/v2`: mentett tervezetek kártyákként, cím, időbecslés, dátum, `Megnyitás`, `Szerkesztés`.
2. Olyan tervezet, amelynél nincs `coverAssetId`: „Még nincs borító” helyőrző. Ha feltöltött és új tervezetverzióként mentett borító van, az admin-védett kép betöltődik. Rossz/hivatkozott, de nem létező borítónál nincs törött ikon; hibajelzés van.
3. Ha a tervezetben szerepel 6–8 `featuredPoseIds`, ugyanebben a sorrendben megjelennek a valódi ászanaképek, magyar nevekkel. Hiányzó illusztráció nem lesz találomra pótolva.
4. Ászanakép-katalógus átmeneti hibája mellett a tervezetek kártyái olvashatók. Nem kerül át semmi a publikus `/yasuragi` oldalra.
5. Kijelentkezve a privát v2 lista és a cover GET/POST továbbra is védett; ez nem teszi elérhetővé az új v2 lejátszót nyilvánosan.
6. Mobil 390/420 px, desktop és nappali/esti megjelenés: a képsor vízszintesen görgethető; a gombok kezelhetők; a listakártyák nem lógnak ki.

## Következő kapu

A publikus v2 megjelenítéshez **külön** jóváhagyott v2 kiadási szerződés, publikus képmásolat / manifest és biztonsági kapu kell. A privát `yc_*` borító-ID nem publikus médiacím.
