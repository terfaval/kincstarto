# KCL-01: read-only forrásexport és független migrációs bizonyíték

Állapot: az eszközök izolált providerrel ellenőrzöttek. Az alábbi **éles exportot, aláírást és importot még nem hajtottuk végre**. Csak külön operátori engedéllyel és a megfelelő hozzáféréssel szabad futtatni. A `fixture` export és annak leltára nem kiadható.

## Natív források és korlátok

| Modul | Read-only forrás | Exportált tartalom |
| --- | --- | --- |
| Shiori | `readSpiritJsonBlob`, `blobCoverStore`/`readRegistry` | publikus könyvkatalógus, borítóregiszter, valamennyi történeti revízióhoz tartozó ledger és kép |
| Kaori | `readKaori` | teljes natív editorial/published katalógus és kiadási előzmény |
| Yasuragi | `listActivePublicReleases`, `listPracticeV2Drafts`/`readPracticeV2Draft`, `readRawPoseSnapshot`, `readEquipmentCatalogue` | aktív v1 kiadások és képek; teljes mentett v2 draftlista; natív póz- és eszközkatalógus. A legacy v2 tárban külön tulajdonosi elfogadási rekord nincs: `accepted` és a v2 aktív ID-set üres. A tervezetet az exportáló nem minősíti elfogadottnak. |

Az export előtti és utáni katalógus-/revízió-ellenőrzés változás esetén leáll. A v1 képek HTTPS-origineit explicit `KCL_MIGRATION_IMAGE_ORIGINS` listában kell megadni. A script nem követ átirányítást és nem olvas más originről. Minden bundle új könyvtárba íródik; hibánál a félkész könyvtár törlődik. A `source.json`, `objects/`, `inventory.json`, `origin.json` érzékeny operátori leltár: repo, ZIP és publikus tár helyett védett, repón kívüli helyen tárolandók. Az export nem ír a natív forrásba.

## Windows PowerShell műveletsor, engedélyezés után

Az alábbi példában a munkakönyvtár `C:\kincstarto`, a kimenet és a kulcs a repón kívül van. A Node parancs ugyanazt a TypeScript/alias betöltőt használja, mint az offline migrációs próbák. A külön auditor a saját gépén, saját privát kulccsal és az exportált bundle másolatával dolgozzon; az aláírás nem az exportáló folyamat része.

```powershell
Set-Location C:\kincstarto
$nodeArgs = @('--experimental-strip-types','--import','./scripts/qa/kaori-ts-import-hook.mjs','--experimental-loader','./scripts/qa/shiori-cover-test-loader.mjs')
$exportRoot = 'C:\KCL-operator\exports\2026-12-11'
$sourceId = 'OPERATOR_REVIEWED_SOURCE_ID' # tényleges, leltárral egyeztetett azonosító
$revision = 'OPERATOR_REVIEWED_REVISION' # tényleges forrásrevízió
$env:KCL_MIGRATION_EXPORT_ACK = 'READ_ONLY_SOURCE_EXPORT'
$env:NODE_ENV = 'production'
$env:KCL_MIGRATION_IMAGE_ORIGINS = 'https://APPROVED_IMAGE_HOST'
foreach ($name in @('KCL_LOCAL_MODE','KCL_WORKSPACE_DIR','KCL_SHIORI_REPO_READ','KCL_KAORI_REPO_READ','KCL_YASURAGI_REPO_READ')) {
  Remove-Item "Env:$name" -ErrorAction SilentlyContinue
}
# Az exportáló gép natív olvasóinak Blob-tokenjeit a jóváhagyott operátori környezet adja.
# KCL_LOCAL_MODE, KCL_WORKSPACE_DIR és KCL_*_REPO_READ ne legyen beállítva.
foreach ($module in @('shiori','kaori','yasuragi')) {
  node @nodeArgs .\scripts\kcl-migration-export.mjs $module (Join-Path $exportRoot $module) operator-live $sourceId $revision
  if ($LASTEXITCODE -ne 0) { throw "Export failed: $module" }
}
```

Az auditor a bundle eredetét a natív exportfolyamat naplójával és a tényleges forrásazonossággal ellenőrzi. Az `origin.json` önmagában nem éles forrásbizonyíték; a független aláíró a teljes `source.json` és minden objektum hashét újraszámolja, majd csak az operátori felülvizsgálat után ír Ed25519 nyugtát. Az alábbi kulcsgenerálást **az auditor gépén egyszer** kell végezni. A privát kulcsot ne másold a repo vagy az importáló gép könyvtárába.

