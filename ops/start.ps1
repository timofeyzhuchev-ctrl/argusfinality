param([int]$Port=4177)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\tools.ps1"
Set-Location "$PSScriptRoot\ARGUS"
if(Test-Path '.runtime\server.pid'){
 $existing=[int](Get-Content '.runtime\server.pid')
 if(Get-Process -Id $existing -ErrorAction SilentlyContinue){throw 'Test server already running'}
}
$env:NODE_ENV='production'
$env:ARGUS_LAB='1'
$env:PORT="$Port"
$env:TELEGRAM_BOT_TOKEN=' '
$env:TELEGRAM_WEBHOOK_URL=' '
$dep=Split-Path (Split-Path (Split-Path (Get-Command node).Source))
if((Test-Path "$dep\python\python.exe") -and !$env:ARGUS_FACE_PYTHON){$env:ARGUS_FACE_PYTHON="$dep\python\python.exe"}
if(!(Test-Path 'dist/index.html')){node node_modules/vite/bin/vite.js build; if($LASTEXITCODE){throw 'Build failed'}}
node --import tsx server.ts
