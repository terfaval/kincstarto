<#
.SYNOPSIS
  Create a safe Kincstarto source snapshot for ZIP-based assistant development.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\create-main-zip.ps1
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\create-main-zip.ps1 -Mode Full
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\create-main-zip.ps1 -Mode Custom -Paths "src/features/meditations;src/app/meditations/page.tsx;public/audio/accent"
#>
[CmdletBinding()]
param(
  [ValidateSet("Base", "Full", "Custom")]
  [string]$Mode = "Base",
  [string]$Paths = "",
  [string]$Destination = "",
  [switch]$AllowDirty
)

$ErrorActionPreference = "Stop"
$repoRoot = [System.IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot)).TrimEnd([char[]]@('\', '/'))
$selected = @{}
$omitted = @{}
$metadataName = "KINCSTARTO_EXPORT_MANIFEST.json"
$tracked = @{}
$statuses = @{}
$deleted = [System.Collections.Generic.List[object]]::new()
$securityOmittedCount = 0

# Treat ZIP contents as source files, not a dump of the local machine.
$excludedDirectories = @(
  ".git", ".hg", ".svn", "node_modules", ".next", ".vercel", ".turbo", ".cache",
  "coverage", "out", "build", "dist", "tmp", "temp", "__pycache__", "private", "secrets"
)
$excludedFiles = @(
  ".DS_Store", "Thumbs.db", "next-env.d.ts", ".npmrc", ".netrc", ".pypirc",
  "id_rsa", "id_ed25519", "secrets.json", "credentials.json", "tokens.json",
  "service-account.json", "data/body/activity-logs.json"
)
$excludedExtensions = @(".zip", ".7z", ".tar", ".gz", ".pem", ".key", ".p12", ".pfx", ".sqlite", ".sqlite3", ".db", ".log", ".tsbuildinfo")
$baseExcludedFolders = @("public/audio", "public/backgrounds", "public/yogi")

function Test-Excluded([string]$relativePath) {
  $relative = $relativePath.Replace('\', '/').TrimStart('/')
  $parts = @($relative.Split('/'))
  foreach ($part in $parts) {
    if ($part -like ".next-backup-*" -or $excludedDirectories -contains $part) { return $true }
  }

  $filename = $parts[$parts.Count - 1]
  if ($filename -like ".env*" -or $filename -like "*.local" -or $filename -like "*.local.*") { return $true }
  if ($filename -like "*.bak" -or $filename -like "*.tmp" -or $filename -like "*~") { return $true }
  if ($filename -like "*.secret.*" -or $filename -like "*.credentials.*" -or $filename -like "*secret.json" -or $filename -like "*credentials.json") { return $true }
  if ($excludedExtensions -contains [System.IO.Path]::GetExtension($filename) -and
      $relative -cne 'scripts/dev/fixtures/DEV02_SAMPLE_PATCH.zip') { return $true }
  if ($excludedFiles -contains $relative -or $excludedFiles -contains $filename -or $relative -ieq $metadataName) { return $true }

  return $false
}

function Test-BaseOmission([string]$relativePath) {
  foreach ($folder in $baseExcludedFolders) {
    if ($relativePath.StartsWith("$folder/", [System.StringComparison]::OrdinalIgnoreCase)) { return "legacy-heavy-media" }
  }
  if ($relativePath.StartsWith("TICKETS/", [System.StringComparison]::OrdinalIgnoreCase)) { return "historical-tickets" }
  $ext = [System.IO.Path]::GetExtension($relativePath)
  if ($relativePath.StartsWith("public/content/", [System.StringComparison]::OrdinalIgnoreCase) -and
      $ext -in @(".png", ".jpg", ".jpeg", ".webp", ".avif", ".gif", ".ico", ".mp3", ".wav", ".ogg", ".m4a", ".mp4", ".webm", ".flac")) { return "published-media" }
  if ($relativePath -ieq "public/icons/kincstarto-logo-v2.ai") { return "design-source" }
  if ($relativePath -like "public/shiori/backgrounds/*-master.webp" -or
      $relativePath -ieq "public/shiori/backgrounds/shiori-sumi-room-trial.webp") { return "design-master" }
  return ""
}

# Read native Git output as UTF-8, including NUL-separated paths.
function Get-GitText([string]$arguments) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = "git"
  $psi.Arguments = $arguments
  $psi.WorkingDirectory = $repoRoot
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.StandardOutputEncoding = [System.Text.UTF8Encoding]::new($false, $true)
  $p = [System.Diagnostics.Process]::Start($psi)
  try {
    $stderr = $p.StandardError.ReadToEndAsync()
    $stdout = $p.StandardOutput.ReadToEnd()
    $p.WaitForExit()
    if ($p.ExitCode -ne 0) { throw "Git metadata command failed: $arguments" }
    return $stdout
  } finally { $p.Dispose() }
}

function Add-ItemRecursively([System.IO.FileSystemInfo]$item) {
  # Never follow junctions/symlinks out of the repository.
  if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { return }

  $relative = $item.FullName.Substring($repoRoot.Length).TrimStart([char[]]@('\', '/')).Replace('\', '/')
  if (Test-Excluded $relative) { $script:securityOmittedCount++; return }

  if ($item -is [System.IO.DirectoryInfo]) {
    foreach ($child in (Get-ChildItem -LiteralPath $item.FullName -Force -ErrorAction Stop)) {
      Add-ItemRecursively $child
    }
  } elseif ($item -is [System.IO.FileInfo]) {
    if ($script:tracked.ContainsKey($relative) -or $script:untracked.ContainsKey($relative)) {
      $selected[$relative] = $item.FullName
    }
  }
}

function Add-RelativePath([string]$path) {
  $path = $path.Trim().Replace('\', '/')
  if ([string]::IsNullOrWhiteSpace($path) -or $path -eq ".") {
    throw "Choose specific repository paths; the repository root is not a valid selection."
  }
  if ([System.IO.Path]::IsPathRooted($path) -or @($path.Split('/')) -contains "..") {
    throw "Only repository-relative paths without '..' are allowed: $path"
  }

  # Reject an explicit path reached through a symlink/junction ancestor.
  $walk = $repoRoot
  foreach ($segment in @($path.Split('/') | Where-Object { $_ -ne "" -and $_ -ne "." })) {
    $walk = Join-Path $walk $segment
    if (Test-Path -LiteralPath $walk) {
      $ancestor = Get-Item -LiteralPath $walk -Force
      if (($ancestor.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
        throw "Symlink/junction paths are not permitted: $path"
      }
    }
  }
  $fullPath = [System.IO.Path]::GetFullPath((Join-Path $repoRoot $path))
  $rootPrefix = $repoRoot + [System.IO.Path]::DirectorySeparatorChar
  if (-not $fullPath.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Path escapes repository: $path"
  }
  if (-not (Test-Path -LiteralPath $fullPath)) {
    throw "Selected path does not exist: $path"
  }
  $item = Get-Item -LiteralPath $fullPath -Force -ErrorAction Stop
  if (Test-Excluded $path) { throw "Selected path is excluded for safety or by the current mode: $path" }
  Add-ItemRecursively $item
  if ($item -is [System.IO.FileInfo] -and -not $selected.ContainsKey($path)) {
    throw "Selected file is ignored and untracked: $path"
  }
}

try {
  $gitRoot = [System.IO.Path]::GetFullPath((Get-GitText "rev-parse --show-toplevel").Trim()).TrimEnd([char[]]@('\', '/'))
  if ($gitRoot -ine $repoRoot) { throw "Script must belong to the Git checkout root." }
  $head = (Get-GitText "rev-parse HEAD").Trim()
  $branch = (Get-GitText "rev-parse --abbrev-ref HEAD").Trim()
  $initialStatus = Get-GitText "-c core.quotepath=false status --porcelain=v1 -z --untracked-files=no"
  $dirty = -not [string]::IsNullOrEmpty($initialStatus)
  $statusParts = $initialStatus.Split([char]0)
  for ($i = 0; $i -lt $statusParts.Length; $i++) {
    $part = $statusParts[$i]
    if (-not $part) { continue }
    $x = [string]$part[0]; $y = [string]$part[1]; $path = $part.Substring(3)
    $statuses[$path] = [ordered]@{ index = $x; worktree = $y }
    if ($x -in @('R','C') -or $y -in @('R','C')) { $i++; $old = $statusParts[$i] }
    else { $old = $null }
    if ($x -eq 'D' -or $y -eq 'D' -or $x -eq 'R' -or $y -eq 'R') {
      $deleted.Add([ordered]@{ path = $path; previousPath = $old; index = $x; worktree = $y })
    }
  }
  foreach ($path in (Get-GitText "ls-files --cached -z").Split([char]0)) {
    if ($path) {
      if ($path -match '[\x00-\x1f]' -or $path.Contains('\') -or $path.Contains(':')) { throw "Unsupported tracked path syntax." }
      if ($tracked.ContainsKey($path)) { throw "Duplicate or case-colliding tracked path: $path" }
      $tracked[$path] = $true
    }
  }
  $untrackedText = [string](Get-GitText "ls-files --others --exclude-standard -z")
  $untracked = @{}
  foreach ($path in $untrackedText.Split([char]0)) { if ($path) { $untracked[$path] = $true } }
  $untrackedCount = $untracked.Count
  $required = @(
    "src", "data", "public", "scripts", "docs", "AGENTS.md",
    "docs/HANDOFF.md", "docs/DEVELOPMENT_WORKFLOW.md",
    "package.json", "package-lock.json"
  )
  foreach ($requiredPath in $required) {
    if (-not (Test-Path -LiteralPath (Join-Path $repoRoot $requiredPath))) {
      throw "Missing required project path: $requiredPath. Apply the full workflow patch first."
    }
  }

  if ([string]::IsNullOrWhiteSpace($Destination)) {
    switch ($Mode) {
      "Base"   { $Destination = "kincstarto-main.zip" }
      "Full"   { $Destination = "kincstarto-full.zip" }
      "Custom" { $Destination = "kincstarto-custom.zip" }
    }
  }
  if ([System.IO.Path]::GetExtension($Destination) -ine ".zip") {
    throw "Destination must end in .zip"
  }
  if ([System.IO.Path]::IsPathRooted($Destination)) {
    $destinationPath = [System.IO.Path]::GetFullPath($Destination)
  } else {
    $destinationPath = [System.IO.Path]::GetFullPath((Join-Path $repoRoot $Destination))
  }
  $parent = [System.IO.Path]::GetDirectoryName($destinationPath)
  if (-not (Test-Path -LiteralPath $parent -PathType Container)) {
    throw "Destination directory does not exist: $parent"
  }

  if ($Mode -eq "Custom") {
    if ([string]::IsNullOrWhiteSpace($Paths)) {
      throw "Custom mode requires -Paths with semicolon-separated repository-relative paths."
    }
    # Keep the assistant operating contract available even for small focused bundles.
    foreach ($path in @("AGENTS.md", "docs/HANDOFF.md", "docs/DEVELOPMENT_WORKFLOW.md", "docs/command-to-zip.md", "DECISIONS.md")) {
      Add-RelativePath $path
    }
    foreach ($path in @($Paths.Split(';') | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne "" })) {
      Add-RelativePath $path
    }
  } else {
    if (-not [string]::IsNullOrWhiteSpace($Paths)) {
      throw "-Paths may only be specified together with -Mode Custom."
    }
    # Export current working bytes of tracked and nonignored untracked files.
    foreach ($path in (@($tracked.Keys) + @($untracked.Keys) | Sort-Object -Unique)) {
      if (Test-Excluded $path) { $securityOmittedCount++; continue }
      $reason = if ($Mode -eq "Base") { Test-BaseOmission $path } else { "" }
      if ($reason) {
        $itemPath = Join-Path $repoRoot $path
        if (Test-Path -LiteralPath $itemPath -PathType Leaf) {
          $omitted[$path] = [ordered]@{ path = $path; reason = $reason; bytes = (Get-Item -LiteralPath $itemPath).Length }
        } else {
          $omitted[$path] = [ordered]@{ path = $path; reason = $reason; bytes = $null }
        }
        continue
      }
      if (-not (Test-Path -LiteralPath (Join-Path $repoRoot $path) -PathType Leaf)) {
        if ($tracked.ContainsKey($path)) { continue } # recorded deletion
        throw "File missing during export: $path"
      }
      Add-RelativePath $path
      if (-not $selected.ContainsKey($path)) { throw "Path was not included: $path" }
    }
  }

  if ($Mode -ne "Custom") {
    foreach ($must in @("AGENTS.md", "docs/HANDOFF.md", "docs/DEVELOPMENT_WORKFLOW.md", "package.json", "package-lock.json")) {
      if (-not $selected.ContainsKey($must)) { throw "Required source file is not tracked/included: $must" }
    }
  }
  $files = @($selected.Keys | Sort-Object)
  if ($files.Count -eq 0) { throw "No files selected for ZIP." }
  $temporaryPath = "$destinationPath.$([Guid]::NewGuid().ToString('N')).tmp"
  $entries = [System.Collections.Generic.List[object]]::new()

  Add-Type -AssemblyName System.IO.Compression
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  if (Test-Path -LiteralPath $temporaryPath) { Remove-Item -LiteralPath $temporaryPath -Force }

  try {
    $archive = [System.IO.Compression.ZipFile]::Open($temporaryPath, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
      foreach ($relative in $files) {
        $sourceStream = [System.IO.File]::Open($selected[$relative], [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::Read)
        $sha = [System.Security.Cryptography.SHA256]::Create()
        try {
          $length = $sourceStream.Length
          $hash = [BitConverter]::ToString($sha.ComputeHash($sourceStream)).Replace("-", "").ToLowerInvariant()
          $sourceStream.Position = 0
          $entry = $archive.CreateEntry($relative, [System.IO.Compression.CompressionLevel]::Optimal)
          $stream = $entry.Open()
          try { $sourceStream.CopyTo($stream) } finally { $stream.Dispose() }
          $state = if ($statuses.ContainsKey($relative)) { $statuses[$relative] } elseif ($tracked.ContainsKey($relative)) { [ordered]@{ index = ' '; worktree = ' ' } } else { [ordered]@{ index = '?'; worktree = '?' } }
          $entries.Add([ordered]@{ path = $relative; bytes = $length; sha256 = $hash; tracked = $tracked.ContainsKey($relative); git = $state })
        } finally { $sha.Dispose(); $sourceStream.Dispose() }
      }
      $currentUntracked = @((Get-GitText "ls-files --others --exclude-standard -z").Split([char]0) | Where-Object { $_ -and (Join-Path $repoRoot $_) -ine $temporaryPath })
      $initialUntracked = @($untrackedText.Split([char]0) | Where-Object { $_ })
      if ((Get-GitText "rev-parse HEAD").Trim() -ne $head -or
          (Get-GitText "rev-parse --abbrev-ref HEAD").Trim() -ne $branch -or
          (Get-GitText "-c core.quotepath=false status --porcelain=v1 -z --untracked-files=no") -cne $initialStatus -or
          (@($currentUntracked | Sort-Object) -join [char]0) -cne (@($initialUntracked | Sort-Object) -join [char]0)) {
        throw "Git state changed during export. Retry from a stable checkout."
      }
      foreach ($record in $entries) {
        $actual = (Get-FileHash -LiteralPath $selected[$record.path] -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actual -cne $record.sha256) { throw "Source changed during export: $($record.path)" }
      }
      $manifest = [ordered]@{
        schema = "kincstarto.development-export.v2"
        exportId = [Guid]::NewGuid().ToString('N')
        repository = "kincstarto"
        mode = $Mode
        createdUtc = [DateTime]::UtcNow.ToString("o")
        snapshot = 'workspace'
        git = [ordered]@{ head = $head; branch = $branch; trackedDirty = $dirty; indexDirty = @($statuses.Values | Where-Object { $_.index -ne ' ' }).Count -gt 0; worktreeDirty = @($statuses.Values | Where-Object { $_.worktree -ne ' ' }).Count -gt 0; nonignoredUntrackedCount = $untrackedCount; workingTreeBytes = $true }
        fileCount = $entries.Count
        files = @($entries.ToArray())
        omittedByProfile = @($omitted.Keys | Sort-Object | ForEach-Object { $omitted[$_] })
        deletedOrRenamed = @($deleted.ToArray())
        safetyOmittedCount = $securityOmittedCount
        note = "Workspace snapshot, not a deployment bundle. Sensitive excluded paths are withheld from the manifest; ignored files are excluded unless tracked."
      }
      $entry = $archive.CreateEntry($metadataName, [System.IO.Compression.CompressionLevel]::Optimal)
      $stream = $entry.Open()
      $writer = [System.IO.StreamWriter]::new($stream, [System.Text.UTF8Encoding]::new($false))
      try { $writer.Write(($manifest | ConvertTo-Json -Depth 8)) } finally { $writer.Dispose() }
    } finally {
      $archive.Dispose()
    }

    # Reopen the archive and verify exact entry count, length and SHA-256.
    $check = [System.IO.Compression.ZipFile]::OpenRead($temporaryPath)
    try {
      if ($check.Entries.Count -ne ($entries.Count + 1) -or $null -eq $check.GetEntry($metadataName)) { throw "ZIP entry count or manifest mismatch." }
      foreach ($record in $entries) {
        $entry = $check.GetEntry($record.path)
        if ($null -eq $entry -or $entry.Length -ne $record.bytes) { throw "ZIP size/path mismatch: $($record.path)" }
        $stream = $entry.Open()
        $sha = [System.Security.Cryptography.SHA256]::Create()
        try { $actual = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace("-", "").ToLowerInvariant() }
        finally { $sha.Dispose(); $stream.Dispose() }
        if ($actual -cne $record.sha256) { throw "ZIP hash mismatch: $($record.path)" }
      }
    } finally { $check.Dispose() }
    if (Test-Path -LiteralPath $destinationPath) {
      # Windows PowerShell 5.1 can marshal $null to an empty string for
      # File.Replace's backup argument. Use a real same-directory backup path.
      # Keep the backup if Replace throws; delete it only after successful replacement.
      $backupPath = "$temporaryPath.bak"
      [System.IO.File]::Replace($temporaryPath, $destinationPath, $backupPath)
      Remove-Item -LiteralPath $backupPath -Force
    } else {
      [System.IO.File]::Move($temporaryPath, $destinationPath)
    }
  } finally {
    if (Test-Path -LiteralPath $temporaryPath) { Remove-Item -LiteralPath $temporaryPath -Force }
  }

  $sizeMb = [math]::Round((Get-Item -LiteralPath $destinationPath).Length / 1MB, 2)
  Write-Host "`nOK: Kincstarto assistant ZIP created ($Mode)." -ForegroundColor Green
  Write-Host "Path: $destinationPath"
  Write-Host "Files: $($files.Count) + manifest | Size: $sizeMb MiB"
  Write-Host "HEAD: $head | Branch: $branch | Tracked dirty: $dirty | Profile omissions: $($omitted.Count)"
  Write-Host "Review the ZIP before sharing; automatic exclusions do not replace a privacy check."
} catch {
  Write-Host "`nSTOP: Could not create Kincstarto assistant ZIP." -ForegroundColor Red
  Write-Host $_.Exception.Message -ForegroundColor Red
  exit 1
}
