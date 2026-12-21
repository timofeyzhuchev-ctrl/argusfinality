param([string]$Project='ARGUS')
& "$PSScriptRoot\restore.ps1" -Snapshot stable -Project $Project
