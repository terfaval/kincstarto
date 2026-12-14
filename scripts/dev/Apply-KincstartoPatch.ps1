<# Local patch runner. Windows PowerShell 5.1 compatible. #>
[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$PatchZip,
  [Parameter(Mandatory=$true)][ValidatePattern('^[a-fA-F0-9]{64}$')][string]$ZipSha256,
  [switch]$AcceptManualQa,
  [switch]$Recover,
  [switch]$ExportAfter
)
$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..')).TrimEnd([char[]]@('\','/'))
$manifestName = 'KINCSTARTO_PATCH_MANIFEST.json'
$journalPath = Join-Path $repo '.git/kincstarto-patch-state.json'
$tempRoot = $null
$state = 'PREFLIGHT_REJECTED'; $qaResult = 'not-run'; $commitResult = 'none'; $manualResult = 'not-required'; $recoveryResult = 'not-needed'; $exportPath = ''
$patchId = ''; $ticketId = ''; $base = ''; $final = ''; $profile = ''; $changed = @()
$applyStarted = $false
$commitCompleted = $false
$postCommitError = $false

function Sha([string]$path) { (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant() }
function Quote-Native([string]$value) {
  $builder = [Text.StringBuilder]::new()
  [void]$builder.Append('"')
  $slashes = 0
  foreach ($character in $value.ToCharArray()) {
    if ($character -eq [char]92) { $slashes++; continue }
    if ($character -eq [char]34) {
      [void]$builder.Append(('\' * (2 * $slashes + 1)))
      [void]$builder.Append('"')
      $slashes = 0
      continue
    }
    if ($slashes -gt 0) { [void]$builder.Append(('\' * $slashes)); $slashes = 0 }
    [void]$builder.Append($character)
  }
  if ($slashes -gt 0) { [void]$builder.Append(('\' * (2 * $slashes))) }
  [void]$builder.Append('"')
  $builder.ToString()
}
function Git-Text([string[]]$a) {
  $psi = [Diagnostics.ProcessStartInfo]::new()
  $psi.FileName = 'git.exe'
  $psi.Arguments = ((@('-C',$repo,'-c','core.quotepath=false') + $a) | ForEach-Object { Quote-Native $_ }) -join ' '
  $psi.WorkingDirectory = $repo
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.StandardOutputEncoding = [Text.UTF8Encoding]::new($false,$true)
  $psi.StandardErrorEncoding = [Text.UTF8Encoding]::new($false,$true)
  $process = [Diagnostics.Process]::Start($psi)
  try {
    $stderr = $process.StandardError.ReadToEndAsync()
    $stdout = $process.StandardOutput.ReadToEnd()
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) { throw "Git failed: $($a -join ' ') $($stderr.Result.Trim())" }
    return $stdout
  } finally { $process.Dispose() }
}
function Git([string[]]$a) {
  $raw = [string](Git-Text $a)
  @($raw.Split([char]10) | ForEach-Object { $_.TrimEnd([char]13) } | Where-Object { $_ -ne '' })
}
function Git-Paths([string[]]$a) {
  $raw = [string](Git-Text $a)
  @($raw.Split([char]0) | Where-Object { $_ -ne '' })
}
function Check([bool]$ok,[string]$why) { if (-not $ok) { throw $why } }
function Safe-Path([string]$path) {
  Check ($path -cmatch '^[^\\/]+(?:/[^\\/]+)*$') "Invalid relative path: $path"
  $walk = $repo
  foreach ($part in $path.Split('/')) {
    Check ($part -ne '.' -and $part -ne '..' -and $part -notmatch '[\x00-\x1f<>:"|?*]' -and $part -notmatch '[. ]$') "Unsafe Windows path: $path"
    Check ($part -notmatch '^(?i:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)') "Reserved Windows name: $path"
    Check ($part -notin @('.git','.hg','.svn','node_modules','.next','.vercel','.turbo','.cache','coverage','out','build','dist','tmp','temp','private','secrets')) "Forbidden directory: $path"
    $walk = Join-Path $walk $part
    if (Test-Path -LiteralPath $walk) { Check (((Get-Item -LiteralPath $walk -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0) "Reparse point: $path" }
  }
  $leaf = $path.Split('/')[-1]
  Check ($leaf -notmatch '^(?i:\.env|\.npmrc$|\.netrc$|\.pypirc$|id_rsa$|id_ed25519$|secrets\.json$|credentials\.json$|tokens\.json$|service-account\.json$)' -and $leaf -notmatch '(?i:\.local(?:\.|$)|\.secret\.|\.credentials\.|\.bak$|\.tmp$|~$)' -and $leaf -notmatch '(?i:\.(?:zip|7z|tar|gz|pem|key|p12|pfx|sqlite|sqlite3|db|log|tsbuildinfo)$)') "Sensitive or generated path: $path"
  Check ($path -ine 'data/body/activity-logs.json' -and $path -ine $manifestName) "Forbidden path: $path"
  [IO.Path]::GetFullPath((Join-Path $repo $path))
}
function Untracked {
  $map = @{}
  foreach ($p in @(Git-Paths @('ls-files','--others','--exclude-standard','-z'))) {
    if ($p -and -not (@($changed | Where-Object { $_.operation -eq 'add' -and $_.path -ceq $p }).Count -gt 0)) { $map[$p] = Sha (Join-Path $repo $p) }
  }
  $map
}
function Same-Map($a,$b) {
  if ($a.Count -ne $b.Count) { return $false }
  foreach ($key in $a.Keys) { if (-not $b.ContainsKey($key) -or $a[$key] -cne $b[$key]) { return $false } }
  $true
}
function Map-FromJson($obj) {
  $map = @{}; foreach ($p in $obj.PSObject.Properties) { $map[$p.Name] = $p.Value }; $map
}
function Save-Journal($j) {
  $temporary = $journalPath + '.' + [Guid]::NewGuid().ToString('N') + '.tmp'
  $backup = $journalPath + '.' + [Guid]::NewGuid().ToString('N') + '.bak'
  $bytes = [Text.UTF8Encoding]::new($false).GetBytes(($j | ConvertTo-Json -Depth 12))
  $stream = [IO.File]::Open($temporary,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
  try { $stream.Write($bytes,0,$bytes.Length); $stream.Flush($true) } finally { $stream.Dispose() }
  try {
    if (Test-Path -LiteralPath $journalPath) {
      [IO.File]::Replace($temporary,$journalPath,$backup)
      Remove-Item -LiteralPath $backup -Force
    } else { [IO.File]::Move($temporary,$journalPath) }
  } finally { if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Force } }
}
function Read-Journal {
  Check (Test-Path -LiteralPath $journalPath -PathType Leaf) 'Recovery journal missing'
  Check (((Get-Item -LiteralPath $journalPath -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0) 'Recovery journal reparse point'
  $raw = Get-Content -LiteralPath $journalPath -Raw -Encoding UTF8
  Check (-not [string]::IsNullOrWhiteSpace($raw)) 'Recovery journal empty'
  return ($raw | ConvertFrom-Json)
}
function Cleanup-AfterCommit($j) {
  if ($null -ne $j) {
    Validate-Journal $j
    Remove-Item -LiteralPath $journalPath -Force
    Remove-Item -LiteralPath $j.backup -Recurse -Force
  }
}
function Validate-Journal($j) {
  Check ($null -ne $j -and $j.schema -ceq 'kincstarto.patch-journal.v1') 'Invalid recovery journal schema'
  Check ($j.patchId -ceq $patchId -and $j.base -ceq $base -and $j.expectedBranch -ceq $manifest.expectedBranch -and
         $j.zipSha256 -ceq $ZipSha256.ToLowerInvariant()) 'Recovery journal does not match this patch ZIP'
  Check ($j.phase -in @('applying','staged','manual-pending')) 'Invalid recovery journal phase'
  $expectedBackup = [IO.Path]::GetFullPath((Join-Path $repo ('.git/kincstarto-patch-backups/' + $patchId)))
  Check (-not [string]::IsNullOrWhiteSpace([string]$j.backup)) 'Missing recovery backup path'
  Check ([IO.Path]::GetFullPath([string]$j.backup) -ieq $expectedBackup) 'Recovery backup path mismatch'
  Check (Test-Path -LiteralPath $expectedBackup -PathType Container) 'Recovery backup directory missing'
  $walk = $repo
  foreach ($part in @('.git','kincstarto-patch-backups',$patchId)) {
    $walk = Join-Path $walk $part
    Check (((Get-Item -LiteralPath $walk -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0) 'Recovery backup has reparse point'
  }
  Check (@($j.changes).Count -eq $changed.Count) 'Recovery change count mismatch'
  for ($i=0; $i -lt $changed.Count; $i++) {
    $actual = $j.changes[$i]; $expected = $changed[$i]
    Check ($actual.path -ceq $expected.path -and $actual.operation -ceq $expected.operation -and
           $actual.oldSha256 -ceq $expected.oldSha256 -and $actual.newSha256 -ceq $expected.newSha256) 'Recovery change identity mismatch'
    if ($actual.operation -eq 'modify') {
      $copy = Join-Path $expectedBackup $actual.path
      Check (Test-Path -LiteralPath $copy -PathType Leaf) "Missing recovery backup: $($actual.path)"
      $backupWalk = $expectedBackup
      foreach ($part in $actual.path.Split('/')) {
        $backupWalk = Join-Path $backupWalk $part
        Check (((Get-Item -LiteralPath $backupWalk -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0) "Recovery backup reparse point: $($actual.path)"
      }
      Check ((Sha $copy) -ceq $actual.oldSha256) "Corrupt recovery backup: $($actual.path)"
    }
  }
  Check ($null -ne $j.untracked) 'Recovery journal untracked snapshot missing'
}
function Check-CommitRecord {
  Check ((@(Git @('branch','--show-current'))[0]) -ceq $manifest.expectedBranch) 'Committed branch mismatch'
  Check ((@(Git @('rev-parse','HEAD^'))[0]) -ceq $base) 'Committed parent mismatch'
  Check (((Git @('log','-1','--format=%B')) -join "`n") -match ('(?m)^Patch-ID: ' + [regex]::Escape($patchId) + '$')) 'Committed patch ID mismatch'
  Check (@(Git-Paths @('diff','--cached','--name-only','-z')).Count -eq 0) 'Index occupied after commit'
  $committedPaths = @(Git-Paths @('diff-tree','--no-commit-id','--name-only','-r','-z','HEAD'))
  Check ($committedPaths.Count -eq $changed.Count) 'Committed path count mismatch'
  foreach ($c in $changed) {
    Check ($committedPaths -ccontains $c.path) "Committed path mismatch: $($c.path)"
    Check (Test-Path -LiteralPath (Safe-Path $c.path) -PathType Leaf) "Committed file missing: $($c.path)"
    Check ((Sha (Safe-Path $c.path)) -ceq $c.newSha256) "Committed file changed: $($c.path)"
  }
}
function Restore-Own($j) {
  Validate-Journal $j
  Check ((@(Git @('rev-parse','HEAD'))[0]) -ceq $base) 'Recovery HEAD changed'
  Check ((@(Git @('branch','--show-current'))[0]) -ceq $manifest.expectedBranch) 'Recovery branch changed'
  $staged = @(Git-Paths @('diff','--cached','--name-only','-z'))
  $allowed = @($j.changes | ForEach-Object { $_.path })
  foreach ($p in $staged) { Check ($allowed -ccontains $p) "Recovery needs review: unrelated staged path $p" }
  if ($staged.Count -gt 0) {
    Check ($j.phase -eq 'staged') 'Staged content has no journal proof'
    $blobs = Map-FromJson $j.stagedBlobs
    Check ($blobs.Count -eq $staged.Count) 'Staged blob count mismatch'
    foreach ($p in $staged) {
      Check ($blobs.ContainsKey($p)) "Staged blob not journaled: $p"
      Check ((@(Git @('rev-parse',(':' + $p)))[0]) -ceq $blobs[$p]) "Staged content changed: $p"
    }
  }
  $beforeUntracked = Map-FromJson $j.untracked
  Check (Same-Map $beforeUntracked (Untracked)) 'Parallel untracked work changed during recovery'
  foreach ($c in $j.changes) {
    $target = Safe-Path $c.path
    if ($c.operation -eq 'modify') {
      Check (Test-Path -LiteralPath $target -PathType Leaf) "Recovery modify file missing: $($c.path)"
      $hash = Sha $target
      Check ($hash -ceq $c.newSha256 -or $hash -ceq $c.oldSha256) "Recovery modify file changed: $($c.path)"
    } elseif (Test-Path -LiteralPath $target) {
      Check (Test-Path -LiteralPath $target -PathType Leaf) "Recovery add path changed type: $($c.path)"
      Check ((Sha $target) -ceq $c.newSha256) "Recovery add file changed: $($c.path)"
    }
  }
  # Every precondition above must pass before touching the index or any file.
  if ($staged.Count -gt 0) {
    Git (@('--literal-pathspecs','restore','--staged','--') + $staged) | Out-Null
  }
  foreach ($c in $j.changes) {
    $target = Safe-Path $c.path
    if ($c.operation -eq 'add') { if (Test-Path -LiteralPath $target -PathType Leaf) { Remove-Item -LiteralPath $target -Force } }
    else {
      $copy = Join-Path $j.backup $c.path
      Copy-Item -LiteralPath $copy -Destination $target -Force
    }
  }
  Check (@(Git-Paths @('diff','--cached','--name-only','-z')).Count -eq 0) 'Index changed during recovery'
  Remove-Item -LiteralPath $journalPath -Force
  Remove-Item -LiteralPath $j.backup -Recurse -Force
  $script:recoveryResult = 'restored'
}
function Check-Scope {
  $actual = @(Git-Paths @('diff','--name-only','-z'))
  $expected = @($changed | Where-Object { $_.operation -eq 'modify' } | ForEach-Object { $_.path })
  Check ($actual.Count -eq $expected.Count) 'Tracked diff scope mismatch'
  foreach ($p in $actual) { Check ($expected -ccontains $p) "Out-of-scope tracked diff: $p" }
  foreach ($c in $changed) { Check ((Sha (Safe-Path $c.path)) -ceq $c.newSha256) "Postimage changed: $($c.path)" }
}
function Run-QA {
  Git @('-c','core.whitespace=cr-at-eol','diff','--check') | Out-Null
  $checks = @('git diff --check')
  if ($profile -eq 'Tooling') {
    $hostExe = (Get-Process -Id $PID).Path
    foreach ($test in @('scripts/test-create-main-zip.ps1','scripts/dev/test-apply-kincstarto-patch.ps1')) {
      & $hostExe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $repo $test)
      if ($LASTEXITCODE -ne 0) { throw "QA failed: $test" }; $checks += $test
    }
  } elseif ($profile -eq 'Targeted') {
    Check (@($manifest.qaTargets).Count -gt 0) 'Targeted profile requires qaTargets'
    foreach ($test in $manifest.qaTargets) {
      Check ($test -cmatch '^scripts/qa/[A-Za-z0-9_./-]+\.test\.mjs$') "Invalid QA target: $test"
      [void](Safe-Path $test)
      Check (Test-Path -LiteralPath (Join-Path $repo $test) -PathType Leaf) "Missing QA target: $test"
      & node --test (Join-Path $repo $test)
      if ($LASTEXITCODE -ne 0) { throw "QA failed: $test" }; $checks += $test
    }
  } elseif ($profile -eq 'Application') {
    & npx.cmd tsc --noEmit; if ($LASTEXITCODE -ne 0) { throw 'TypeScript QA failed' }; $checks += 'npx.cmd tsc --noEmit'
  } elseif ($profile -eq 'Integration') {
    & npm.cmd run build; if ($LASTEXITCODE -ne 0) { throw 'Build QA failed' }; $checks += 'npm.cmd run build'
  }
  $script:qaResult = $checks -join ', '
}
function Report {
  Write-Host 'KINCSTARTO_PATCH_RESULT v1'
  Write-Host "status=$state patch=$patchId ticket=$ticketId"
  Write-Host "base=$base final=$final"
  Write-Host "changes=$(@($changed | ForEach-Object { $_.operation + ':' + $_.path }) -join ',')"
  Write-Host "qaProfile=$profile qa=$qaResult commit=$commitResult manualQa=$manualResult recovery=$recoveryResult"
  Write-Host "export=$exportPath push=not-done"
}

try {
  $PatchZip = [IO.Path]::GetFullPath($PatchZip)
  Check (Test-Path -LiteralPath $PatchZip -PathType Leaf) 'Patch ZIP missing'
  Check ((Sha $PatchZip) -ceq $ZipSha256.ToLowerInvariant()) 'Outer ZIP SHA-256 mismatch'
  Add-Type -AssemblyName System.IO.Compression
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [IO.Compression.ZipFile]::OpenRead($PatchZip)
  try {
    $seen = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    foreach ($e in $zip.Entries) {
      $name = $e.FullName
      Check ($seen.Add($name)) "Duplicate or Windows-colliding ZIP entry: $name"
      Check ($name -eq $manifestName -or $name.StartsWith('payload/',[StringComparison]::Ordinal)) "Unexpected ZIP entry: $name"
      if ($name -ne $manifestName) { [void](Safe-Path $name.Substring(8)) }
      Check (-not $name.EndsWith('/')) "Directory ZIP entry forbidden: $name"
      Check ((($e.ExternalAttributes -shr 16) -band 61440) -ne 40960) "ZIP symlink forbidden: $name"
    }
    $me = $zip.GetEntry($manifestName); Check ($null -ne $me) 'Missing patch manifest'
    $reader = [IO.StreamReader]::new($me.Open(),[Text.UTF8Encoding]::new($false,$true))
    try { $manifest = $reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
    Check ($manifest.schema -ceq 'kincstarto.patch.v1') 'Unsupported patch schema'
    foreach ($field in @('patchId','segmentId','ticketId','repository','baseCommit','expectedBranch','sourceExportId','commitMessage','qaProfile')) {
      Check (-not [string]::IsNullOrWhiteSpace([string]$manifest.$field)) "Missing manifest field: $field"
    }
    Check ($manifest.repository -ceq 'kincstarto') 'Repository mismatch'
    Check ($manifest.baseCommit -cmatch '^[a-f0-9]{40}$') 'Invalid base commit'
    Check ($manifest.qaProfile -in @('Documentation','Tooling','Targeted','Application','Integration')) 'Unknown QA profile'
    Check ($manifest.commitMessage -notmatch '[\r\n]' -and $manifest.commitMessage.Length -le 120) 'Invalid commit message'
    Check ($manifest.patchId -cmatch '^[A-Za-z0-9._-]{1,80}$' -and $manifest.patchId -notin @('.','..')) 'Invalid patch ID'
    Check ($manifest.manualQaRequired -is [bool]) 'manualQaRequired must be boolean'
    $patchId = $manifest.patchId; $ticketId = $manifest.ticketId; $base = $manifest.baseCommit; $profile = $manifest.qaProfile; $changed = @($manifest.changes)
    Check ($changed.Count -gt 0) 'Empty patch'
    $paths = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    foreach ($c in $changed) {
      Check ($c.operation -in @('add','modify')) "Unsupported operation: $($c.operation)"
      [void](Safe-Path $c.path); Check ($paths.Add($c.path)) "Duplicate or colliding path: $($c.path)"
      Check ($c.newSha256 -cmatch '^[a-f0-9]{64}$') "Invalid postimage hash: $($c.path)"
      if ($c.operation -eq 'modify') { Check ($c.oldSha256 -cmatch '^[a-f0-9]{64}$') "Invalid preimage hash: $($c.path)" }
      else { Check ($null -eq $c.oldSha256) "Add must have null preimage: $($c.path)" }
      Check ($null -ne $zip.GetEntry('payload/' + $c.path)) "Missing payload: $($c.path)"
    }
    foreach ($c in $changed) {
      foreach ($other in $changed) {
        if ($c.path -ine $other.path) { Check (-not $c.path.StartsWith(($other.path + '/'),[StringComparison]::OrdinalIgnoreCase)) "File/directory path collision: $($c.path)" }
      }
    }
    Check ($zip.Entries.Count -eq ($changed.Count + 1)) 'Extra ZIP entries'
    $tempRoot = Join-Path ([IO.Path]::GetTempPath()) ('kincstarto-patch-' + [Guid]::NewGuid().ToString('N'))
    [void][IO.Directory]::CreateDirectory($tempRoot)
    foreach ($c in $changed) {
      $dest = Join-Path $tempRoot $c.path
      [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest))
      $inputStream = $zip.GetEntry('payload/' + $c.path).Open(); $outputStream = [IO.File]::Create($dest)
      try { $inputStream.CopyTo($outputStream) } finally { $outputStream.Dispose(); $inputStream.Dispose() }
      Check ((Sha $dest) -ceq $c.newSha256) "Payload SHA-256 mismatch: $($c.path)"
    }
  } finally { $zip.Dispose() }

  $final = @(Git @('rev-parse','HEAD'))[0]
  $j = $null
  if (Test-Path -LiteralPath $journalPath) {
    $j = Read-Journal
    Validate-Journal $j
  }
  if ($final -cne $base) {
    Check (((Git @('log','-1','--format=%B')) -join "`n") -match ('(?m)^Patch-ID: ' + [regex]::Escape($patchId) + '$')) 'HEAD mismatch'
    Check-CommitRecord
    $commitCompleted = $true; $state = 'ALREADY_APPLIED'; $commitResult = 'existing'
    Cleanup-AfterCommit $j
    return
  }
  if ($null -ne $j) {
    if ($Recover) { Restore-Own $j; $state = 'RESTORED'; return }
    Check ($AcceptManualQa -and $j.phase -eq 'manual-pending') 'Interrupted or pending patch: rerun with -Recover or accept manual QA'
    Check (@(Git @('rev-parse','HEAD'))[0] -ceq $base) 'HEAD changed during manual QA'
    Check (@(Git @('branch','--show-current'))[0] -ceq $manifest.expectedBranch) 'Branch changed during manual QA'
    Check (@(Git-Paths @('diff','--cached','--name-only','-z')).Count -eq 0) 'Index occupied during manual QA'
    Check-Scope; $manualResult = 'accepted'; $qaResult = 'passed-before-manual-qa'
  } else {
    Check (-not $Recover -and -not $AcceptManualQa) 'No pending patch to recover or accept'
    Check (@(Git @('rev-parse','HEAD'))[0] -ceq $base) 'HEAD mismatch'
    Check (@(Git @('branch','--show-current'))[0] -ceq $manifest.expectedBranch) 'Branch mismatch'
    Check (@(Git-Paths @('diff','--cached','--name-only','-z')).Count -eq 0) 'Git index occupied'
    Check (@(Git-Paths @('diff','--name-only','-z')).Count -eq 0) 'Tracked working tree dirty'
    $beforeUntracked = Untracked
    foreach ($c in $changed) {
      $target = Safe-Path $c.path
      if ($c.operation -eq 'add') {
        Check (-not (Test-Path -LiteralPath $target)) "New path already exists: $($c.path)"
        Check (@(Git-Paths (@('--literal-pathspecs','ls-files','-z','--') + $c.path)).Count -eq 0) "New path tracked: $($c.path)"
      } else {
        Check (Test-Path -LiteralPath $target -PathType Leaf) "Missing preimage: $($c.path)"
        Check (@(Git-Paths (@('--literal-pathspecs','ls-files','-z','--') + $c.path)).Count -eq 1) "Modify requires tracked file: $($c.path)"
        Check ((Sha $target) -ceq $c.oldSha256) "Preimage SHA-256 mismatch: $($c.path)"
      }
    }
    $backup = Join-Path $repo ('.git/kincstarto-patch-backups/' + $patchId)
    Check (-not (Test-Path -LiteralPath $backup)) 'Backup path already exists'
    [void][IO.Directory]::CreateDirectory($backup)
    foreach ($c in $changed) {
      if ($c.operation -eq 'modify') {
        $dest = Join-Path $backup $c.path
        [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest))
        Copy-Item -LiteralPath (Safe-Path $c.path) -Destination $dest
        Check ((Sha $dest) -ceq $c.oldSha256) 'Backup verification failed'
      }
    }
    $j = [ordered]@{ schema = 'kincstarto.patch-journal.v1'; patchId = $patchId; base = $base; expectedBranch = $manifest.expectedBranch; zipSha256 = $ZipSha256.ToLowerInvariant(); phase = 'applying'; backup = $backup; changes = $changed; stagedBlobs = @{}; untracked = $beforeUntracked }
    Save-Journal $j
    $applyStarted = $true
    foreach ($c in $changed) {
      $target = Safe-Path $c.path
      if ($c.operation -eq 'add') { Check (-not (Test-Path -LiteralPath $target)) "New path appeared during apply: $($c.path)" }
      else { Check ((Sha $target) -ceq $c.oldSha256) "Preimage changed during apply: $($c.path)" }
      [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
      Copy-Item -LiteralPath (Join-Path $tempRoot $c.path) -Destination $target -Force
    }
    Check-Scope; Run-QA
    Check (Same-Map $beforeUntracked (Untracked)) 'Parallel untracked work changed'
    if ($manifest.manualQaRequired) {
      $j.phase = 'manual-pending'; Save-Journal $j
      $manualResult = 'pending'; $state = 'MANUAL_QA_PENDING'; return
    }
  }
  Check (@(Git @('rev-parse','HEAD'))[0] -ceq $base) 'HEAD changed before commit'
  Check (@(Git @('branch','--show-current'))[0] -ceq $manifest.expectedBranch) 'Branch changed before commit'
  Check (@(Git-Paths @('diff','--cached','--name-only','-z')).Count -eq 0) 'Index occupied before commit'
  Check-Scope
  $oldMap = if ($j.untracked -is [hashtable]) { $j.untracked } else { Map-FromJson $j.untracked }
  Check (Same-Map $oldMap (Untracked)) 'Parallel untracked work changed before commit'
  $ticketPaths = @($changed | ForEach-Object { $_.path })
  Git (@('--literal-pathspecs','add','--') + $ticketPaths) | Out-Null
  $staged = @(Git-Paths @('diff','--cached','--name-only','-z'))
  $j.phase = 'staged'; $j.stagedBlobs = @{}
  foreach ($p in $staged) { if ($ticketPaths -ccontains $p) { $j.stagedBlobs[$p] = @(Git @('rev-parse',(':' + $p)))[0] } }
  Save-Journal $j
  Check ($staged.Count -eq $ticketPaths.Count) 'Staged scope mismatch'
  foreach ($p in $staged) { Check ($ticketPaths -ccontains $p) "Out-of-scope staged path: $p" }
  Git @('-c','core.whitespace=cr-at-eol','diff','--cached','--check') | Out-Null
  Check ((Git @('rev-parse','HEAD')) -join '' -ceq $base) 'HEAD changed after staging'
  Check ((Git @('branch','--show-current')) -join '' -ceq $manifest.expectedBranch) 'Branch changed after staging'
  Check (@(Git-Paths @('diff','--name-only','-z')).Count -eq 0) 'Working tree changed after staging'
  Check (Same-Map $oldMap (Untracked)) 'Parallel untracked work changed after staging'
  foreach ($c in $changed) { Check ((Sha (Safe-Path $c.path)) -ceq $c.newSha256) "Postimage changed after staging: $($c.path)" }
  $staged = @(Git-Paths @('diff','--cached','--name-only','-z'))
  Check ($staged.Count -eq $ticketPaths.Count) 'Staged scope changed before commit'
  foreach ($p in $staged) { Check ($ticketPaths -ccontains $p) "Out-of-scope staged path: $p" }
  Write-Host ((Git @('commit','-m',$manifest.commitMessage,'-m',"Patch-ID: $patchId")) -join "`n")
  $commitCompleted = $true; $commitResult = 'committed'; $state = 'COMMITTED'
  $final = @(Git @('rev-parse','HEAD'))[0]
  Check-CommitRecord
  Cleanup-AfterCommit $j
  if ($ExportAfter) {
    $exportPath = Join-Path $repo 'kincstarto-main.zip'; $hostExe = (Get-Process -Id $PID).Path
    & $hostExe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $repo 'scripts/create-main-zip.ps1') -Destination $exportPath
    if ($LASTEXITCODE -ne 0) { $exportPath = 'failed-after-commit' }
  }
} catch {
  Write-Host "ERROR=$($_.Exception.Message)" -ForegroundColor Red
  if (-not $commitCompleted -and $patchId -and $base) {
    try { if (@(Git @('rev-parse','HEAD'))[0] -cne $base) { Check-CommitRecord; $commitCompleted = $true; $final = @(Git @('rev-parse','HEAD'))[0] } } catch { }
  }
  if ($commitCompleted) {
    $state = 'COMMITTED'; $commitResult = 'committed'; $recoveryResult = 'cleanup-or-export-pending'; $postCommitError = $true
  } elseif (Test-Path -LiteralPath $journalPath) {
    try {
      $j = Read-Journal
      if ($applyStarted -and $j.patchId -ceq $patchId -and $j.phase -in @('applying','staged')) { Restore-Own $j; $state = 'FAILED_RESTORED' }
      else { $state = 'RECOVERY_REQUIRED'; $recoveryResult = 'manual-review' }
    } catch { $state = 'RECOVERY_REQUIRED'; $recoveryResult = 'manual-review'; Write-Host "RECOVERY_ERROR=$($_.Exception.Message)" -ForegroundColor Red }
  }
  $global:LASTEXITCODE = 1
} finally {
  if ($tempRoot -and (Test-Path -LiteralPath $tempRoot)) { Remove-Item -LiteralPath $tempRoot -Recurse -Force }
  Report
}
if ($postCommitError -or $state -in @('PREFLIGHT_REJECTED','FAILED_RESTORED','RECOVERY_REQUIRED')) { exit 1 }
