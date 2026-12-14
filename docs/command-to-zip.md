# Kincstartó fejlesztési ZIP és patch futtatás (Windows PowerShell)

A parancsokat a repository gyökeréből futtasd. A forrás ZIP fejlesztési pillanatkép; nem telepítő, tartalmi Startup vagy biztonsági mentés.

## Friss Base export

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\create-main-zip.ps1
```

Az eredmény `kincstarto-main.zip`. A Base az aktuális munkaterület követett és nem ignorált új forrását, tesztjeit, dokumentumait és katalógusait tartalmazza. A stage-elt és tovább módosított állományok aktuális munkafa-bájtjai kerülnek a ZIP-be. A DEV-01 médiakizárásai megmaradtak: `public/audio`, `public/backgrounds`, `public/yogi`, a `public/content` alatti publikált bináris média, történeti `TICKETS`, valamint kijelölt design mesterek kimaradnak.

## Full és Custom

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\create-main-zip.ps1 -Mode Full
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\create-main-zip.ps1 -Mode Custom -Paths 'src/features/tamayura;docs/TAMAYURA_PLAYER_RUNTIME.md'
```

A Full a Base médiakorlátozásai nélkül készül. A Custom pontosvesszővel elválasztott útvonalakat és a közös működési dokumentumokat tartalmazza. Mindhárom profil kizárja a titkokat, személyes naplót, `.git` könyvtárat, függőségeket, build cache-t és ZIP-eket. Az egyetlen pontos útvonalú ZIP-kivétel a verziózott `scripts/dev/fixtures/DEV02_SAMPLE_PATCH.zip` mintacsomag. Az ignorált új fájlok kimaradnak; a Git-ignore nem szűri ki a már követett forrásokat. A `-Destination` opcionális `.zip` célútvonal. A régi `-AllowDirty` kapcsoló kompatibilitási no-op; a normál export eleve workspace snapshot.

## Exportmanifest v2

`KINCSTARTO_EXPORT_MANIFEST.json` tartalmazza az export ID-t, időpontot, repository-t, profilt, snapshot típust, branch-et és teljes HEAD-et. A `git.indexDirty`, `git.worktreeDirty`, `git.trackedDirty` és `git.nonignoredUntrackedCount` külön jelzik az állapotot. Minden `files[]` rekordban útvonal, méret, SHA-256, `tracked` és `git.index` / `git.worktree` kód van (`?/?` az új fájlnál). Az `omittedByProfile[]` profil miatti kihagyások útvonalát és okát, a `deletedOrRenamed[]` a követett törlést/átnevezést jelzi. Biztonsági okból kizárt fájlok neve nem kerül a manifestbe; `safetyOmittedCount` összesít. A hash a ZIP tényleges bájtjaira vonatkozik. A manifest nem másolandó a repóba, és a HEAD nem bizonyítja, hogy a workspace-bájtok azonosak vele.

## Regressziók

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-create-main-zip.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\dev\test-apply-kincstarto-patch.ps1
```

Mindkét teszt izolált ideiglenes Git-repóban dolgozik, a valós munkafájlokat nem módosítja.

## Egy ZIP, egy PowerShell blokk

A normál PATCH átadás a `docs/DEV02_PATCH_SCHEMA.md` szerinti ZIP és az alábbi, konkrét ZIP-névvel és SHA-256-tal kitöltött blokk. A blokk az egyetlen letöltött ZIP-et keresi a Letöltések mappában, majd a repository saját runnerét hívja. A runner automatikusan előellenőriz, alkalmaz, QA-t futtat és siker esetén lokálisan commitol. Push nem történik.

```powershell
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath 'C:\kincstarto'
$zip = Join-Path $env:USERPROFILE 'Downloads\PATCH-FILENAME.zip'
if (-not (Test-Path -LiteralPath $zip -PathType Leaf)) { throw "Hiányzó patch ZIP: $zip" }
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\dev\Apply-KincstartoPatch.ps1 -PatchZip $zip -ZipSha256 'EXACT-64-HEX-SHA256'
if ($LASTEXITCODE -ne 0) { throw 'A patch runner megállt; másold vissza az eredményjelentést.' }
```

Manuális QA-ra váró eredménynél a vizuális/emberi ellenőrzés után ugyanez a parancs `-AcceptManualQa` kapcsolóval folytatja. Megszakított alkalmazásnál `-Recover` csak a runner saját, hash-ellenőrzött változtatásait állítja vissza. `-ExportAfter` sikeres commit után új Base ZIP-et készít; exporthiba nem vonja vissza a commitot.
