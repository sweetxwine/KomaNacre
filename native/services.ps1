$script:readerPrefs = @{ zoom = 100; size = 'original'; direction = 'ltr'; discardIdle = $false; discardOnSwitch = $true }
$script:readerPrefsScript = [System.IO.File]::ReadAllText((Join-Path $pageScripts 'preferences.js'))
$script:backupDir = Join-Path $root 'KomaNacre Backups'
$script:feedJobs = @()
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
        Write-FileSafely (Join-Path $script:backupDir $name) $json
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
    Send-App 'feed-results' @{ results = @($results) }
})
$form.Add_FormClosed({ $script:notificationIcon.Dispose(); $script:feedClient.Dispose() })
# Looks for daily backups in this folder and in the folders beside it, newest first.
function Find-Workspaces {
    $script:foundWorkspaces = @()
    $parent = Split-Path $root -Parent
    $folders = @($root)
    if ($parent) {
        $folders += $parent
        $folders += @(Get-ChildItem -LiteralPath $parent -Directory -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
    }
    $items = @()
    foreach ($folder in ($folders | Select-Object -Unique)) {
        $backups = Join-Path $folder 'KomaNacre Backups'
        if (!(Test-Path -LiteralPath $backups)) { continue }
        $file = Get-ChildItem -LiteralPath $backups -Filter 'KomaNacre-*.json' -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
        if (!$file) { continue }
        try {
            $text = [System.IO.File]::ReadAllText($file.FullName)
            $backup = $text | ConvertFrom-Json
            if ($backup.version -ne 1 -or !$backup.workspace) { continue }
            $items += @{
                folder = [string](Split-Path $folder -Leaf)
                date = ([DateTimeOffset]$file.LastWriteTimeUtc).ToUnixTimeMilliseconds()
                titles = @($backup.workspace.titles).Count
                text = $text
            }
        } catch { }
    }
    $script:foundWorkspaces = @($items | Sort-Object { $_.date } -Descending | Select-Object -First 12)
    $summary = @($script:foundWorkspaces | ForEach-Object { @{ folder = $_.folder; date = $_.date; titles = $_.titles } })
    Send-App 'workspaces' @{ items = $summary }
}
function Send-Workspace($index) {
    if ($index -lt 0 -or $index -ge $script:foundWorkspaces.Count) { return }
    $found = $script:foundWorkspaces[$index]
    $folder = ConvertTo-Json -InputObject ([string]$found.folder) -Compress
    Send-AppJson ('{"type":"workspace-data","folder":' + $folder + ',"backup":' + $found.text + '}')
}
