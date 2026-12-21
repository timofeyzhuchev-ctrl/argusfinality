param([Parameter(Mandatory)][string]$Id,[string]$Project='ARGUS')
$ErrorActionPreference='Stop'
. "$PSScriptRoot\tools.ps1"
if($Id -notmatch '^[a-f0-9-]{36}$'){throw 'Invalid database backup'}
& "$PSScriptRoot\stop.ps1" -Project $Project
& "$PSScriptRoot\backup.ps1" -Project $Project
Push-Location "$PSScriptRoot\$Project"
try{node scripts/restore-db.mjs $Id after-snapshot;if($LASTEXITCODE){throw 'Restore failed'}}finally{Pop-Location}
