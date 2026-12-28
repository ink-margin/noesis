param([Parameter(Mandatory=$true)][string]$Stage)
$ErrorActionPreference='Stop'
$Stage=(Resolve-Path -LiteralPath $Stage).Path
$Root=Split-Path -Parent $PSScriptRoot
$Compiler=Join-Path $env:SystemRoot "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$Work=Join-Path $Stage "build-setup"
[void](New-Item -Path $Work -ItemType Directory -Force)
$Names=@("Noesis.exe","WebView2Loader.dll","README.txt","THIRD-PARTY-NOTICES.txt")
$Resources=@()
$Hashes=@()
foreach($Name in $Names) {
  $Hashes+=('"'+(Get-FileHash -LiteralPath "$Stage\$Name" -Algorithm SHA256).Hash.ToLowerInvariant()+'"')
  $Resources+="/resource:$Stage\$Name,$Name"
}
function Write-NoesisExpectedHashes([string]$InstallerHash) {
  $Cs='internal static class Expected {internal static readonly string[] Hashes = {'+($Hashes -join ',')+'}; internal const string UninstallerHash="'+$InstallerHash+'";}'
  [IO.File]::WriteAllText("$Work\Expected.cs",$Cs,[Text.Encoding]::ASCII)
}
$Base=@("/nologo","/codepage:65001","/optimize+","/platform:x64","/r:System.Windows.Forms.dll","/r:System.Drawing.dll","/r:Microsoft.CSharp.dll","/win32icon:$Root\packaging\icon.ico","/win32manifest:$Root\packaging\installer.manifest")
Write-NoesisExpectedHashes ""
& $Compiler @Base /target:winexe /define:REMOVE "/out:$Work\Uninstall.exe" "$Root\packaging\Install.cs" "$Work\Expected.cs"
if($LASTEXITCODE -ne 0){throw "Uninstaller build failed"}
Write-NoesisExpectedHashes (Get-FileHash -LiteralPath "$Work\Uninstall.exe" -Algorithm SHA256).Hash.ToLowerInvariant()
$Resources+="/resource:$Work\Uninstall.exe,Uninstall.exe"
& $Compiler @Base @Resources /target:exe /define:TEST "/out:$Work\TestSetup.exe" "$Root\packaging\Install.cs" "$Work\Expected.cs"
if($LASTEXITCODE -ne 0){throw "Setup test build failed"}
& "$Work\TestSetup.exe"
if($LASTEXITCODE -ne 0){throw "Setup files test failed"}
& $Compiler @Base @Resources /target:winexe "/out:$Stage\Noesis-0.10.0-Windows-x64-Setup.exe" "$Root\packaging\Install.cs" "$Work\Expected.cs"
if($LASTEXITCODE -ne 0){throw "Installer build failed"}

