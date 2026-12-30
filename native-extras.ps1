$script:readerPrefs = @{ zoom = 100; size = 'original'; direction = 'ltr'; discardIdle = $false; discardOnSwitch = $true }
$script:readerPrefsScript = [System.IO.File]::ReadAllText((Join-Path $root 'reader-preferences.js'))
$script:backupDir = Join-Path $root 'KomaNacre Backups'
$script:feedJobs = @()
Add-Type -AssemblyName System.Net.Http
$script:feedClient = New-Object System.Net.Http.HttpClient
$script:feedClient.Timeout = [TimeSpan]::FromSeconds(20)
$script:notificationIcon = New-Object System.Windows.Forms.NotifyIcon
$script:notificationIcon.Icon = [System.Drawing.SystemIcons]::Information
$script:notificationIcon.Text = 'KomaNacre'
$script:notificationIcon.Visible = $true
function Apply-ReaderPreferences($control) {
    if (!$control -or !$control.CoreWebView2) { return }
    try {
        $control.ZoomFactor = [double]$script:readerPrefs.zoom / 100
        $json = $script:readerPrefs | ConvertTo-Json -Compress
        $null = $control.CoreWebView2.ExecuteScriptAsync("($script:readerPrefsScript)($json)")
    } catch { }
}
function Save-AutomaticBackup($backup) {
    try {
        if ($backup.version -ne 1 -or !$backup.workspace) { return }
        [System.IO.Directory]::CreateDirectory($script:backupDir) | Out-Null
        $name = 'KomaNacre-' + (Get-Date -Format 'yyyy-MM-dd') + '.json'
        $json = $backup | ConvertTo-Json -Depth 30
        [System.IO.File]::WriteAllText((Join-Path $script:backupDir $name), $json)
    } catch { }
}
function Start-ChapterFeedCheck($feeds) {
    if ($script:feedJobs.Count -gt 0) { return }
    $jobs = @()
    foreach ($feed in $feeds) {
        $uri = $null
        if (![Uri]::TryCreate([string]$feed.url, [UriKind]::Absolute, [ref]$uri) -or $uri.Scheme -notin @('http','https')) { continue }
        try {
            $jobs += @{ url = $feed.url; task = $script:feedClient.GetStringAsync($uri) }
        } catch { }
    }
    $script:feedJobs = $jobs
    if ($jobs.Count) { $feedTimer.Start() }
}
$feedTimer = New-Object System.Windows.Forms.Timer
$feedTimer.Interval = 500
$feedTimer.Add_Tick({
    if (@($script:feedJobs | Where-Object { !$_.task.IsCompleted }).Count) { return }
    $feedTimer.Stop()
    $results = @()
    foreach ($job in $script:feedJobs) {
        $items = @()
        $failed = $false
        try {
            if ($job.task.IsFaulted -or $job.task.IsCanceled) { throw 'Feed unavailable' }
            $xml = [xml]$job.task.Result
            foreach ($entry in @($xml.SelectNodes("//*[local-name()='item' or local-name()='entry']") | Select-Object -First 30)) {
                $titleNode = $entry.SelectSingleNode("./*[local-name()='title']")
                $linkNode = $entry.SelectSingleNode("./*[local-name()='link' and (not(@rel) or @rel='alternate')]")
                $idNode = $entry.SelectSingleNode("./*[local-name()='guid' or local-name()='id']")
                $link = if ($linkNode -and $linkNode.Attributes['href']) { $linkNode.Attributes['href'].Value } elseif ($linkNode) { $linkNode.InnerText } else { '' }
                $id = if ($idNode) { $idNode.InnerText } else { $link }
                if ($id -and $link) { $items += @{ id = [string]$id; title = [string]$titleNode.InnerText; url = [string]$link } }
            }
        } catch { $failed = $true }
        $results += @{ url = $job.url; items = $items; error = $failed }
    }
    $script:feedJobs = @()
    $json = ConvertTo-Json -InputObject @($results) -Depth 8 -Compress
    $null = $main.CoreWebView2.ExecuteScriptAsync("window.komaFeedResults($json)")
})
$form.Add_FormClosed({ $script:notificationIcon.Dispose(); $script:feedClient.Dispose() })
function Switch-ReaderTab($delta) {
    $count = $script:readerTabs.Count
    if (!$count) { return }
    $index = $script:readerTabs.IndexOf($script:activeTab)
    Select-ReaderTab ($script:readerTabs[(($index + $delta + $count) % $count)])
}
function Handle-ExtraMessage($message) {
    switch ($message.action) {
        'memory-report' { Show-ReaderMemoryReport; return $true }
        'next-tab' {
            if ($script:readerTabs.Count) { Switch-ReaderTab 1; Set-ReaderWorkspaceVisible $true }
            return $true
        }
        'previous-tab' {
            if ($script:readerTabs.Count) { Switch-ReaderTab -1; Set-ReaderWorkspaceVisible $true }
            return $true
        }
        'reader-preferences' {
            $p = $message.preferences
            $script:readerPrefs = @{
                zoom = [Math]::Max(75, [Math]::Min(200, [int]$p.zoom))
                size = if ($p.size -in @('original','width','height')) { $p.size } else { 'original' }
                direction = if ($p.direction -in @('ltr','rtl','vertical')) { $p.direction } else { 'ltr' }
                discardIdle = [bool]$p.discardIdle
                discardOnSwitch = ($p.discardOnSwitch -ne $false)
            }
            foreach ($tab in $script:readerTabs) { Apply-ReaderPreferences $tab.control }
            return $true
        }
        'backup-workspace' { Save-AutomaticBackup $message.backup; return $true }
        'open-backups' {
            [System.IO.Directory]::CreateDirectory($script:backupDir) | Out-Null
            Start-Process -FilePath $script:backupDir
            return $true
        }
        'check-feeds' { Start-ChapterFeedCheck $message.feeds; return $true }
        'notify-chapters' {
            $script:notificationIcon.BalloonTipTitle = 'KomaNacre'
            $script:notificationIcon.BalloonTipText = "$($message.count) new chapter alerts are available."
            $script:notificationIcon.ShowBalloonTip(4000)
            return $true
        }
    }
    return $false
}
