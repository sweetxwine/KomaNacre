$script:readerShowing = $false
$script:firstViewAssigned = $false
$script:webEnvironment = $null

function Add-DeferredReaderTab($url, $context, $label) {
    $button = New-Object System.Windows.Forms.Button
    $button.Text = if ($label) { ([string]$label).Substring(0, [Math]::Min(24, ([string]$label).Length)) } else { 'Reader' }
    $button.Width = 155
    $button.Height = 32
    Set-ReaderButtonStyle $button
    $tabBar.Controls.Add($button)
    $tab = @{ control = $null; button = $button; context = $context; url = $url; label = $label; ready = $false; lazy = $true }
    $button.Tag = $tab
    $button.Add_Click({ param($sender, $eventArgs) Select-ReaderTab $sender.Tag })
    $null = $script:readerTabs.Add($tab)
    return $tab
}
function Initialize-ReaderTab($tab) {
    if (!$tab.lazy) { return }
    if (!$script:firstViewAssigned -and !$script:firstView.IsDisposed) {
        $control = $script:firstView
        $script:firstViewAssigned = $true
    } else {
        $control = New-Object Microsoft.Web.WebView2.WinForms.WebView2
        $control.Dock = 'Fill'
        $control.Visible = $false
        $panel.Controls.Add($control)
        $control.SendToBack()
    }
    $tab.control = $control
    $tab.lazy = $false
    if ($control.CoreWebView2) {
        Register-ReaderEvents $control
        $tab.ready = $true
        $control.CoreWebView2.Navigate($tab.url)
    } else {
        $tab.task = $control.EnsureCoreWebView2Async($script:webEnvironment)
        $null = $script:pendingTabs.Add($tab)
        $tabTimer.Start()
    }
}
function Resume-ReaderTab($tab) {
    if (!$tab -or !$tab.ready -or !$tab.control.CoreWebView2) { return }
    try {
        if ($tab.control.CoreWebView2.IsSuspended) { $tab.control.CoreWebView2.Resume() }
        if ($tab.suspendTask -and $tab.suspendTask.IsCompleted) { $tab.suspendTask = $null }
    } catch { }
}
function Release-ReaderControl($tab) {
    if (!$tab) { return }
    if ($tab.position) { $tab.restorePosition = $tab.position }
    if ($tab.control) {
        try { $tab.control.Dispose() } catch { }
    }
    $tab.control = $null
    $tab.ready = $false
    $tab.lazy = $true
    $tab.capture = $null
    $tab.task = $null
    $tab.suspendTask = $null
    $tab.releasePending = $false
    $tab.hiddenSince = $null
    if ($tab -eq $script:activeTab) { $script:view = $null }
}
function Queue-ReaderRelease($tab) {
    if (!$script:readerPrefs.discardOnSwitch -or !$tab -or !$tab.control -or !$tab.ready) { return }
    $tab.releasePending = $true
    $tab.releaseDeadline = [DateTime]::UtcNow.AddSeconds(6)
    $releaseTimer.Start()
}
function Test-PendingReaderRelease {
    foreach ($tab in $script:readerTabs) {
        if ($tab.releasePending) { return $true }
    }
    return $false
}
function Set-ReaderWorkspaceVisible($visible, $loadActive = $true) {
    if (!$visible -and $script:readerShowing) { Start-SessionCapture }
    if (!$visible -and $script:readerShowing) { Queue-ReaderRelease $script:activeTab }
    $script:readerShowing = $visible
    if ($visible) {
        if ($loadActive -and $script:activeTab) {
            $script:activeTab.releasePending = $false
            if ($script:activeTab.lazy) {
                if (Test-PendingReaderRelease) { $releaseTimer.Start() }
                else { Initialize-ReaderTab $script:activeTab }
            }
            Resume-ReaderTab $script:activeTab
            $script:view = $script:activeTab.control
            if ($script:view) { $script:view.Visible = $true }
        }
        $panel.Visible = $true
        $panel.BringToFront()
    } else {
        $panel.Visible = $false
        $main.BringToFront()
    }
    try {
        if ($main.CoreWebView2) {
            $level = if ($visible) { 'Low' } else { 'Normal' }
            $main.CoreWebView2.MemoryUsageTargetLevel = [Microsoft.Web.WebView2.Core.CoreWebView2MemoryUsageTargetLevel]::$level
        }
    } catch { }
}
$releaseTimer = New-Object System.Windows.Forms.Timer
$releaseTimer.Interval = 250
$releaseTimer.Add_Tick({
    Complete-SessionCapture
    $waiting = $false
    foreach ($tab in $script:readerTabs) {
        if (!$tab.releasePending) { continue }
        if ($script:readerShowing -and $tab -eq $script:activeTab) {
            $tab.releasePending = $false
            continue
        }
        $metadataBusy = $script:metadataTask -and !$script:metadataTask.IsCompleted
        if (($tab.capture -or $metadataBusy) -and [DateTime]::UtcNow -lt $tab.releaseDeadline) {
            $waiting = $true
            continue
        }
        Release-ReaderControl $tab
    }
    if (!$waiting -and $script:readerShowing -and $script:activeTab -and $script:activeTab.lazy) {
        Initialize-ReaderTab $script:activeTab
        $script:view = $script:activeTab.control
        if ($script:view) { $script:view.Visible = $true }
    }
    if (!$waiting) { $releaseTimer.Stop() }
})
function Show-ReaderMemoryReport {
    try {
        $infos = @($script:webEnvironment.GetProcessInfos())
        $privateBytes = 0L
        $details = @()
        foreach ($info in $infos) {
            $process = Get-Process -Id $info.ProcessId -ErrorAction SilentlyContinue
            if ($process) {
                $privateBytes += $process.PrivateMemorySize64
                $details += @{ kind = [string]$info.Kind; bytes = $process.PrivateMemorySize64 }
            }
        }
        $loaded = @($script:readerTabs | Where-Object { $_.control -and $_.ready }).Count
        $paused = @($script:readerTabs | Where-Object {
            $_.control -and $_.ready -and $_.control.CoreWebView2 -and $_.control.CoreWebView2.IsSuspended
        }).Count
        $unloaded = @($script:readerTabs | Where-Object { $_.lazy }).Count
        $mb = [Math]::Round($privateBytes / 1MB)
        $gpuBytes = 0L
        foreach ($detail in $details) { if ($detail.kind -eq 'Gpu') { $gpuBytes += $detail.bytes } }
        $gpuMb = [Math]::Round($gpuBytes / 1MB)
        $mode = if ($script:softwareRendering) { 'Software rendering test' } else { 'Hardware acceleration' }
        $report = "Mode: $mode`nWebView2 private memory: $mb MB`nGPU process private memory: $gpuMb MB`nWebView2 processes: $($infos.Count)`nLoaded readers: $loaded`nSuspended readers: $paused`nUnloaded readers: $unloaded`n`nPrivate memory is system RAM, not dedicated GPU memory. It differs from Task Manager's working set."
        $largest = @($details | Sort-Object { $_.bytes } -Descending | Select-Object -First 5 | ForEach-Object {
            "$($_.kind): $([Math]::Round($_.bytes / 1MB)) MB"
        })
        if ($largest.Count) { $report += "`n`nLargest processes`n" + ($largest -join "`n") }
        [System.Windows.Forms.MessageBox]::Show($report, 'KomaNacre memory report') | Out-Null
    } catch {
        [System.Windows.Forms.MessageBox]::Show('Memory information is unavailable on this WebView2 runtime.', 'KomaNacre') | Out-Null
    }
}
$suspendTimer = New-Object System.Windows.Forms.Timer
$suspendTimer.Interval = 5000
$suspendTimer.Add_Tick({
    $now = [DateTime]::UtcNow
    foreach ($tab in $script:readerTabs) {
        if (!$tab.ready -or !$tab.control -or !$tab.control.CoreWebView2) { continue }
        $isActive = $script:readerShowing -and $tab -eq $script:activeTab
        if ($isActive) {
            $tab.hiddenSince = $null
            Resume-ReaderTab $tab
            continue
        }
        if ($script:readerPrefs.discardOnSwitch) {
            if (!$tab.releasePending) { Queue-ReaderRelease $tab }
            continue
        }
        if (!$tab.hiddenSince) { $tab.hiddenSince = $now; continue }
        if ($tab.capture -or ($now - $tab.hiddenSince).TotalSeconds -lt 30) { continue }
        try {
            $core = $tab.control.CoreWebView2
            if ($script:readerPrefs.discardIdle -and ($now - $tab.hiddenSince).TotalSeconds -ge 300 -and
                !$tab.control.Visible -and (!$tab.suspendTask -or $tab.suspendTask.IsCompleted)) {
                $tab.restorePosition = $tab.position
                $tab.control.Dispose()
                $tab.control = $null
                $tab.ready = $false
                $tab.lazy = $true
                $tab.suspendTask = $null
                continue
            }
            if (!$core.IsSuspended -and !$tab.control.Visible -and !$tab.suspendTask -and
                (!$tab.lastSuspendAttempt -or ($now - $tab.lastSuspendAttempt).TotalSeconds -ge 60)) {
                $tab.lastSuspendAttempt = $now
                $tab.suspendTask = $core.TrySuspendAsync()
            }
            if ($tab.suspendTask -and $tab.suspendTask.IsCompleted) { $tab.suspendTask = $null }
        } catch { $tab.suspendTask = $null }
    }
})
