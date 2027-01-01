# KomaNacre: starts the Windows app. Each part lives in its own file under native\.
param([switch]$SoftwareRendering)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Net.Http
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root = $PSScriptRoot
$native = Join-Path $root 'native'
$pageScripts = Join-Path $root 'page'
$appOrigin = 'https://app.komanacre.example'
$requestedSoftwareRendering = if ($PSBoundParameters.ContainsKey('SoftwareRendering')) { [bool]$SoftwareRendering } else { $null }

try {
    $script:instanceLock = [System.IO.File]::Open((Join-Path $root 'graphics-instance.lock'), [System.IO.FileMode]::OpenOrCreate, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
} catch {
    [System.Windows.Forms.MessageBox]::Show('KomaNacre is already running from this folder.', 'KomaNacre') | Out-Null
    return
}

try {
    . (Join-Path $native 'files.ps1')
    . (Join-Path $native 'page-script.ps1')
    . (Join-Path $native 'sdk.ps1')
    . (Join-Path $native 'style.ps1')
    . (Join-Path $native 'window.ps1')
    . (Join-Path $native 'tabs.ps1')
    . (Join-Path $native 'bookmark.ps1')
    . (Join-Path $native 'session.ps1')
    . (Join-Path $native 'services.ps1')
    . (Join-Path $native 'performance.ps1')
    . (Join-Path $native 'offline.ps1')
    . (Join-Path $native 'queue.ps1')
    . (Join-Path $native 'bridge.ps1')
    . (Join-Path $native 'startup.ps1')
    [System.Windows.Forms.Application]::Run($form)
} catch {
    [System.Windows.Forms.MessageBox]::Show("KomaNacre could not start.`n`n$($_.Exception.Message)", 'KomaNacre') | Out-Null
    exit 1
} finally {
    if ($script:instanceLock) { $script:instanceLock.Dispose() }
}
