# Isolated runner regression. Never writes the real checkout.
[CmdletBinding()]param()
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$runner = Join-Path $PSScriptRoot 'Apply-KincstartoPatch.ps1'
$root = Join-Path ([IO.Path]::GetTempPath()) ('kincstarto-runner-test-' + [Guid]::NewGuid().ToString('N'))
$hostExe = (Get-Process -Id $PID).Path
function Check([bool]$ok,[string]$why) { if (-not $ok) { throw $why } }
function Sha([string]$p) { (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant() }
function Git([string]$dir,[string[]]$a) { $o = @(& git.exe -C $dir @a); if ($LASTEXITCODE -ne 0) { throw "Git fixture failed: $($a -join ' ')" }; @($o) }
function Quote-TestArgument([string]$value) {
  $builder=[Text.StringBuilder]::new(); [void]$builder.Append('"'); $slashes=0
  foreach ($character in $value.ToCharArray()) {
    if ($character -eq [char]92) { $slashes++; continue }
    if ($character -eq [char]34) { [void]$builder.Append(('\'*(2*$slashes+1))); [void]$builder.Append('"'); $slashes=0; continue }
    if ($slashes -gt 0) { [void]$builder.Append(('\'*$slashes)); $slashes=0 }
    [void]$builder.Append($character)
  }
  if ($slashes -gt 0) { [void]$builder.Append(('\'*(2*$slashes))) }
  [void]$builder.Append('"'); $builder.ToString()
}
function Git-PathsUtf8([string]$dir,[string[]]$a) {
  $psi=[Diagnostics.ProcessStartInfo]::new(); $psi.FileName='git.exe'
  $psi.Arguments=((@('-C',$dir,'-c','core.quotepath=false')+$a) | ForEach-Object { Quote-TestArgument $_ }) -join ' '
  $psi.UseShellExecute=$false; $psi.RedirectStandardOutput=$true; $psi.RedirectStandardError=$true
  $psi.StandardOutputEncoding=[Text.UTF8Encoding]::new($false,$true)
  $process=[Diagnostics.Process]::Start($psi)
  try { $stderr=$process.StandardError.ReadToEndAsync(); $stdout=$process.StandardOutput.ReadToEnd(); $process.WaitForExit(); Check ($process.ExitCode -eq 0) "Git path probe failed: $($stderr.Result)"; @($stdout.Split([char]0) | Where-Object { $_ -ne '' }) }
  finally { $process.Dispose() }
}
function Check-UnicodePath([string]$actual,[string]$expected) {
  Check ($actual -ceq $expected) "Unicode path changed: $actual"
  foreach ($code in @(0x00e1,0x0151,0x0171,0x6771,0x4eac)) {
    Check ($actual.Contains([string][char]$code)) "Unicode code point missing: $code"
  }
}
function Put([string]$dir,[string]$path,[string]$text) {
  $p = Join-Path $dir $path
  [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($p))
  [IO.File]::WriteAllText($p,$text,[Text.UTF8Encoding]::new($false))
}
function Fixture([string]$name) {
  $dir = Join-Path $root $name
  [void][IO.Directory]::CreateDirectory($dir)
  Git $dir @('init','-q') | Out-Null
  Git $dir @('config','user.name','Patch Test') | Out-Null
  Git $dir @('config','user.email','patch@example.invalid') | Out-Null
  Git $dir @('config','core.autocrlf','false') | Out-Null
  Git $dir @('config','core.hooksPath',(Join-Path $dir 'disabled-hooks')) | Out-Null
  Put $dir 'src/base.txt' "old`n"
  Put $dir '.gitignore' "ignored.txt`n"
  [void][IO.Directory]::CreateDirectory((Join-Path $dir 'scripts/dev'))
  Copy-Item -LiteralPath $runner -Destination (Join-Path $dir 'scripts/dev/Apply-KincstartoPatch.ps1') -Force
  Git $dir @('add','--','src/base.txt','.gitignore','scripts/dev/Apply-KincstartoPatch.ps1') | Out-Null
  Git $dir @('-c','commit.gpgsign=false','commit','-qm','fixture') | Out-Null
  return $dir
}
function Package([string]$dir,[string]$name,[string]$operation,[string]$path,[string]$content,[string]$profile='Documentation',[bool]$manual=$false) {
  $payload = Join-Path $root ($name + '.payload')
  Put $payload $path $content
  $oldHash = if ($operation -eq 'modify') { Sha (Join-Path $dir $path) } else { $null }
  $m = [ordered]@{
    schema='kincstarto.patch.v1'; patchId=$name; segmentId='DEV-02'; ticketId='DEV-02B'; repository='kincstarto';
    baseCommit=@(Git $dir @('rev-parse','HEAD'))[0]; expectedBranch=@(Git $dir @('branch','--show-current'))[0];
    sourceExportId='fixture-export'; commitMessage="test $name"; qaProfile=$profile; qaTargets=@(); manualQaRequired=$manual;
    changes=@([ordered]@{ path=$path; operation=$operation; oldSha256=$oldHash; newSha256=(Sha (Join-Path $payload $path)) })
  }
  $zipPath = Join-Path $root ($name+'.zip')
  $z = [IO.Compression.ZipFile]::Open($zipPath,[IO.Compression.ZipArchiveMode]::Create)
  try {
    $e = $z.CreateEntry('KINCSTARTO_PATCH_MANIFEST.json'); $w = [IO.StreamWriter]::new($e.Open(),[Text.UTF8Encoding]::new($false))
    try { $w.Write(($m | ConvertTo-Json -Depth 10)) } finally { $w.Dispose() }
    $e = $z.CreateEntry('payload/'+$path); $a=[IO.File]::OpenRead((Join-Path $payload $path)); $b=$e.Open()
    try { $a.CopyTo($b) } finally { $a.Dispose(); $b.Dispose() }
  } finally { $z.Dispose() }
  return $zipPath
}
function Run([string]$dir,[string]$zip,[bool]$success,[string[]]$options=@(),[string]$hash='') {
  if (-not $hash) { $hash=Sha $zip }
  $result = & $hostExe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $dir 'scripts/dev/Apply-KincstartoPatch.ps1') -PatchZip $zip -ZipSha256 $hash @options 2>&1
  $code = $LASTEXITCODE
  Check (($code -eq 0) -eq $success) "Unexpected runner exit $code for $zip : $($result -join ' | ')"
  return ($result -join "`n")
}
function Edit-Manifest([string]$zip,[scriptblock]$change) {
  $z=[IO.Compression.ZipFile]::Open($zip,[IO.Compression.ZipArchiveMode]::Update)
  try {
    $e=$z.GetEntry('KINCSTARTO_PATCH_MANIFEST.json'); $r=[IO.StreamReader]::new($e.Open())
    try { $m=$r.ReadToEnd() | ConvertFrom-Json } finally { $r.Dispose() }
    & $change $m
    $e.Delete(); $e=$z.CreateEntry('KINCSTARTO_PATCH_MANIFEST.json')
    $w=[IO.StreamWriter]::new($e.Open(),[Text.UTF8Encoding]::new($false))
    try { $w.Write(($m | ConvertTo-Json -Depth 10)) } finally { $w.Dispose() }
  } finally { $z.Dispose() }
}
function Extra-Entry([string]$zip,[string]$path) {
  $z=[IO.Compression.ZipFile]::Open($zip,[IO.Compression.ZipArchiveMode]::Update)
  try { $e=$z.CreateEntry($path); $w=[IO.StreamWriter]::new($e.Open()); try { $w.Write('test') } finally { $w.Dispose() } }
  finally { $z.Dispose() }
}
function Pending([string]$name) {
  $dir=Fixture $name
  $zip=Package $dir $name 'modify' 'src/base.txt' 'new' 'Documentation' $true
  Check ((Run $dir $zip $true) -match 'status=MANUAL_QA_PENDING') "Pending fixture failed: $name"
  [pscustomobject]@{ dir=$dir; zip=$zip; journal=(Join-Path $dir '.git/kincstarto-patch-state.json'); file=(Join-Path $dir 'src/base.txt') }
}
function Write-Journal([string]$path,$value) {
  [IO.File]::WriteAllText($path,($value | ConvertTo-Json -Depth 12),[Text.UTF8Encoding]::new($false))
}
[void][IO.Directory]::CreateDirectory($root)
$tempBefore = @((Get-ChildItem -LiteralPath ([IO.Path]::GetTempPath()) -Directory | Where-Object { $_.Name -like 'kincstarto-patch-*' } | ForEach-Object Name))
try {
  Write-Host 'CASE versioned sample package'
  $sample = Join-Path $PSScriptRoot 'fixtures/DEV02_SAMPLE_PATCH.zip'
  Check (Test-Path -LiteralPath $sample -PathType Leaf) 'Missing versioned sample ZIP'
  $d=Fixture 'sample'; $out=Run $d $sample $false
  Check ($out -match 'HEAD mismatch') 'Versioned sample did not pass schema and hash preflight'

  Write-Host 'CASE modify'
  $d=Fixture 'modify'; Put $d 'other.txt' 'parallel'; $before=Sha (Join-Path $d 'other.txt')
  $z=Package $d 'modify' 'modify' 'src/base.txt' "new`n"
  $out=Run $d $z $true
  Check ($out -match 'status=COMMITTED' -and (Get-Content (Join-Path $d 'src/base.txt') -Raw) -eq "new`n") 'Modify failed'
  Check ((Sha (Join-Path $d 'other.txt')) -eq $before) 'Parallel file changed'
  Check ((Run $d $z $true) -match 'status=ALREADY_APPLIED') 'Repeat not recognized'

  Write-Host 'CASE add'
  $unicodePath = 'src/new space ' + [char]0x00e1 + ' ' + [char]0x0151 + ' ' + [char]0x0171 + ' ' + [char]0x6771 + [char]0x4eac + '.txt'
  $parallelPath = 'docs/parallel ' + [char]0x00e1 + ' ' + [char]0x0151 + ' ' + [char]0x0171 + ' ' + [char]0x6771 + [char]0x4eac + ' notes.txt'
  $d=Fixture 'add'; Put $d $parallelPath 'parallel Unicode work'; $parallelHash=Sha (Join-Path $d $parallelPath)
  $z=Package $d 'add' 'add' $unicodePath "hello`r`n" 'Documentation' $true
  $archive=[IO.Compression.ZipFile]::OpenRead($z)
  try {
    $reader=[IO.StreamReader]::new($archive.GetEntry('KINCSTARTO_PATCH_MANIFEST.json').Open(),[Text.UTF8Encoding]::new($false,$true))
    try { $patchManifest=$reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
    Check-UnicodePath $patchManifest.changes[0].path $unicodePath
    Check-UnicodePath $archive.Entries[1].FullName.Substring(8) $unicodePath
  } finally { $archive.Dispose() }
  Check ((Run $d $z $true) -match 'status=MANUAL_QA_PENDING') 'Unicode add pending state failed'
  Check (Test-Path -LiteralPath (Join-Path $d $unicodePath)) 'Unicode add missing from filesystem'
  Check-UnicodePath ((Get-Item -LiteralPath (Join-Path $d $unicodePath)).FullName.Substring($d.Length + 1).Replace('\','/')) $unicodePath
  $untracked=@(Git-PathsUtf8 $d @('ls-files','--others','--exclude-standard','-z'))
  Check ($untracked -ccontains $unicodePath -and $untracked -ccontains $parallelPath) 'Unicode untracked Git paths lost'
  $journal=Get-Content (Join-Path $d '.git/kincstarto-patch-state.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  Check-UnicodePath $journal.changes[0].path $unicodePath
  Check-UnicodePath @($journal.untracked.PSObject.Properties.Name | Where-Object { $_ -ceq $parallelPath })[0] $parallelPath
  Check ((Run $d $z $true @('-AcceptManualQa')) -match 'status=COMMITTED') 'Unicode add commit failed'
  Check ((Sha (Join-Path $d $parallelPath)) -eq $parallelHash) 'Parallel Unicode work changed'
  Check (@(Git-PathsUtf8 $d @('ls-files','-z')) -ccontains $unicodePath) 'Unicode index path lost'
  Check (@(Git-PathsUtf8 $d @('diff-tree','--no-commit-id','--name-only','-r','-z','HEAD')) -ccontains $unicodePath) 'Unicode commit path lost'
  Check ((Run $d $z $true) -match 'status=ALREADY_APPLIED') 'Unicode repeat not recognized'

  Write-Host 'CASE Unicode tracked modify and recovery'
  $d=Fixture 'unicodemodify'; Put $d $unicodePath "old Unicode`n"
  Git $d @('add','--',$unicodePath) | Out-Null
  Git $d @('-c','commit.gpgsign=false','commit','-qm','Unicode base') | Out-Null
  $z=Package $d 'unicodemodify' 'modify' $unicodePath "new Unicode`n" 'Documentation' $true
  Check ((Run $d $z $true) -match 'status=MANUAL_QA_PENDING') 'Unicode modify pending failed'
  $journal=Get-Content (Join-Path $d '.git/kincstarto-patch-state.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  Check-UnicodePath $journal.changes[0].path $unicodePath
  Check ((Run $d $z $true @('-Recover')) -match 'status=RESTORED') 'Unicode recovery failed'
  Check ((Get-Content -LiteralPath (Join-Path $d $unicodePath) -Raw) -eq "old Unicode`n") 'Unicode recovery bytes changed'
  Check (@(Git-PathsUtf8 $d @('ls-files','-z')) -ccontains $unicodePath) 'Unicode tracked path lost after recovery'

  Write-Host 'CASE badzip'
  $d=Fixture 'badzip'; $z=Package $d 'badzip' 'modify' 'src/base.txt' 'new'
  Check ((Run $d $z $false @() ('0'*64)) -match 'status=PREFLIGHT_REJECTED') 'ZIP hash accepted'
  Check ((Get-Content (Join-Path $d 'src/base.txt') -Raw) -eq "old`n") 'Bad ZIP changed file'

  Write-Host 'CASE internal hash and preimage'
  $d=Fixture 'internal'; $z=Package $d 'internal' 'modify' 'src/base.txt' 'new'
  Edit-Manifest $z { param($m) $m.changes[0].newSha256 = '0'*64 }
  Check ((Run $d $z $false) -match 'Payload SHA-256 mismatch') 'Internal hash accepted'
  $d=Fixture 'preimage'; $z=Package $d 'preimage' 'modify' 'src/base.txt' 'new'
  Edit-Manifest $z { param($m) $m.changes[0].oldSha256 = '0'*64 }
  Check ((Run $d $z $false) -match 'Preimage SHA-256 mismatch') 'Preimage mismatch accepted'

  Write-Host 'CASE head'
  $d=Fixture 'head'; $z=Package $d 'head' 'modify' 'src/base.txt' 'new'
  Put $d 'another.txt' 'commit'; Git $d @('add','another.txt') | Out-Null; Git $d @('-c','commit.gpgsign=false','commit','-qm','next') | Out-Null
  Check ((Run $d $z $false) -match 'HEAD mismatch') 'HEAD mismatch accepted'

  Write-Host 'CASE branch'
  $d=Fixture 'branch'; $z=Package $d 'branch' 'modify' 'src/base.txt' 'new'
  Git $d @('checkout','-qb','other') | Out-Null
  Check ((Run $d $z $false) -match 'Branch mismatch') 'Branch mismatch accepted'

  Write-Host 'CASE index'
  $d=Fixture 'index'; $z=Package $d 'index' 'modify' 'src/base.txt' 'new'
  Put $d 'src/base.txt' 'stage'; Git $d @('add','src/base.txt') | Out-Null
  Check ((Run $d $z $false) -match 'index occupied') 'Occupied index accepted'

  Write-Host 'CASE dirty'
  $d=Fixture 'dirty'; $z=Package $d 'dirty' 'modify' 'src/base.txt' 'new'
  Put $d 'src/base.txt' 'local'
  Check ((Run $d $z $false) -match 'working tree dirty') 'Tracked dirty accepted'

  Write-Host 'CASE collision'
  $d=Fixture 'collision'; $z=Package $d 'collision' 'add' 'new.txt' 'new'
  Put $d 'new.txt' 'local'; $hash=Sha (Join-Path $d 'new.txt')
  Check ((Run $d $z $false) -match 'already exists') 'Untracked collision accepted'
  Check ((Sha (Join-Path $d 'new.txt')) -eq $hash) 'Collision changed file'

  Write-Host 'CASE ignored'
  $d=Fixture 'ignored'; $z=Package $d 'ignored' 'add' 'ignored.txt' 'new'; Put $d 'ignored.txt' 'local'
  Check ((Run $d $z $false) -match 'already exists') 'Ignored collision accepted'

  Write-Host 'CASE ZIP path safety'
  $d=Fixture 'traversal'; $z=Package $d 'traversal' 'modify' 'src/base.txt' 'new'; Extra-Entry $z 'payload/../escape.txt'
  Check ((Run $d $z $false) -match 'Unsafe Windows path') 'Traversal accepted'
  $d=Fixture 'forbidden'; $z=Package $d 'forbidden' 'modify' 'src/base.txt' 'new'; Extra-Entry $z 'payload/.env.local'
  Check ((Run $d $z $false) -match 'Sensitive or generated path') 'Forbidden path accepted'
  $d=Fixture 'casecollision'; $z=Package $d 'casecollision' 'modify' 'src/base.txt' 'new'; Extra-Entry $z 'payload/SRC/base.txt'
  Check ((Run $d $z $false) -match 'Windows-colliding ZIP') 'Windows collision accepted'

  Write-Host 'CASE manual'
  $d=Fixture 'manual'; $z=Package $d 'manual' 'modify' 'src/base.txt' 'new' 'Documentation' $true
  Check ((Run $d $z $true) -match 'status=MANUAL_QA_PENDING') 'Manual gate failed'
  Check ((Run $d $z $true @('-AcceptManualQa')) -match 'status=COMMITTED') 'Manual acceptance failed'

  Write-Host 'CASE interrupted recovery'
  $d=Fixture 'interrupted'; $z=Package $d 'interrupted' 'modify' 'src/base.txt' 'new' 'Documentation' $true
  Check ((Run $d $z $true) -match 'status=MANUAL_QA_PENDING') 'Pending state missing'
  $journal=Join-Path $d '.git/kincstarto-patch-state.json'
  $j=Get-Content $journal -Raw | ConvertFrom-Json; $j.phase='applying'
  [IO.File]::WriteAllText($journal,($j | ConvertTo-Json -Depth 12),[Text.UTF8Encoding]::new($false))
  Check ((Run $d $z $true @('-Recover')) -match 'status=RESTORED') 'Interrupted recovery failed'
  Check ((Get-Content (Join-Path $d 'src/base.txt') -Raw) -eq "old`n") 'Interrupted recovery lost original'

  Write-Host 'CASE recovery refuses changed repository state'
  $p=Pending 'recoveryhead'; Put $p.dir 'other.txt' 'next'; Git $p.dir @('add','other.txt') | Out-Null
  Git $p.dir @('-c','commit.gpgsign=false','commit','-qm','next') | Out-Null
  Check ((Run $p.dir $p.zip $false @('-Recover')) -match 'status=RECOVERY_REQUIRED') 'Recovery accepted changed HEAD'
  Check ((Sha $p.file) -eq (Get-Content $p.journal -Raw | ConvertFrom-Json).changes[0].newSha256) 'Changed HEAD recovery wrote file'
  $p=Pending 'recoverybranch'; Git $p.dir @('checkout','-qb','other') | Out-Null
  $fileHash=Sha $p.file
  Check ((Run $p.dir $p.zip $false @('-Recover')) -match 'status=RECOVERY_REQUIRED') 'Recovery accepted changed branch'
  Check ((Sha $p.file) -eq $fileHash) 'Changed branch recovery wrote file'

  Write-Host 'CASE recovery refuses changed or missing file'
  $p=Pending 'recoverydeleted'; Remove-Item -LiteralPath $p.file
  Check ((Run $p.dir $p.zip $false @('-Recover')) -match 'status=RECOVERY_REQUIRED') 'Recovery recreated deleted modify file'
  Check (-not (Test-Path -LiteralPath $p.file)) 'Recovery wrote deleted modify file'
  $p=Pending 'recoveryedited'; Put $p.dir 'src/base.txt' 'user edit'; $fileHash=Sha $p.file
  Check ((Run $p.dir $p.zip $false @('-Recover')) -match 'status=RECOVERY_REQUIRED') 'Recovery overwrote user edit'
  Check ((Sha $p.file) -eq $fileHash) 'Recovery changed user edit'

  Write-Host 'CASE recovery refuses staged change'
  $p=Pending 'recoverystaged'
  Git $p.dir @('add','--','src/base.txt') | Out-Null
  $j=Get-Content $p.journal -Raw | ConvertFrom-Json; $j.phase='staged'
  $j.stagedBlobs=@{'src/base.txt' = @(Git $p.dir @('rev-parse',':src/base.txt'))[0] }
  Write-Journal $p.journal $j
  Put $p.dir 'src/base.txt' 'different staged content'; Git $p.dir @('add','--','src/base.txt') | Out-Null
  $indexBlob=@(Git $p.dir @('rev-parse',':src/base.txt'))[0]; $fileHash=Sha $p.file
  Check ((Run $p.dir $p.zip $false @('-Recover')) -match 'status=RECOVERY_REQUIRED') 'Recovery accepted changed staged blob'
  Check ((@(Git $p.dir @('rev-parse',':src/base.txt'))[0]) -eq $indexBlob -and (Sha $p.file) -eq $fileHash) 'Recovery changed staged user content'

  Write-Host 'CASE recovery refuses backup and journal damage'
  $p=Pending 'backupmissing'; $j=Get-Content $p.journal -Raw | ConvertFrom-Json
  Remove-Item -LiteralPath (Join-Path $j.backup 'src/base.txt') -Force; $fileHash=Sha $p.file
  Check ((Run $p.dir $p.zip $false @('-Recover')) -match 'status=RECOVERY_REQUIRED') 'Recovery accepted missing backup'
  Check ((Sha $p.file) -eq $fileHash) 'Missing backup recovery wrote file'
  $p=Pending 'backupcorrupt'; $j=Get-Content $p.journal -Raw | ConvertFrom-Json
  Put $j.backup 'src/base.txt' 'corrupt'; $fileHash=Sha $p.file
  Check ((Run $p.dir $p.zip $false @('-Recover')) -match 'status=RECOVERY_REQUIRED') 'Recovery accepted corrupt backup'
  Check ((Sha $p.file) -eq $fileHash) 'Corrupt backup recovery wrote file'
  $p=Pending 'journalidentity'; $j=Get-Content $p.journal -Raw | ConvertFrom-Json
  $j.zipSha256='0'*64; Write-Journal $p.journal $j
  Check ((Run $p.dir $p.zip $false @('-Recover')) -match 'status=RECOVERY_REQUIRED') 'Recovery accepted different patch identity'
  $p=Pending 'journalpartial'; $fileHash=Sha $p.file
  [IO.File]::WriteAllText($p.journal,'{"schema":',[Text.UTF8Encoding]::new($false))
  Check ((Run $p.dir $p.zip $false @('-Recover')) -match 'status=RECOVERY_REQUIRED') 'Recovery accepted partial journal'
  Check ((Sha $p.file) -eq $fileHash) 'Partial journal recovery wrote file'

  Write-Host 'CASE committed patch with stale journal'
  $p=Pending 'journalaftercommit'
  Git $p.dir @('add','--','src/base.txt') | Out-Null
  Git $p.dir @('-c','commit.gpgsign=false','commit','-qm','test journalaftercommit','-m','Patch-ID: journalaftercommit') | Out-Null
  $committedHead=@(Git $p.dir @('rev-parse','HEAD'))[0]
  Check ((Run $p.dir $p.zip $true) -match 'status=ALREADY_APPLIED') 'Stale postcommit journal not recognized'
  Check ((@(Git $p.dir @('rev-parse','HEAD'))[0]) -eq $committedHead -and -not (Test-Path -LiteralPath $p.journal)) 'Stale journal recovery changed commit'

  Write-Host 'CASE recover'
  $d=Fixture 'recover'; $z=Package $d 'recover' 'modify' 'src/base.txt' "new  `n" 'Documentation'
  Check ((Run $d $z $false) -match 'status=FAILED_RESTORED') 'QA failure not rolled back'
  Check ((Get-Content (Join-Path $d 'src/base.txt') -Raw) -eq "old`n") 'Recovery lost preimage'
  Check (@(Git $d @('diff','--name-only')).Count -eq 0) 'Recovery left tracked diff'
  $d=Fixture 'stagedrollback'; $z=Package $d 'stagedrollback' 'add' 'src/new.txt' "bad  `n"
  Check ((Run $d $z $false) -match 'status=FAILED_RESTORED') 'Staged QA failure not rolled back'
  Check (-not (Test-Path -LiteralPath (Join-Path $d 'src/new.txt'))) 'Staged rollback left added file'
  Check (@(Git $d @('diff','--cached','--name-only')).Count -eq 0) 'Staged rollback left occupied index'

  Write-Host 'CASE export after commit'
  $d=Fixture 'export'; Put $d 'scripts/create-main-zip.ps1' 'param([string]$Destination) [IO.File]::WriteAllText($Destination,"export")'
  $z=Package $d 'export' 'modify' 'src/base.txt' 'new'
  $out=Run $d $z $true @('-ExportAfter')
  Check ($out -match 'status=COMMITTED' -and (Test-Path (Join-Path $d 'kincstarto-main.zip'))) 'Export-after-commit failed'
  $d=Fixture 'exportfail'; Put $d 'scripts/create-main-zip.ps1' 'exit 1'
  $z=Package $d 'exportfail' 'modify' 'src/base.txt' 'new'
  $out=Run $d $z $true @('-ExportAfter')
  Check ($out -match 'status=COMMITTED' -and $out -match 'export=failed-after-commit') 'Export failure rolled back commit'

  $tempAfter = @((Get-ChildItem -LiteralPath ([IO.Path]::GetTempPath()) -Directory | Where-Object { $_.Name -like 'kincstarto-patch-*' } | ForEach-Object Name))
  Check ((@($tempAfter | Where-Object { $tempBefore -notcontains $_ }).Count) -eq 0) 'Runner left temporary directories'

  Write-Host 'PASS: versioned sample, Unicode paths through ZIP/Git/journal/recovery, commit, repeat, hashes, HEAD/branch, index/dirty, collisions, path safety, QA rollback, export.'
} finally { Remove-Item -LiteralPath $root -Recurse -Force }
