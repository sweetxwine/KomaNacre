# Starts WebView2, opens the library and restores the last session.
$fullButton.Add_Click({ Toggle-ReaderFullscreen })
$form.KeyPreview = $true
$form.Add_KeyDown({
    param($sender, $eventArgs)
    if ($eventArgs.KeyCode -eq 'F11') {
        Toggle-ReaderFullscreen
        $eventArgs.Handled = $true
        $eventArgs.SuppressKeyPress = $true
    } elseif ($eventArgs.KeyCode -eq 'Escape' -and $script:fullscreen) {
        Toggle-ReaderFullscreen
        $eventArgs.Handled = $true
    }
})
Initialize-OfflineChapters
$userData = Join-Path $root '.mangahaven-data'
$environmentOptions = [Microsoft.Web.WebView2.Core.CoreWebView2EnvironmentOptions]::new($null, $null, $null, $false, $null)
if ($script:softwareRendering) { $environmentOptions.AdditionalBrowserArguments = '--disable-gpu' }
$environmentTask = [Microsoft.Web.WebView2.Core.CoreWebView2Environment]::CreateAsync($null, $userData, $environmentOptions)
$script:mainTask = $null
function Stop-Startup {
    $timer.Stop()
    [System.Windows.Forms.MessageBox]::Show('Install the Microsoft Edge WebView2 Runtime, then start KomaNacre again.', 'KomaNacre') | Out-Null
    $script:allowClose = $true
    $form.Close()
}
function Open-Library {
    $core = $main.CoreWebView2
    $kind = [Microsoft.Web.WebView2.Core.CoreWebView2HostResourceAccessKind]
    # Only the library view can see these two addresses. Websites in reader tabs cannot.
    $core.SetVirtualHostNameToFolderMapping('app.komanacre.example', (Join-Path $root 'public'), $kind::DenyCors)
    $core.SetVirtualHostNameToFolderMapping('offline.komanacre.example', $script:offlineDir, $kind::DenyCors)
    $core.add_NavigationStarting({
        param($sender, $eventArgs)
        if (!$eventArgs.Uri.StartsWith("$appOrigin/", [StringComparison]::OrdinalIgnoreCase)) { $eventArgs.Cancel = $true }
    })
    $core.add_NewWindowRequested({ param($sender, $eventArgs) $eventArgs.Handled = $true })
    $core.add_WebMessageReceived({
        param($sender, $eventArgs)
        try {
            if (!$eventArgs.Source.StartsWith("$appOrigin/", [StringComparison]::OrdinalIgnoreCase)) { return }
            Handle-AppMessage ($eventArgs.TryGetWebMessageAsString() | ConvertFrom-Json)
        } catch { }
    })
    $core.Navigate("$appOrigin/index.html")
    Restore-ReaderSession
    $sessionTimer.Start()
    $suspendTimer.Start()
    Initialize-Queue
}
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 100
$timer.Add_Tick({
    if (!$script:webEnvironment) {
        if (!$environmentTask.IsCompleted) { return }
        if ($environmentTask.IsFaulted -or $environmentTask.IsCanceled) { Stop-Startup; return }
        $script:webEnvironment = $environmentTask.Result
        $script:mainTask = $main.EnsureCoreWebView2Async($script:webEnvironment)
        return
    }
    if (!$script:mainTask.IsCompleted) { return }
    if ($script:mainTask.IsFaulted -or $script:mainTask.IsCanceled) { Stop-Startup; return }
    $timer.Stop()
    Open-Library
})
$timer.Start()
