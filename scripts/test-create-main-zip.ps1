# Isolated exporter regression. No real repository or workspace writes.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$fixture = Join-Path ([System.IO.Path]::GetTempPath()) ('kincstarto-export-test-' + [Guid]::NewGuid().ToString('N'))
$exporter = Join-Path $PSScriptRoot 'create-main-zip.ps1'
$hostExe = (Get-Process -Id $PID).Path
function Git-Checked { & git @args; if ($LASTEXITCODE -ne 0) { throw 'Fixture git command failed' } }
function Put([string]$relative,[string]$body) {
  $path = Join-Path $fixture $relative
  [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path))
  [IO.File]::WriteAllText($path,$body,[Text.UTF8Encoding]::new($false))
}
function Assert-True([bool]$ok,[string]$message) { if (-not $ok) { throw $message } }
function Run-Export([string]$name,[string[]]$options,[bool]$success) {
  $target = Join-Path $fixture ($name + '.zip')
  & $hostExe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $fixture 'scripts/create-main-zip.ps1') -Destination $target @options
  $code = $LASTEXITCODE
  Assert-True (($code -eq 0) -eq $success) "Unexpected exit: $name ($code)"
  if ($success) { Assert-True (Test-Path -LiteralPath $target -PathType Leaf) "Missing ZIP: $name" }
}
function Read-Export([string]$name) {
  $archive = [IO.Compression.ZipFile]::OpenRead((Join-Path $fixture ($name+'.zip')))
  try {
    $entry = $archive.GetEntry('KINCSTARTO_EXPORT_MANIFEST.json')
    Assert-True ($null -ne $entry) 'Missing manifest'
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $m = $reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
    Assert-True ($m.schema -eq 'kincstarto.development-export.v2' -and $m.snapshot -eq 'workspace' -and $m.exportId) 'Wrong manifest schema'
    Assert-True ($archive.Entries.Count -eq ($m.fileCount + 1)) 'Wrong count'
    foreach ($record in $m.files) {
      $e = $archive.GetEntry($record.path)
      Assert-True ($null -ne $e -and $e.Length -eq $record.bytes) "Wrong entry: $($record.path)"
      $stream = $e.Open(); $sha = [Security.Cryptography.SHA256]::Create()
      try { $hash = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','').ToLowerInvariant() }
      finally { $stream.Dispose(); $sha.Dispose() }
      Assert-True ($hash -ceq $record.sha256) "Wrong hash: $($record.path)"
    }
    return $m
  } finally { $archive.Dispose() }
}
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
[void][IO.Directory]::CreateDirectory($fixture)
try {
  Push-Location -LiteralPath $fixture
  try {
    Git-Checked init -q
    Git-Checked config user.name 'Exporter Test'
    Git-Checked config user.email 'exporter@example.invalid'
    Git-Checked config core.autocrlf false
    Git-Checked config core.hooksPath (Join-Path $fixture "disabled-hooks")
    foreach ($f in @('AGENTS.md','DECISIONS.md','docs/HANDOFF.md','docs/DEVELOPMENT_WORKFLOW.md','docs/command-to-zip.md','package.json','package-lock.json','src/app/page.tsx','data/content/yasuragi/poses.json','public/content/yasuragi/poses/a.png','public/content/shiori/covers/b.webp','public/content/index.json','public/shiori/backgrounds/shiori-day-desktop-master.webp','public/shiori/backgrounds/shiori-day-desktop.webp','public/shiori/backgrounds/shiori-sumi-room-trial.webp','public/icons/kincstarto-logo-v2.ai','public/icons/apple-icon.png','src/app/apple-icon.png','src/features/shiori/covers/resources/approved-shelf.png','scripts/qa/fixture.png','TICKETS/old.md','public/audio/old.mp3','.env.local','data/body/activity-logs.json','private/secret.json')) { Put $f 'fixture-only' }
    Put 'scripts/dev/fixtures/other.zip' 'other ZIP is excluded'
    Put 'other.zip' 'root ZIP is excluded'
    [void][IO.Directory]::CreateDirectory((Join-Path $fixture 'scripts/dev/fixtures'))
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'dev/fixtures/DEV02_SAMPLE_PATCH.zip') -Destination (Join-Path $fixture 'scripts/dev/fixtures/DEV02_SAMPLE_PATCH.zip')
    Copy-Item -LiteralPath $exporter -Destination (Join-Path $fixture 'scripts/create-main-zip.ps1')
    Git-Checked add -A
    Git-Checked add -f -- .env.local data/body/activity-logs.json private/secret.json
    Git-Checked -c commit.gpgsign=false commit -qm 'fixture'
    $head = (& git rev-parse HEAD).Trim(); if ($LASTEXITCODE -ne 0) { throw 'fixture head failed' }
    Put 'src/untracked.ts' 'not tracked'
    Put 'scripts/qa/new.test.mjs' 'test'
    $unicodeDoc = 'docs/new notes ' + [char]0x00e1 + ' ' + [char]0x0151 + ' ' + [char]0x0171 + ' ' + [char]0x6771 + [char]0x4eac + '.md'
    Put $unicodeDoc 'notes'
    Put '.gitignore' "ignored.txt`n"
    Put 'ignored.txt' 'ignored'
    Git-Checked add .gitignore
    Git-Checked -c commit.gpgsign=false commit -qm 'ignore rule'
    $head = (& git rev-parse HEAD).Trim()
    Run-Export 'base' @() $true
    $base = Read-Export 'base'; $paths = @($base.files.path)
    Assert-True ($base.git.head -eq $head -and -not $base.git.trackedDirty -and $base.git.nonignoredUntrackedCount -eq 3) 'Wrong Git state'
    foreach ($f in @('src/app/page.tsx','data/content/yasuragi/poses.json','public/content/index.json','public/shiori/backgrounds/shiori-day-desktop.webp','src/features/shiori/covers/resources/approved-shelf.png','scripts/qa/fixture.png','public/icons/apple-icon.png','src/app/apple-icon.png','scripts/dev/fixtures/DEV02_SAMPLE_PATCH.zip')) { Assert-True ($paths -contains $f) "Base dropped $f" }
    foreach ($f in @('scripts/dev/fixtures/other.zip','other.zip')) { Assert-True ($paths -notcontains $f) "Base included other ZIP: $f" }
    foreach ($f in @('public/content/yasuragi/poses/a.png','public/content/shiori/covers/b.webp','public/shiori/backgrounds/shiori-day-desktop-master.webp','public/shiori/backgrounds/shiori-sumi-room-trial.webp','public/icons/kincstarto-logo-v2.ai','TICKETS/old.md','public/audio/old.mp3')) { Assert-True ($paths -notcontains $f -and @($base.omittedByProfile.path) -contains $f) "Missing omission: $f" }
    foreach ($f in @('src/untracked.ts','scripts/qa/new.test.mjs',$unicodeDoc)) { Assert-True ($paths -ccontains $f) "Missing untracked development file: $f" }
    foreach ($code in @(0x00e1,0x0151,0x0171,0x6771,0x4eac)) { Assert-True ($unicodeDoc.Contains([string][char]$code)) "Fixture code point missing: $code" }
    $archive = [IO.Compression.ZipFile]::OpenRead((Join-Path $fixture 'base.zip'))
    try { Assert-True ($archive.GetEntry($unicodeDoc).FullName -ceq $unicodeDoc) 'Unicode ZIP entry name changed' }
    finally { $archive.Dispose() }
    Assert-True ((Get-Item -LiteralPath (Join-Path $fixture $unicodeDoc)).Name -ceq $unicodeDoc.Split('/')[-1]) 'Unicode filesystem name changed'
    foreach ($f in @('.env.local','data/body/activity-logs.json','private/secret.json','ignored.txt')) { Assert-True ($paths -notcontains $f -and @($base.omittedByProfile.path) -notcontains $f) "Unsafe listing: $f" }
    Run-Export 'base' @() $true # replace an existing verified archive
    $replaced = Read-Export 'base'
    Assert-True ($replaced.git.nonignoredUntrackedCount -eq 4) 'Replacement did not publish the new manifest'
    # Do not use the FileSystem provider's DOS-style wildcard filter here.
    # Windows may match base.zip itself against base.zip.*.
    $leftovers = @(Get-ChildItem -LiteralPath $fixture -Force | Where-Object {
      $_.Name.StartsWith('base.zip.', [StringComparison]::OrdinalIgnoreCase)
    })
    if ($leftovers.Count -gt 0) {
      throw ('Replacement left temporary or backup files: ' + (($leftovers | ForEach-Object Name) -join ', '))
    }
    Run-Export 'full' @('-Mode','Full') $true
    $full = Read-Export 'full'
    Assert-True (@($full.files.path) -contains 'public/content/yasuragi/poses/a.png') 'Full lost media'
    Assert-True (@($full.files.path) -contains 'scripts/dev/fixtures/DEV02_SAMPLE_PATCH.zip' -and @($full.files.path) -notcontains 'scripts/dev/fixtures/other.zip') 'Full ZIP exception too broad'
    Assert-True (@($full.files.path) -notcontains '.env.local' -and @($full.files.path) -notcontains 'data/body/activity-logs.json' -and @($full.files.path) -notcontains 'private/secret.json') 'Full unsafe'
    Run-Export 'custom' @('-Mode','Custom','-Paths','public/content/yasuragi/poses;src/untracked.ts') $true
    $custom = Read-Export 'custom'
    Assert-True (@($custom.files.path) -contains 'public/content/yasuragi/poses/a.png') 'Custom lost media'
    $untracked = @($custom.files | Where-Object path -eq 'src/untracked.ts')
    Assert-True ($untracked.Count -eq 1 -and -not $untracked[0].tracked) 'Custom untracked flag missing'
    Run-Export 'blocked' @('-Mode','Custom','-Paths','.env.local') $false
    Put 'src/app/page.tsx' 'changed'
    Put 'src/staged.ts' 'staged'; Git-Checked add src/staged.ts
    Put 'src/staged.ts' 'staged and changed'
    Remove-Item -LiteralPath (Join-Path $fixture 'public/icons/apple-icon.png')
    $indexHash = (Get-FileHash -LiteralPath (Join-Path $fixture '.git/index') -Algorithm SHA256).Hash
    $statusBefore = (& git status --porcelain=v1 -z --untracked-files=no) -join ''
    Run-Export 'dirty' @() $true
    Assert-True ((Get-FileHash -LiteralPath (Join-Path $fixture '.git/index') -Algorithm SHA256).Hash -eq $indexHash) 'Exporter changed Git index'
    Assert-True (((& git status --porcelain=v1 -z --untracked-files=no) -join '') -ceq $statusBefore) 'Exporter changed tracked status'
    $dirty = Read-Export 'dirty'
    Assert-True ($dirty.git.trackedDirty -and $dirty.git.indexDirty -and $dirty.git.worktreeDirty) 'Dirty state not marked'
    $modified = @($dirty.files | Where-Object path -eq 'src/app/page.tsx')[0]
    $staged = @($dirty.files | Where-Object path -eq 'src/staged.ts')[0]
    Assert-True ($modified.git.worktree -eq 'M' -and $staged.git.index -eq 'A' -and $staged.git.worktree -eq 'M') 'Per-file Git status wrong'
    Assert-True (@($dirty.deletedOrRenamed.path) -contains 'public/icons/apple-icon.png') 'Deletion not recorded'
    Assert-True (@($dirty.files.path) -notcontains 'public/icons/apple-icon.png') 'Deleted file exported'
    Write-Host 'PASS: workspace Base, Full, Custom, replacement, privacy, Git status, deletions, manifest hashes.' -ForegroundColor Green
  } finally { Pop-Location }
} finally { Remove-Item -LiteralPath $fixture -Recurse -Force }
