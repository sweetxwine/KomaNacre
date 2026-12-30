$script:sessionPath = Join-Path $root 'reader-session.json'
$script:positionScript = [System.IO.File]::ReadAllText((Join-Path $root 'page-position.js'))
$script:fullscreen = $false
$script:closingSession = $false
$script:allowClose = $false
$script:sessionTasks = @{}
function Toggle-ReaderFullscreen {
    if (!$script:fullscreen) {
        $script:oldBounds = $form.Bounds
        $script:oldState = $form.WindowState
        $form.WindowState = 'Normal'
        $form.FormBorderStyle = 'None'
        $form.Bounds = [System.Windows.Forms.Screen]::FromControl($form).Bounds
        $script:fullscreen = $true
        $fullButton.Text = 'Exit full'
    } else {
        $form.FormBorderStyle = 'Sizable'
        $form.WindowState = 'Normal'
        $form.Bounds = $script:oldBounds
        $form.WindowState = $script:oldState
        $script:fullscreen = $false
        $fullButton.Text = 'Full screen'
    }
}
function Start-SessionCapture {
    if (!$script:readerShowing -or !$script:activeTab) { return }
    foreach ($tab in @($script:activeTab)) {
        if (!$tab.ready -or !$tab.control.CoreWebView2 -or $tab.capture) { continue }
        try {
            if ($tab.control.CoreWebView2.IsSuspended) { continue }
            $tab.capture = $tab.control.CoreWebView2.ExecuteScriptAsync($script:positionScript)
            $tab.captureUrl = $tab.url
        } catch { }
    }
}
function Complete-SessionCapture {
    foreach ($tab in $script:readerTabs) {
        if (!$tab.capture -or !$tab.capture.IsCompleted) { continue }
        try {
            if (!$tab.capture.IsFaulted -and !$tab.capture.IsCanceled -and $tab.captureUrl -eq $tab.url) {
                $tab.position = $tab.capture.Result | ConvertFrom-Json
            }
        } catch { }
        $tab.capture = $null
    }
}
function Write-ReaderSession {
    try {
        $entries = @()
        $active = 0
        foreach ($tab in $script:readerTabs) {
            if ($tab -eq $script:activeTab) { $active = $entries.Count }
            $entries += @{ url = $tab.url; label = $tab.label; context = $tab.context; position = $tab.position }
        }
        $json = @{ tabs = $entries; active = $active; readerVisible = $script:readerShowing; fullscreen = $script:fullscreen } | ConvertTo-Json -Depth 8
        if ($json -ne $script:lastSessionJson) {
            [System.IO.File]::WriteAllText($script:sessionPath, $json)
            $script:lastSessionJson = $json
        }
    } catch { }
}
function Restore-ReaderSession {
    if (!(Test-Path -LiteralPath $script:sessionPath)) { return }
    try {
        $session = [System.IO.File]::ReadAllText($script:sessionPath) | ConvertFrom-Json
        if ($session.fullscreen) { Toggle-ReaderFullscreen }
        foreach ($entry in $session.tabs) {
            $uri = $null
            if (![Uri]::TryCreate([string]$entry.url, [UriKind]::Absolute, [ref]$uri) -or $uri.Scheme -notin @('http','https')) { continue }
            $tab = Add-DeferredReaderTab $uri.AbsoluteUri $entry.context $entry.label
            $tab.restorePosition = $entry.position
            $tab.position = $entry.position
        }
        if ($script:readerTabs.Count -gt 0) {
            $index = [Math]::Max(0, [Math]::Min([int]$session.active, $script:readerTabs.Count - 1))
            Select-ReaderTab ($script:readerTabs[$index]) $false
            if ($session.readerVisible) { Set-ReaderWorkspaceVisible $true }
        }
    } catch { }
}
$sessionTimer = New-Object System.Windows.Forms.Timer
$sessionTimer.Interval = 10000
$sessionTimer.Add_Tick({
    Complete-SessionCapture
    Write-ReaderSession
    Start-SessionCapture
})
$shutdownTimer = New-Object System.Windows.Forms.Timer
$shutdownTimer.Interval = 100
$shutdownTimer.Add_Tick({
    Complete-SessionCapture
    $pending = @($script:readerTabs | Where-Object { $_.capture -and !$_.capture.IsCompleted }).Count
    if ($pending -gt 0 -and [DateTime]::UtcNow -lt $script:closeDeadline) { return }
    $shutdownTimer.Stop()
    Write-ReaderSession
    $script:allowClose = $true
    $form.Close()
})
$form.Add_FormClosing({
    param($sender, $eventArgs)
    if ($script:allowClose) { return }
    $eventArgs.Cancel = $true
    if ($script:closingSession) { return }
    $script:closingSession = $true
    $sessionTimer.Stop()
    Complete-SessionCapture
    Start-SessionCapture
    $script:closeDeadline = [DateTime]::UtcNow.AddSeconds(2)
    $shutdownTimer.Start()
})
