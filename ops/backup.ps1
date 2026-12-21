param([string]$Project='ARGUS')
$ErrorActionPreference='Stop'
if($Project -notmatch '^ARGUS(-[a-zA-Z0-9]+)?$'){throw 'Invalid project name'}
$dir=Join-Path $PSScriptRoot $Project
if(!(Test-Path -LiteralPath "$dir\server.ts") -or (Get-Item -LiteralPath $dir).LinkType){throw 'Missing project or unexpected link'}
if(Test-Path "$dir\.runtime\server.pid"){
 $serverId=[int](Get-Content "$dir\.runtime\server.pid")
 if(Get-Process -Id $serverId -ErrorAction SilentlyContinue){throw 'Stop the local server before backup'}
}
$id='snapshot-'+(Get-Date -Format yyyyMMdd-HHmmss)+'-'+[Guid]::NewGuid().ToString('N').Substring(0,6)
$path=Join-Path $PSScriptRoot "backups\$id"
New-Item -ItemType Directory -Path $path | Out-Null
if($env:ARGUS_DATABASE_URL -or ((Test-Path "$dir\.env") -and (Select-String -Path "$dir\.env" -Pattern '^\s*ARGUS_DATABASE_URL\s*=\s*.+'))){throw 'External PostgreSQL is not a local snapshot. Use pg_dump and a separate target DB first.'}
tar.exe -cf "$path\project.tar" -C $dir .
if($LASTEXITCODE){throw 'Could not archive project'}
(Get-FileHash "$path\project.tar").Hash | Set-Content "$path\sha256"
Write-Output $id
