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
    Assert-True ($m.schema -eq 'kincstarto.development-export.v1') 'Wrong manifest schema'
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
    Copy-Item -LiteralPath $exporter -Destination (Join-Path $fixture 'scripts/create-main-zip.ps1')
    Git-Checked add -A
    Git-Checked add -f -- .env.local data/body/activity-logs.json private/secret.json
    Git-Checked -c commit.gpgsign=false commit -qm 'fixture'
    $head = (& git rev-parse HEAD).Trim(); if ($LASTEXITCODE -ne 0) { throw 'fixture head failed' }
    Put 'src/untracked.ts' 'not tracked'
    Run-Export 'base' @() $true
    $base = Read-Export 'base'; $paths = @($base.files.path)
    Assert-True ($base.git.head -eq $head -and -not $base.git.trackedDirty -and $base.git.nonignoredUntrackedCount -eq 1) 'Wrong Git state'
    foreach ($f in @('src/app/page.tsx','data/content/yasuragi/poses.json','public/content/index.json','public/shiori/backgrounds/shiori-day-desktop.webp','src/features/shiori/covers/resources/approved-shelf.png','scripts/qa/fixture.png','public/icons/apple-icon.png','src/app/apple-icon.png')) { Assert-True ($paths -contains $f) "Base dropped $f" }
    foreach ($f in @('public/content/yasuragi/poses/a.png','public/content/shiori/covers/b.webp','public/shiori/backgrounds/shiori-day-desktop-master.webp','public/shiori/backgrounds/shiori-sumi-room-trial.webp','public/icons/kincstarto-logo-v2.ai','TICKETS/old.md','public/audio/old.mp3')) { Assert-True ($paths -notcontains $f -and @($base.omittedByProfile.path) -contains $f) "Missing omission: $f" }
    foreach ($f in @('.env.local','data/body/activity-logs.json','private/secret.json','src/untracked.ts')) { Assert-True ($paths -notcontains $f -and @($base.omittedByProfile.path) -notcontains $f) "Unsafe listing: $f" }
    Run-Export 'base' @() $true # replace an existing verified archive
    $replaced = Read-Export 'base'
    Assert-True ($replaced.git.nonignoredUntrackedCount -eq 2) 'Replacement did not publish the new manifest'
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
    Assert-True (@($full.files.path) -notcontains '.env.local' -and @($full.files.path) -notcontains 'data/body/activity-logs.json' -and @($full.files.path) -notcontains 'private/secret.json') 'Full unsafe'
    Run-Export 'custom' @('-Mode','Custom','-Paths','public/content/yasuragi/poses;src/untracked.ts') $true
    $custom = Read-Export 'custom'
    Assert-True (@($custom.files.path) -contains 'public/content/yasuragi/poses/a.png') 'Custom lost media'
    $untracked = @($custom.files | Where-Object path -eq 'src/untracked.ts')
    Assert-True ($untracked.Count -eq 1 -and -not $untracked[0].tracked) 'Custom untracked flag missing'
    Run-Export 'blocked' @('-Mode','Custom','-Paths','.env.local') $false
    Put 'src/app/page.tsx' 'changed'
    Run-Export 'dirty' @() $false
    Run-Export 'diagnostic' @('-AllowDirty') $true
    $diagnostic = Read-Export 'diagnostic'
    Assert-True $diagnostic.git.trackedDirty 'Dirty diagnostic not marked'
    Write-Host 'PASS: Base, Full, Custom, replacement, privacy, manifest hashes, dirty-state guard.' -ForegroundColor Green
  } finally { Pop-Location }
} finally { Remove-Item -LiteralPath $fixture -Recurse -Force }
