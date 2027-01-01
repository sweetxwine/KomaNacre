# Reader tabs: creating, selecting, closing and wiring up the page in each one.
$script:readerContext = @{}
$script:currentUrl = ''
$script:readerTabs = New-Object System.Collections.ArrayList
$script:activeTab = $null
$script:firstView = $view
$script:pendingTabs = New-Object System.Collections.ArrayList
$script:restoreScript = [System.IO.File]::ReadAllText((Join-Path $pageScripts 'restore-position.js'))
$script:fullscreenKeys = "if (!window.__komaKeys) { window.__komaKeys = true; window.addEventListener('keydown', e => { if (e.key === 'F11' || e.key === 'Escape') { if (e.key === 'F11') e.preventDefault(); window.chrome.webview.postMessage(JSON.stringify({action: e.key === 'F11' ? 'toggle-fullscreen' : 'exit-fullscreen'})); } }); }"

function Find-ReaderTab($core) {
    foreach ($tab in $script:readerTabs) {
        if ($tab.control -and $tab.control.CoreWebView2 -eq $core) { return $tab }
    }
    return $null
}
function Set-ReaderTabLabel($tab, $label) {
    $text = ([string]$label).Trim()
    if (!$text) { $text = 'Reader' }
    $tab.label = $text.Substring(0, [Math]::Min(80, $text.Length))
    $tab.button.Text = $tab.label
    $toolTip.SetToolTip($tab.button, $tab.label)
}
function Add-DeferredReaderTab($url, $context, $label) {
    $button = New-Object System.Windows.Forms.Button
    $button.Width = 172
    $button.Height = 32
    $button.UseMnemonic = $false
    $button.AutoEllipsis = $true
    Set-ReaderButtonStyle $button
    $button.TextAlign = 'MiddleLeft'
    $tabBar.Controls.Add($button)
    $tab = @{ control = $null; button = $button; context = $context; url = $url; label = ''; ready = $false; lazy = $true }
    Set-ReaderTabLabel $tab $label
    $button.Tag = $tab
    $button.Add_Click({ param($sender, $eventArgs) if ($sender.Tag) { Select-ReaderTab $sender.Tag } })
    $button.Add_MouseUp({
        param($sender, $eventArgs)
        if ($eventArgs.Button -eq [System.Windows.Forms.MouseButtons]::Middle -and $sender.Tag) { Close-ReaderTab $sender.Tag }
    })
    $null = $script:readerTabs.Add($tab)
    return $tab
}
function Select-ReaderTab($tab, $load = $true) {
    if (!$tab) { return }
    if ($script:activeTab -ne $tab -and $script:readerShowing) {
        Start-SessionCapture
        Queue-ReaderRelease $script:activeTab
    }
    $tab.releasePending = $false
    if ($load -and $tab.lazy) {
        if (Test-PendingReaderRelease) { $releaseTimer.Start() }
        else { Initialize-ReaderTab $tab }
    }
    foreach ($item in $script:readerTabs) {
        if ($item.control) { $item.control.Visible = ($item -eq $tab) }
        $item.button.BackColor = if ($item -eq $tab) { $accent } else { $line }
        $item.button.ForeColor = if ($item -eq $tab) { $ink } else { $textColor }
    }
    $script:activeTab = $tab
    $script:view = $tab.control
    $script:readerContext = $tab.context
    $script:currentUrl = $tab.url
    $address.Text = $tab.url
    Update-OfflineButton
    if ($script:readerShowing) { Resume-ReaderTab $tab }
}
function Close-ReaderTab($tab) {
    if (!$tab) { return }
    if ($script:offlineJob -and $script:offlineJob.tab -eq $tab) { Stop-OfflineSave 'Saving stopped because the tab was closed.' }
    if ($script:tabScan -and $script:tabScan.tab -eq $tab) { Stop-TabScan '' }
    if ($script:pendingTabs.Contains($tab)) { $script:pendingTabs.Remove($tab) }
    $index = $script:readerTabs.IndexOf($tab)
    $wasActive = ($tab -eq $script:activeTab)
    $tab.button.Tag = $null
    $tab.button.Dispose()
    if ($tab.control) { $tab.control.Dispose() }
    $script:readerTabs.Remove($tab)
    if (!$wasActive) { return }
    $script:activeTab = $null
    $script:view = $null
    if ($script:readerTabs.Count -gt 0) {
        Select-ReaderTab ($script:readerTabs[[Math]::Min($index, $script:readerTabs.Count - 1)])
    } else {
        $script:currentUrl = ''
        Set-ReaderWorkspaceVisible $false
    }
}
function Switch-ReaderTab($delta) {
    $count = $script:readerTabs.Count
    if (!$count) { return }
    $index = $script:readerTabs.IndexOf($script:activeTab)
    Select-ReaderTab ($script:readerTabs[(($index + $delta + $count) % $count)])
}
function Open-ReaderTab($url, $context, $label) {
    foreach ($item in $script:readerTabs) {
        if ($item.url -eq $url) {
            if ($context.title) { $item.context = $context }
            Select-ReaderTab $item
            return
        }
    }
    $tab = Add-DeferredReaderTab $url $context $label
    Select-ReaderTab $tab
}
function Register-ReaderEvents($control) {
    $control.CoreWebView2.add_NavigationCompleted({
        param($sender, $eventArgs)
        $null = Invoke-PageScript $sender $script:fullscreenKeys
        if ($sender.Source -eq 'about:blank' -or !$eventArgs.IsSuccess) { return }
        $tab = Find-ReaderTab $sender
        if (!$tab) { return }
        Apply-ReaderPreferences $tab.control
        if ($tab.restorePosition) {
            $position = $tab.restorePosition | ConvertTo-Json -Depth 5 -Compress
            $null = Invoke-PageScript $sender "($($script:restoreScript))($position)"
            $tab.restorePosition = $null
        }
    })
    # Websites can post these messages too, so only harmless actions are accepted here.
    $control.CoreWebView2.add_WebMessageReceived({
        param($sender, $eventArgs)
        try {
            if (!$script:activeTab -or !$script:activeTab.control -or $script:activeTab.control.CoreWebView2 -ne $sender) { return }
            $message = $eventArgs.TryGetWebMessageAsString() | ConvertFrom-Json
            switch ($message.action) {
                'toggle-fullscreen' { Toggle-ReaderFullscreen }
                'exit-fullscreen' { if ($script:fullscreen) { Toggle-ReaderFullscreen } }
                'next-tab' { Switch-ReaderTab 1 }
                'previous-tab' { Switch-ReaderTab -1 }
                'save-reader' { $save.PerformClick() }
                'search-library' { Set-ReaderWorkspaceVisible $false; Send-App 'search-library' }
            }
        } catch { }
    })
    $control.CoreWebView2.add_DocumentTitleChanged({
        param($sender, $eventArgs)
        $tab = Find-ReaderTab $sender
        if ($tab -and $sender.DocumentTitle -and $sender.Source -ne 'about:blank') { Set-ReaderTabLabel $tab $sender.DocumentTitle }
    })
    $control.CoreWebView2.add_SourceChanged({
        param($sender, $eventArgs)
        $tab = Find-ReaderTab $sender
        if (!$tab -or $sender.Source -eq 'about:blank') { return }
        if ($tab.url -ne $sender.Source) { $tab.position = $null }
        $tab.url = $sender.Source
        if ($tab -eq $script:activeTab) {
            $script:currentUrl = $tab.url
            $address.Text = $tab.url
            Update-OfflineButton
        }
    })
    $control.CoreWebView2.add_NewWindowRequested({
        param($sender, $eventArgs)
        $eventArgs.Handled = $true
        # Windows that a page opens by itself, without a click, are almost always adverts.
        if (!$eventArgs.IsUserInitiated) { return }
        $uri = Get-WebAddress $eventArgs.Uri
        if ($uri) { Open-ReaderTab $uri.AbsoluteUri @{ site = $script:readerContext.site; title = '' } 'New page' }
    })
}
$tabTimer = New-Object System.Windows.Forms.Timer
$tabTimer.Interval = 150
$tabTimer.Add_Tick({
    foreach ($item in @($script:pendingTabs.ToArray())) {
        if (!$item.task.IsCompleted) { continue }
        $script:pendingTabs.Remove($item)
        if ($item.task.IsFaulted -or $item.task.IsCanceled) {
            if ($item.control) { $item.control.Dispose() }
            $item.control = $null
            $item.lazy = $true
            $item.button.Text = 'Retry reader'
            continue
        }
        if ($script:readerPrefs.discardOnSwitch -and (!$script:readerShowing -or $item -ne $script:activeTab)) {
            Release-ReaderControl $item
            continue
        }
        Register-ReaderEvents $item.control
        $item.ready = $true
        $item.control.CoreWebView2.Navigate($item.url)
    }
    if ($script:pendingTabs.Count -eq 0) { $tabTimer.Stop() }
})
$back.Add_Click({ if ($script:view -and $script:view.CoreWebView2 -and $script:view.CoreWebView2.CanGoBack) { $script:view.CoreWebView2.GoBack() } })
$forward.Add_Click({ if ($script:view -and $script:view.CoreWebView2 -and $script:view.CoreWebView2.CanGoForward) { $script:view.CoreWebView2.GoForward() } })
$reload.Add_Click({ if ($script:view -and $script:view.CoreWebView2) { $script:view.CoreWebView2.Reload() } })
$libraryButton.Add_Click({ Set-ReaderWorkspaceVisible $false })
$closeTab.Add_Click({ Close-ReaderTab $script:activeTab })
$go.Add_Click({
    $text = $address.Text.Trim()
    if ($text -and $text -notmatch '^[a-zA-Z][a-zA-Z0-9+.-]*:') { $text = 'https://' + $text }
    $uri = Get-WebAddress $text
    if (!$uri) { Show-ReaderStatus 'Enter a web address, such as https://www.webtoons.com.'; return }
    if ($script:view -and $script:view.CoreWebView2) { $script:view.CoreWebView2.Navigate($uri.AbsoluteUri) }
})
$address.Add_KeyDown({
    param($sender, $eventArgs)
    if ($eventArgs.KeyCode -eq 'Enter') { $go.PerformClick(); $eventArgs.SuppressKeyPress = $true }
})
