Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$root = $PSScriptRoot
. (Join-Path $root 'setup-sdk.ps1')
. (Join-Path $root 'native-style.ps1')
$sdk = Join-Path $root 'webview2-sdk'
$arch = if ([Environment]::Is64BitProcess) { 'win-x64' } else { 'win-x86' }
$env:PATH = (Join-Path $sdk "runtimes\$arch\native") + ';' + $env:PATH
Add-Type -Path (Join-Path $sdk 'lib\net462\Microsoft.Web.WebView2.Core.dll')
Add-Type -Path (Join-Path $sdk 'lib\net462\Microsoft.Web.WebView2.WinForms.dll')

$form = New-Object System.Windows.Forms.Form
$form.Text = 'KomaNacre'
$form.Width = 1280
$form.Height = 850
$form.StartPosition = 'CenterScreen'
$form.BackColor = $ink
$form.MinimumSize = New-Object System.Drawing.Size(760,500)
$form.Font = New-Object System.Drawing.Font('Segoe UI',10)
$main = New-Object Microsoft.Web.WebView2.WinForms.WebView2
$main.Dock = 'Fill'
$form.Controls.Add($main)
$panel = New-Object System.Windows.Forms.Panel
$panel.Dock = 'Fill'
$panel.Visible = $false
$form.Controls.Add($panel)
$bar = New-Object System.Windows.Forms.FlowLayoutPanel
$bar.Dock = 'Top'
$bar.Height = 55
$bar.WrapContents = $false
$bar.BackColor = $ink
$bar.Padding = New-Object System.Windows.Forms.Padding(10,5,10,4)
$panel.Controls.Add($bar)
$view = New-Object Microsoft.Web.WebView2.WinForms.WebView2
$view.Dock = 'Fill'
$panel.Controls.Add($view)
$view.BringToFront()
$tabBar = New-Object System.Windows.Forms.FlowLayoutPanel
$tabBar.Dock = 'Top'
$tabBar.Height = 48
$tabBar.WrapContents = $false
$tabBar.AutoScroll = $true
$tabBar.BackColor = $surface
$tabBar.Padding = New-Object System.Windows.Forms.Padding(10,3,6,3)
$tabBrand = New-Object System.Windows.Forms.Label
$tabBrand.Text = 'KomaNacre'
$tabBrand.ForeColor = $accent
$tabBrand.Font = New-Object System.Drawing.Font('Segoe UI Semibold',11)
$tabBrand.TextAlign = 'MiddleLeft'
$tabBrand.Width = 108
$tabBrand.Height = 32
$tabBar.Controls.Add($tabBrand)
$panel.Controls.Add($tabBar)
$tabBar.BringToFront()
$bar.BringToFront()
function Add-ReaderButton($label, $width) {
    $button = New-Object System.Windows.Forms.Button
    $button.Text = $label
    $button.Width = $width
    $button.Height = 34
    Set-ReaderButtonStyle $button ($label -eq 'Save page')
    $bar.Controls.Add($button)
    return $button
}
$back = Add-ReaderButton 'Back' 70
$forward = Add-ReaderButton 'Forward' 86
$libraryButton = Add-ReaderButton 'Library' 76
$address = New-Object System.Windows.Forms.TextBox
$address.Width = 420
$address.BackColor = $surface
$address.ForeColor = $textColor
$address.Font = New-Object System.Drawing.Font('Segoe UI',11)
$address.Margin = New-Object System.Windows.Forms.Padding(12,8,8,0)
$bar.Controls.Add($address)
$address.BorderStyle = 'FixedSingle'
Set-RoundedControl $address 7
$bar.Add_SizeChanged({
    $address.Width = [Math]::Max(100, [Math]::Min(560, $bar.ClientSize.Width - 535))
})
$go = Add-ReaderButton 'Go' 40
$save = Add-ReaderButton 'Save page' 85
$closeTab = Add-ReaderButton 'Close tab' 75
$fullButton = Add-ReaderButton 'Full screen' 95
$script:readerContext = @{}
$script:currentUrl = ''
$script:readerTabs = New-Object System.Collections.ArrayList
$script:activeTab = $null
$script:firstView = $view
$script:pendingTabs = New-Object System.Collections.ArrayList
function Select-ReaderTab($tab) {
    if (!$tab) { return }
    foreach ($item in $script:readerTabs) {
        $item.control.Visible = ($item -eq $tab)
        $item.button.BackColor = if ($item -eq $tab) { $accent } else { $line }
        $item.button.ForeColor = if ($item -eq $tab) { $ink } else { $textColor }
    }
    $script:activeTab = $tab
    $script:view = $tab.control
    $script:readerContext = $tab.context
    $script:currentUrl = $tab.url
    $address.Text = $tab.url
}
function Register-ReaderEvents($control) {
    $control.CoreWebView2.add_NavigationCompleted({
        param($sender, $eventArgs)
        $keys = "if (!window.__komaKeys) { window.__komaKeys = true; window.addEventListener('keydown', e => { if (e.key === 'F11' || e.key === 'Escape') { if(e.key === 'F11') e.preventDefault(); window.chrome.webview.postMessage(JSON.stringify({action: e.key === 'F11' ? 'toggle-fullscreen' : 'exit-fullscreen'})); } }); }"
        $null = $sender.ExecuteScriptAsync($keys)
        if ($sender.Source -eq 'about:blank' -or !$eventArgs.IsSuccess) { return }
        foreach ($tab in $script:readerTabs) {
            if ($tab.control.CoreWebView2 -eq $sender) { Apply-ReaderPreferences $tab.control; break }
        }
        foreach ($item in $script:readerTabs) {
            if ($item.control.CoreWebView2 -eq $sender -and $item.restorePosition) {
                $position = $item.restorePosition | ConvertTo-Json -Depth 5 -Compress
                $restore = [System.IO.File]::ReadAllText((Join-Path $root 'restore-position.js'))
                $null = $sender.ExecuteScriptAsync("($restore)($position)")
                $item.restorePosition = $null
                break
            }
        }
    })
    $control.CoreWebView2.add_WebMessageReceived({
        param($sender, $eventArgs)
        try {
            $message = $eventArgs.TryGetWebMessageAsString() | ConvertFrom-Json
            if ($message.action -eq 'toggle-fullscreen') { Toggle-ReaderFullscreen }
            if ($message.action -eq 'exit-fullscreen' -and $script:fullscreen) { Toggle-ReaderFullscreen }
            if ($message.action -eq 'next-tab') { Switch-ReaderTab 1 }
            if ($message.action -eq 'previous-tab') { Switch-ReaderTab -1 }
            if ($message.action -eq 'save-reader') { $save.PerformClick() }
            if ($message.action -eq 'search-library') {
                $panel.Visible = $false
                $main.BringToFront()
                $null = $main.CoreWebView2.ExecuteScriptAsync("navigate('library');document.querySelector('[data-input=search]')?.focus()")
            }
        } catch { }
    })
    $control.CoreWebView2.add_SourceChanged({
        param($sender, $eventArgs)
        foreach ($item in $script:readerTabs) {
            if ($item.control.CoreWebView2 -eq $sender) {
                if ($item.url -ne $sender.Source) { $item.position = $null }
                $item.url = $sender.Source
                if ($item -eq $script:activeTab) {
                    $script:currentUrl = $item.url
                    $address.Text = $item.url
                }
                break
            }
        }
    })
    $control.CoreWebView2.add_NewWindowRequested({
        param($sender, $eventArgs)
        $eventArgs.Handled = $true
        $uri = $null
        if ([Uri]::TryCreate($eventArgs.Uri, [UriKind]::Absolute, [ref]$uri) -and $uri.Scheme -in @('https','http')) {
            Open-ReaderTab $uri.AbsoluteUri @{ site = $script:readerContext.site; title = '' } 'New page'
        }
    })
}
function Open-ReaderTab($url, $context, $label) {
    foreach ($item in $script:readerTabs) {
        if ($item.url -eq $url) {
            if ($context.title) { $item.context = $context }
            Select-ReaderTab $item
            return
        }
    }
    if (!$script:activeTab -and $script:readerTabs.Count -eq 0 -and !$script:firstView.IsDisposed) {
        $control = $script:firstView
    } else {
        $control = New-Object Microsoft.Web.WebView2.WinForms.WebView2
        $control.Dock = 'Fill'
        $control.Visible = $false
        $panel.Controls.Add($control)
        $control.SendToBack()
    }
    $button = New-Object System.Windows.Forms.Button
    $button.Text = if ($label) { ([string]$label).Substring(0, [Math]::Min(24, ([string]$label).Length)) } else { 'Reader' }
    $button.Width = 155
    $button.Height = 32
    Set-ReaderButtonStyle $button
    $tabBar.Controls.Add($button)
    $tab = @{ control = $control; button = $button; context = $context; url = $url; label = $label; ready = $false }
    $button.Tag = $tab
    $button.Add_Click({ param($sender, $eventArgs) Select-ReaderTab $sender.Tag })
    $null = $script:readerTabs.Add($tab)
    Select-ReaderTab $tab
    if ($control.CoreWebView2) {
        Register-ReaderEvents $control
        $tab.ready = $true
        $control.CoreWebView2.Navigate($url)
    } else {
        $tab.task = $control.EnsureCoreWebView2Async($null)
        $null = $script:pendingTabs.Add($tab)
        $tabTimer.Start()
    }
}
$tabTimer = New-Object System.Windows.Forms.Timer
$tabTimer.Interval = 150
$tabTimer.Add_Tick({
    foreach ($item in @($script:pendingTabs.ToArray())) {
        if (!$item.task.IsCompleted) { continue }
        $script:pendingTabs.Remove($item)
        if ($item.task.IsFaulted) { continue }
        Register-ReaderEvents $item.control
        $item.ready = $true
        $item.control.CoreWebView2.Navigate($item.url)
    }
    if ($script:pendingTabs.Count -eq 0) { $tabTimer.Stop() }
})
$closeTab.Add_Click({
    $tab = $script:activeTab
    if (!$tab -or !$tab.ready) { return }
    $tab.button.Dispose()
    $tab.control.Dispose()
    $script:readerTabs.Remove($tab)
    $script:activeTab = $null
    if ($script:readerTabs.Count -gt 0) {
        Select-ReaderTab ($script:readerTabs[$script:readerTabs.Count - 1])
    } else {
        $panel.Visible = $false
        $main.BringToFront()
    }
})
$metadataScript = [System.IO.File]::ReadAllText((Join-Path $root 'page-metadata.js'))
$script:metadataTask = $null
$script:saveContext = $null
$metadataTimer = New-Object System.Windows.Forms.Timer
$metadataTimer.Interval = 100
$metadataTimer.Add_Tick({
    if (!$script:metadataTask) { $metadataTimer.Stop(); return }
    if (!$script:metadataTask.IsCompleted -and [DateTime]::UtcNow -lt $script:metadataDeadline) { return }
    $metadataTimer.Stop()
    $metadata = $null
    try {
        if ($script:metadataTask.IsCompleted -and !$script:metadataTask.IsFaulted -and !$script:metadataTask.IsCanceled) {
            $metadata = $script:metadataTask.Result | ConvertFrom-Json
        }
    } catch { }
    $payload = @{
        url = $script:saveContext.url
        site = $script:saveContext.site
        title = $script:saveContext.title
        metadata = $metadata
    } | ConvertTo-Json -Depth 5 -Compress
    $save.Enabled = $true
    $panel.Visible = $false
    $main.BringToFront()
    $null = $main.CoreWebView2.ExecuteScriptAsync("window.desktopSavePage($payload)")
})
$back.Add_Click({ if ($view.CoreWebView2 -and $view.CoreWebView2.CanGoBack) { $view.CoreWebView2.GoBack() } })
$forward.Add_Click({ if ($view.CoreWebView2 -and $view.CoreWebView2.CanGoForward) { $view.CoreWebView2.GoForward() } })
$libraryButton.Add_Click({ $panel.Visible = $false; $main.BringToFront() })
$go.Add_Click({
    $uri = $null
    if ([Uri]::TryCreate($address.Text, [UriKind]::Absolute, [ref]$uri) -and $uri.Scheme -in @('https','http')) {
        $view.CoreWebView2.Navigate($uri.AbsoluteUri)
    }
})
$address.Add_KeyDown({ if ($_.KeyCode -eq 'Enter') { $go.PerformClick(); $_.SuppressKeyPress = $true } })
$save.Add_Click({
    if (!$script:currentUrl) { return }
    $script:saveContext = @{ url = $script:currentUrl; site = $script:readerContext.site; title = $script:readerContext.title }
    $save.Enabled = $false
    try {
        $script:metadataDeadline = [DateTime]::UtcNow.AddSeconds(5)
        $script:metadataTask = $view.CoreWebView2.ExecuteScriptAsync($metadataScript)
        $metadataTimer.Start()
    } catch {
        $script:metadataTask = $null
        $save.Enabled = $true
        $payload = $script:saveContext | ConvertTo-Json -Compress
        $panel.Visible = $false
        $main.BringToFront()
        $null = $main.CoreWebView2.ExecuteScriptAsync("window.desktopSavePage($payload)")
    }
})
. (Join-Path $root 'native-session.ps1')
. (Join-Path $root 'native-theme.ps1')
. (Join-Path $root 'native-extras.ps1')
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
$userData = Join-Path $root '.mangahaven-data'
$env:WEBVIEW2_USER_DATA_FOLDER = $userData
$mainTask = $main.EnsureCoreWebView2Async($null)
$viewTask = $view.EnsureCoreWebView2Async($null)
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 150
$timer.Add_Tick({
    if (!$mainTask.IsCompleted -or !$viewTask.IsCompleted) { return }
    $timer.Stop()
    if ($mainTask.IsFaulted -or $viewTask.IsFaulted) {
        [System.Windows.Forms.MessageBox]::Show('Microsoft Edge WebView2 Runtime is required to open MangaHaven.')
        $form.Close()
        return
    }
    $main.CoreWebView2.add_WebMessageReceived({
        try {
            $message = $_.TryGetWebMessageAsString() | ConvertFrom-Json
            if (Handle-ExtraMessage $message) { return }
            if ($message.action -eq 'set-theme') { Set-NativePalette $message.palette; return }
            if ($message.action -eq 'toggle-fullscreen') { Toggle-ReaderFullscreen; return }
            if ($message.action -eq 'exit-fullscreen' -and $script:fullscreen) { Toggle-ReaderFullscreen; return }
            if ($message.action -eq 'show-tabs') {
                if ($script:readerTabs.Count -gt 0) { $panel.Visible = $true; $panel.BringToFront() }
                else { [System.Windows.Forms.MessageBox]::Show('Open a website or library entry to create a reader tab.') | Out-Null }
                return
            }
            if ($message.action -ne 'open-reader') { return }
            $uri = $null
            if (![Uri]::TryCreate($message.url, [UriKind]::Absolute, [ref]$uri) -or $uri.Scheme -notin @('https','http')) { return }
            $panel.Visible = $true
            $panel.BringToFront()
            Open-ReaderTab $uri.AbsoluteUri @{ site = $message.site; title = $message.title } $message.name
        } catch { }
    })
    $main.Source = New-Object Uri (Join-Path $root 'public\index.html')
    Restore-ReaderSession
    $sessionTimer.Start()
})
$timer.Start()
[System.Windows.Forms.Application]::Run($form)