```powershell
$auditDir = 'C:\KCL-auditor\keys'
New-Item -ItemType Directory -Force -Path $auditDir | Out-Null
node -e "const fs=require('node:fs');const c=require('node:crypto');const k=c.generateKeyPairSync('ed25519');fs.writeFileSync(process.argv[1],k.privateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx'});fs.writeFileSync(process.argv[2],k.publicKey.export({type:'spki',format:'pem'}),{flag:'wx'});" (Join-Path $auditDir 'audit-private.pem') (Join-Path $auditDir 'audit-public.pem')
$env:KCL_MIGRATION_AUDIT_ACK = 'INDEPENDENT_SOURCE_REVIEW'
foreach ($module in @('shiori','kaori','yasuragi')) {
  $bundle = Join-Path $exportRoot $module
  node @nodeArgs .\scripts\kcl-migration-sign.mjs $module (Join-Path $bundle 'source.json') $sourceId $revision (Join-Path $auditDir 'audit-private.pem') (Join-Path $bundle 'evidence.json')
  if ($LASTEXITCODE -ne 0) { throw "Audit failed: $module" }
}
```

A kulcsok és az `evidence.json` másolását külön biztonságos operátori folyamat szabályozza. Az importáló csak a független auditor **publikus** kulcsát kapja meg. A száraz terv és az `inspect` nem ír a munkatárba; a terv `releaseEligible:false` értéke szándékos.

```powershell
$env:KCL_MIGRATION_AUDIT_PUBLIC_KEY = Get-Content (Join-Path $auditDir 'audit-public.pem') -Raw
foreach ($module in @('shiori','kaori','yasuragi')) {
  $bundle = Join-Path $exportRoot $module
  $source = Join-Path $bundle 'source.json'
  $evidence = Join-Path $bundle 'evidence.json'
  $inventory = Join-Path $bundle 'verified-inventory.json'
  $inventoryJson = node @nodeArgs .\scripts\kcl-migration-inventory.mjs $module $source operator-live $sourceId $revision $evidence
  if ($LASTEXITCODE -ne 0) { throw "Inventory failed: $module" }
  [IO.File]::WriteAllText($inventory, ($inventoryJson -join "`n") + "`n", [Text.UTF8Encoding]::new($false))
  node @nodeArgs .\scripts\kcl-migration-plan.mjs $inventory
  if ($LASTEXITCODE -ne 0) { throw "Plan failed: $module" }
  node @nodeArgs .\scripts\kcl-migration-operator.mjs inspect $module $source $evidence
  if ($LASTEXITCODE -ne 0) { throw "Inspect failed: $module" }
}
```

Az `inspect` eredményében kapott **modulonkénti pontos `receiptSha`** és a száraz terv tételes emberi jóváhagyása után, kizárólag új, üres, repón kívüli helyi munkatárba szabad importálni. A `backup-root` szintén új és repón kívüli. A lenti blokk szándékosan nem tartalmaz automatikus importot vagy kitalált receiptet: az operátor a jóváhagyott hash-t külön rögzíti.

```powershell
$env:NODE_ENV = 'development'
$env:KCL_LOCAL_MODE = '1'
$env:KCL_WORKSPACE_DIR = 'C:\KCL-operator\new-workspace'
$module = 'shiori' # külön, tételesen jóváhagyva mindhárom modulra
$bundle = Join-Path $exportRoot $module
$approvedReceiptSha = 'PASTE_EXACT_APPROVED_64_HEX_RECEIPT_SHA'
$backupRoot = Join-Path 'C:\KCL-operator\backups' $module
node @nodeArgs .\scripts\kcl-migration-operator.mjs import $module (Join-Path $bundle 'source.json') (Join-Path $bundle 'evidence.json') $approvedReceiptSha $backupRoot
if ($LASTEXITCODE -ne 0) { throw "Import failed: $module; inspect pending receipt and backup before retry" }
```

Az import a signed forrást és a backupot ellenőrzi, üres modulcélt igényel, és pending/completed nyugtát ír. Yasuragi v2 tartalmi elfogadáshoz ezután külön privát teljes/mini kipróbálás és tulajdonosi döntés kell. Éles kiadás, push, deploy és forrásváltás külön engedélyezési folyamat; a fenti lépések nem hajtják végre ezeket.
