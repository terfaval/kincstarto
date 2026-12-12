param(
  [switch]$Check,
  [switch]$EnableRelease
)

$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$workspace = [IO.Path]::GetFullPath((Join-Path $env:USERPROFILE 'Kincstarto-muhely'))
if (-not (Test-Path -LiteralPath (Join-Path $repo 'package.json') -PathType Leaf)) { throw 'Kincstarto checkout not found.' }
if (-not (Test-Path -LiteralPath (Join-Path $workspace 'yasuragi\poses.json') -PathType Leaf) -or
    -not (Test-Path -LiteralPath (Join-Path $workspace 'shiori\library.json') -PathType Leaf)) {
  throw 'Persistent KCL workspace is incomplete. No import was started.'
}
if ($workspace.StartsWith($repo + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'KCL workspace must remain outside the Git checkout.'
}
if (-not (Test-Path -LiteralPath (Join-Path $repo 'node_modules\next\dist\bin\next') -PathType Leaf)) {
  throw 'Local dependencies are unavailable; install only by a separate operator decision.'
}
if ($EnableRelease -and (-not $env:KCL_RELEASE_APPROVED_REMOTE -or -not $env:KCL_RELEASE_APPROVED_BRANCH -or
    -not $env:KCL_OWNER_ADOPTION_PUBLIC_KEY -or -not $env:KCL_OWNER_ADOPTION_REPORT_SHA -or
    -not $env:KCL_OWNER_ADOPTION_BACKUP_SHA)) {
  throw 'Release mode requires separately approved remote, branch and signed adoption evidence settings.'
}
if ($Check) {
  Write-Host "KCL local launcher ready: $repo; workspace outside Git; fixed port 3000. Release mode requested: $EnableRelease"
  exit 0
}

$env:NODE_ENV = 'development'
$env:KCL_LOCAL_MODE = '1'
$env:KCL_WORKSPACE_DIR = $workspace
$env:KCL_SHIORI_REPO_READ = ''
$env:KCL_KAORI_REPO_READ = ''
$env:KCL_YASURAGI_REPO_READ = ''
$env:KCL_YASURAGI_GRADUAL_READ = ''
$env:KCL_RELEASE_GIT_ENABLED = if ($EnableRelease) { '1' } else { '0' }
foreach ($key in @('BLOB_READ_WRITE_TOKEN', 'VERCEL_BLOB_READ_WRITE_TOKEN', 'SHIORI_PRIVATE_BLOB_READ_WRITE_TOKEN',
  'SHIORI_PRIVATE_BLOB_TOKEN', 'KAORI_PRIVATE_BLOB_READ_WRITE_TOKEN', 'YASURAGI_PRIVATE_BLOB_READ_WRITE_TOKEN',
  'YASURAGI_PUBLICATION_BLOB_TOKEN')) {
  [Environment]::SetEnvironmentVariable($key, '', 'Process')
}
Push-Location $repo
try {
  Write-Host 'KCL local workshop: http://localhost:3000 (Ctrl+C to stop)'
  & (Join-Path $repo 'node_modules\.bin\next.cmd') dev -p 3000
  if ($LASTEXITCODE -ne 0) { throw "Next exited with code $LASTEXITCODE" }
} finally {
  Pop-Location
}
