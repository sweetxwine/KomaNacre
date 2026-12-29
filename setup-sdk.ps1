$sdkRoot = Join-Path $PSScriptRoot 'webview2-sdk'
$coreDll = Join-Path $sdkRoot 'lib\net462\Microsoft.Web.WebView2.Core.dll'
if (!(Test-Path -LiteralPath $coreDll)) {
    $package = Join-Path $PSScriptRoot ('webview2-' + [Guid]::NewGuid().ToString('N') + '.nupkg')
    try {
        Invoke-WebRequest -UseBasicParsing -Uri 'https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/1.0.2903.40' -OutFile $package -ErrorAction Stop
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [System.IO.Compression.ZipFile]::ExtractToDirectory($package, $sdkRoot)
        if (!(Test-Path -LiteralPath $coreDll)) { throw 'WebView2 SDK files were not found in the package.' }
    } finally {
        if (Test-Path -LiteralPath $package) { Remove-Item -LiteralPath $package -Force }
    }
}
