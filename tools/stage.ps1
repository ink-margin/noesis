param([Parameter(Mandatory=$true)][string]$Bin,[Parameter(Mandatory=$true)][string]$Stage)
$ErrorActionPreference='Stop'
$Root=Split-Path -Parent $PSScriptRoot
[void](New-Item -ItemType Directory -Path $Stage -Force)
$Stage=(Resolve-Path -LiteralPath $Stage).Path
Copy-Item -LiteralPath (Join-Path $Bin 'noesis.exe') -Destination (Join-Path $Stage 'Noesis.exe')
Copy-Item -LiteralPath (Join-Path $Bin 'WebView2Loader.dll') -Destination $Stage
Copy-Item -LiteralPath "$Root\packaging\THIRD-PARTY-NOTICES.txt","$Root\packaging\README.txt" -Destination $Stage
& "$PSScriptRoot\build-setup.ps1" -Stage $Stage
Get-FileHash -LiteralPath "$Stage\Noesis.exe","$Stage\Noesis-0.10.0-Windows-x64-Setup.exe" | Format-List

