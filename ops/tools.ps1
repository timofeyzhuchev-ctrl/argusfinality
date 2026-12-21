if(!(Get-Command node -ErrorAction SilentlyContinue) -or !(Get-Command git -ErrorAction SilentlyContinue)){
 if(Get-Command Get-AppxPackage -ErrorAction SilentlyContinue){
   $pkg=Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' | Sort-Object Version -Descending | Select-Object -First 1
   if($pkg){
     $base=Join-Path $pkg.InstallLocation 'dependencies'
     $env:PATH="$base\node\bin;$base\native\git\cmd;$env:PATH"
   }
 }
}
