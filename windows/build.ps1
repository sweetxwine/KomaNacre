# Builds the app and its installer into dist\. Needs the .NET SDK and Inno Setup 6.
param([string]$Output = (Join-Path (Split-Path $PSScriptRoot -Parent) 'dist'))
$ErrorActionPreference = 'Stop'
$version = (Get-Content (Join-Path $PSScriptRoot '..\package.json') -Raw | ConvertFrom-Json).version
$app = Join-Path $Output 'app'
if (Test-Path $app) { Remove-Item $app -Recurse -Force }
New-Item -ItemType Directory -Force $Output | Out-Null
dotnet publish (Join-Path $PSScriptRoot 'KomaNacre.csproj') -c Release -o $app
if ($LASTEXITCODE) { exit $LASTEXITCODE }
$webview = Join-Path $Output 'MicrosoftEdgeWebview2Setup.exe'
if (!(Test-Path $webview)) { Invoke-WebRequest -UseBasicParsing 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $webview }
if ((Get-AuthenticodeSignature $webview).Status -ne 'Valid') { throw 'The WebView2 installer is not signed by Microsoft.' }
$compiler = @("${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe", "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (!$compiler) { throw 'Install Inno Setup 6 from https://jrsoftware.org/isinfo.php first.' }
& $compiler /Qp "/DVersion=$version" "/DSource=$app" "/DOutput=$Output" "/DWebView=$webview" (Join-Path $PSScriptRoot 'installer.iss')
exit $LASTEXITCODE
