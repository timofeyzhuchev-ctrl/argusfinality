param([Parameter(Mandatory)][string]$Snapshot,[string]$Project='ARGUS')
$ErrorActionPreference='Stop'
. "$PSScriptRoot\tools.ps1"
if($Project -notmatch '^ARGUS(-[a-zA-Z0-9]+)?$' -or $Snapshot -notmatch '^(stable|snapshot-\d{8}-\d{6}-[a-f0-9]{6})$'){throw 'Invalid path'}
$dir=Join-Path $PSScriptRoot $Project
$path=Join-Path $PSScriptRoot "backups\$Snapshot"
if(!(Test-Path -LiteralPath $path) -or (Get-Item $path).LinkType){throw 'Invalid snapshot'}
& "$PSScriptRoot\stop.ps1" -Project $Project
$auto=& "$PSScriptRoot\backup.ps1" -Project $Project
Write-Output "Pre-restore copy: $auto"
$stage=Join-Path $PSScriptRoot ('staging-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
function Expand-CheckedSnapshot([string]$archive,[string]$digest) {
 if((Get-FileHash -LiteralPath "$path\$archive").Hash -ne $digest){throw 'Backup checksum mismatch'}
 tar.exe -xf "$path\$archive" -C $stage
 if($LASTEXITCODE){throw 'Restore failed'}
}
if($Snapshot -eq 'stable'){
 $manifest=Get-Content "$path\SHA256.txt"
 foreach($file in 'stable.tar','dependencies.tar'){
  $hash=($manifest | Where-Object { $_.EndsWith("  $file") }).Split(' ')[0]
  Expand-CheckedSnapshot $file $hash
 }
 if((Get-FileHash "$path\history.bundle").Hash -ne ($manifest | Where-Object {$_.EndsWith('  history.bundle')}).Split(' ')[0]){throw 'History checksum mismatch'}
 git -C $stage init -q -b main
 git -C $stage fetch -q "$path\history.bundle" refs/heads/main
 if($LASTEXITCODE){throw 'Cannot restore local Git'}
 git -C $stage update-ref refs/heads/main FETCH_HEAD
 git -C $stage read-tree HEAD
 git -C $stage tag stable-before-argus-update HEAD
 if($LASTEXITCODE -or (git -C $stage rev-parse HEAD) -ne 'b1e07d0cfcf022e2ffe022a358717bbd3d0a6496'){throw 'Unexpected revision'}
} else { Expand-CheckedSnapshot 'project.tar' (Get-Content "$path\sha256") }
if(!(Test-Path "$stage\src\ArgusApp.tsx") -or !(Test-Path "$stage\server.ts")){throw 'Invalid project'}
$previous=Join-Path $PSScriptRoot "backups\$auto\previous"
if((Resolve-Path $dir).Path -ne $dir -or (Resolve-Path $stage).Path -ne $stage -or !(Test-Path (Split-Path $previous))){throw 'Invalid location'}
[IO.Directory]::Move($dir,$previous)
try {[IO.Directory]::Move($stage,$dir)} catch {[IO.Directory]::Move($previous,$dir);throw}
Write-Output "Restored $Snapshot, previous folder preserved in $previous"
