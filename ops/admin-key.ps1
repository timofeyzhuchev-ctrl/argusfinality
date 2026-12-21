$ErrorActionPreference='Stop'
$key=Join-Path $PSScriptRoot 'ARGUS\.runtime\admin.key'
Set-Clipboard -Value (Get-Content -Raw -LiteralPath $key).Trim()
Write-Output 'Local admin key copied. Clear the clipboard after logging in.'
