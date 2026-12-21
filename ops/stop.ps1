param([string]$Project='ARGUS')
$ErrorActionPreference='Stop'
if($Project -notmatch '^ARGUS(-[a-zA-Z0-9]+)?$'){throw 'Invalid project name'}
$dir=Join-Path $PSScriptRoot "$Project\.runtime"
if(!(Test-Path -LiteralPath "$dir\server.pid")){return}
if((Get-Item $dir).LinkType -or (Get-Item "$PSScriptRoot\$Project").LinkType){throw 'Unexpected link'}
$serverId=[int](Get-Content "$dir\server.pid")
if(!(Get-Process -Id $serverId -ErrorAction SilentlyContinue)){return}
New-Item -ItemType File -Path "$dir\stop-$serverId" -Force | Out-Null
Wait-Process -Id $serverId -Timeout 45 -ErrorAction SilentlyContinue
if(Get-Process -Id $serverId -ErrorAction SilentlyContinue){throw 'Server still running. No files replaced.'}
