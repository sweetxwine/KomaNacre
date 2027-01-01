# Downloads Microsoft's WebView2 SDK on first launch and loads it.
$sdk = Join-Path $root 'webview2-sdk'
$coreDll = Join-Path $sdk 'lib\net462\Microsoft.Web.WebView2.Core.dll'
if (!(Test-Path -LiteralPath $coreDll)) {
    $token = [Guid]::NewGuid().ToString('N')
    $package = Join-Path $root "webview2-$token.nupkg"
    $unpacked = Join-Path $root "webview2-sdk-$token"
    try {
        [System.Net.ServicePointManager]::SecurityProtocol = [System.Net.ServicePointManager]::SecurityProtocol -bor [System.Net.SecurityProtocolType]::Tls12
        $ProgressPreference = 'SilentlyContinue'
        Invoke-WebRequest -UseBasicParsing -Uri 'https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/1.0.2903.40' -OutFile $package -ErrorAction Stop
        # Unpack beside the final folder first, so an interrupted launch can simply be tried again.
        [System.IO.Compression.ZipFile]::ExtractToDirectory($package, $unpacked)
        if (!(Test-Path -LiteralPath (Join-Path $unpacked 'lib\net462\Microsoft.Web.WebView2.Core.dll'))) { throw 'WebView2 SDK files were not found in the package.' }
        if (Test-Path -LiteralPath $sdk) { Remove-Item -LiteralPath $sdk -Recurse -Force }
        [System.IO.Directory]::Move($unpacked, $sdk)
    } catch {
        throw "The WebView2 SDK could not be downloaded. Check your internet connection and start KomaNacre again. $($_.Exception.Message)"
    } finally {
        foreach ($leftover in @($package, $unpacked)) {
            if (Test-Path -LiteralPath $leftover) { Remove-Item -LiteralPath $leftover -Recurse -Force }
        }
    }
}
$arch = if ([Environment]::Is64BitProcess) { 'win-x64' } else { 'win-x86' }
$env:PATH = (Join-Path $sdk "runtimes\$arch\native") + ';' + $env:PATH
Add-Type -Path $coreDll
Add-Type -Path (Join-Path $sdk 'lib\net462\Microsoft.Web.WebView2.WinForms.dll')
