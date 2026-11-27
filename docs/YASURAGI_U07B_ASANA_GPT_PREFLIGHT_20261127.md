# Yasuragi U07b — Ászana Startup Kit és GPT Result előnézet

2026-11-27 · read-only authoring bridge · source: `kincstarto-main(20261127-033600).zip` / U07a `6cc630e`

## Cél

Az Ászanaműhely egyetlen, összecsukható GPT-authoring szakaszában letölthető az **aktuális** revízióhoz kötött, Shiori-szerű Asana Startup Kit. A visszakapott Result JSON szerkesztői változásai és új pózjavaslatai összehasonlíthatók; **U07b semmit nem ment**.

- `GET /api/admin/yasuragi/asanas/authoring`: admin-only, `private, no-store`, `yasuragi.asana.startup.v1`, minden jelenlegi ászana megengedett szerkesztői mezőivel, képreferenciák és tokenek nélkül. Katalógusrevízió `baseRevision`.
- `POST` ugyanezen az útvonalon: admin-only, max. 500 000 UTF-8 bájt, legfeljebb 32 adatlapfrissítés és 16 új javaslat, *kizárólag* előnézet. Friss élő katalógus és változatlan revízió szükséges.
- A Result nem módosíthat `id`, `slug`, `status`, `content_status`, `validated`, `validated_by`, `mannequin_*`, `asset_ref`, `ai_*` vagy kiadási státuszt. Módosítható szöveg és lista, időtartam, kategória, szint, cél, kapcsolódó póz és anatómiai referencia. A PoseSchema és a szövegminőségi kapu minden előnézett módosítást megvizsgál.
- `poseProposals` az U01–U04 borítékban már használt új, képnélküli, draft adatlapjavaslat; a jelenlegi katalógusra futtatott U03 átvételi előellenőrzést használjuk újra. Az egyező ID/slug ütközést jelez, nem frissíti a meglévő rekordot.
- Nincs új író API, új tár, migráció, jóváhagyás, képfeltöltés, törlés vagy publikáció. Az U07a adatlap- és illusztrációmentés külön marad.

## Result szerződés

A letöltött Startup JSON `resultTemplate` mezőjéből indulj. Példa (a `baseRevision` és a pózazonosító az aktuális Kitből származzon):

```json
{
  "format": "yasuragi.asana.result.v1",
  "baseRevision": "<startup.baseRevision>",
  "updates": [
    {
      "poseId": "pose_easy_pose",
      "changes": {
        "summary": "A gyakorló kényelmes, egyénileg alakítható ülőhelyzetet keres.",
        "attention_points": ["A testsúly eloszlása az ülőfelületen.", "A derék és a nyak szabad mozgása."]
      }
    }
  ],
  "poseProposals": []
}
```

Ez **sémaminta, nem kész javaslat**. A `poseId` csak akkor használható, ha szerepel az adott Startupban; a Result mentése nem része az U07b-nek. Ha új póz kell, a `poseProposals` eleme `{ "poseId": "...", "record": { ...teljes PoseSchema draft... }, "illustration": { "brief": "..." } }` legyen. Külön szakmai és anatómiai ellenőrzés szükséges.

## Kézi QA

1. Indítsd a `localhost:3001` oldalt, admin belépés mellett nyisd meg: `/admin/yasuragi/asanas`.
2. Nyisd le: **GPT ászana-authoring** → **Asana Startup Kit letöltése**. Ellenőrizd, hogy a `format` = `yasuragi.asana.startup.v1`, vannak katalógusrekordok és `baseRevision`; nincs kép `asset_ref`.
3. A `resultTemplate` tartalma önmagában betölthető, változatlan előnézettel; az aktuális póz egy `summary` mezőjének javasolt változata előnézetként megjelenik a régi és új értékkel.
4. Próbálj régi `baseRevision`, képcsere (`mannequin_angled`), ismételt pózazonosító vagy idegen státuszmező használatával importálni: az ellenőrzés hibával álljon meg, ne legyen adatírás.
5. `420px` szélességen a lenyíló munkaterület és régi/új különbség jól használható. A meglévő képfeltöltés/Ctrl+V/szövegfinomítás továbbra is működjön.

## Korlátok és további kör

- Az U07b csak *szemantikai és sémabeli előnézet*, nem tárolja, importálja, nem aktiválja a GPT eredményét; egy külön U07c idempotens, CAS-alapú, explicit engedélyhez kötött alkalmazási művelet szükséges.
- A valódi böngészős QA és teljes Next/TypeScript build a Windowsos helyi checkoutban kötelező. A Base ZIP nem tartalmazza a `node_modules` függőségeket és az éles médiát.
- A v1/v2 korábbi működés, az U02–U04 és az aktuális v2 gyakorlásváz változatlan.
