# Saved chapters. Each one is a folder under offline\ holding its pages and a chapter.json.
#
# Saving works on a page that is open in a reader tab or in the download queue. page\collect-pages.js lists the chapter
# images the page shows, and the browser then hands over the copies it has already loaded
# (Page.getResourceContent). Nothing is requested from the website a second time, and pages that
# a site draws in a protected way are not available to it.
$script:offlineDir = Join-Path $root 'offline'
$script:collectScript = [System.IO.File]::ReadAllText((Join-Path $pageScripts 'collect-pages.js'))
$script:offlineJob = $null
$script:offlineIndex = @{}   # chapter id -> its chapter.json text
$script:offlineUrls = @{}    # page address -> chapter id
$script:offlineMaxPage = 60MB
$script:offlineMaxChapter = 2GB
[System.IO.Directory]::CreateDirectory($script:offlineDir) | Out-Null

function Get-ImageExtension([byte[]]$bytes) {
    if (!$bytes -or $bytes.Length -lt 16) { return '' }
    if ($bytes[0] -eq 0xFF -and $bytes[1] -eq 0xD8 -and $bytes[2] -eq 0xFF) { return 'jpg' }
    $head = [System.Text.Encoding]::ASCII.GetString($bytes, 0, 12)
    if ($bytes[0] -eq 0x89 -and $head.Substring(1,3) -ceq 'PNG') { return 'png' }
    if ($head.StartsWith('GIF8', [StringComparison]::Ordinal)) { return 'gif' }
    if ($head.StartsWith('RIFF', [StringComparison]::Ordinal) -and $head.EndsWith('WEBP', [StringComparison]::Ordinal)) { return 'webp' }
    if ($head.Substring(4,4) -ceq 'ftyp' -and $head.Substring(8,4) -cin @('avif','avis')) { return 'avif' }
    return ''
}
function Test-OfflineId($id) { return ([string]$id -cmatch '^[0-9a-f]{32}$') }
function Get-UnixTime { return [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }

function Read-OfflineChapter($id) {
    try {
        $text = [System.IO.File]::ReadAllText((Join-Path (Join-Path $script:offlineDir $id) 'chapter.json'))
        $chapter = $text | ConvertFrom-Json
        if ($chapter.id -cne $id) { return }
        $script:offlineIndex[$id] = $text
        if ($chapter.url) { $script:offlineUrls[[string]$chapter.url] = $id }
    } catch { }
}
function Initialize-OfflineChapters {
    foreach ($folder in @(Get-ChildItem -LiteralPath $script:offlineDir -Directory -ErrorAction SilentlyContinue)) {
        # A .partial folder is a save that was cut off when the app last closed.
        if ($folder.Name -cmatch '^\.partial-[0-9a-f]{32}$') { Remove-Item -LiteralPath $folder.FullName -Recurse -Force -ErrorAction SilentlyContinue }
        elseif (Test-OfflineId $folder.Name) { Read-OfflineChapter $folder.Name }
    }
}
function Send-OfflineChapters {
    Send-AppJson ('{"type":"offline-list","chapters":[' + (@($script:offlineIndex.Values) -join ',') + ']}')
}
function Remove-OfflineChapter($id) {
    if (!(Test-OfflineId $id)) { return }
    $folder = Join-Path $script:offlineDir $id
    if (Test-Path -LiteralPath $folder) { Remove-Item -LiteralPath $folder -Recurse -Force -ErrorAction Stop }
    $script:offlineIndex.Remove($id)
    foreach ($url in @($script:offlineUrls.Keys)) {
        if ($script:offlineUrls[$url] -ceq $id) { $script:offlineUrls.Remove($url) }
    }
    Update-OfflineButton
}
# Gives a finished .partial folder its final name, so a half-written chapter is never listed.
function Complete-OfflineFolder($id, $partial, $chapter) {
    Write-FileSafely (Join-Path $partial 'chapter.json') ($chapter | ConvertTo-Json -Depth 6 -Compress)
    [System.IO.Directory]::Move($partial, (Join-Path $script:offlineDir $id))
    Read-OfflineChapter $id
}

# --- Saving a chapter from a loaded page ---
# The Save offline button and the download queue (native\queue.ps1) share these steps. A job that
# belongs to the queue has an entry, and reports there instead of in the line under the page.
function New-SaveJob($core, $url) {
    $id = [Guid]::NewGuid().ToString('N')
    return @{
        id = $id; tab = $null; entry = $null; core = $core; url = [string]$url
        partial = (Join-Path $script:offlineDir ".partial-$id")
        state = 'collect'; task = (Invoke-PageScript $core $script:collectScript)
        deadline = [DateTime]::UtcNow.AddMinutes(4); frame = ''; result = $null
        index = 0; saved = (New-Object System.Collections.ArrayList); missing = 0; bytes = [long]0
    }
}
function Remove-JobFiles($job) {
    if ($job -and $job.partial -and (Test-Path -LiteralPath $job.partial)) { Remove-Item -LiteralPath $job.partial -Recurse -Force -ErrorAction SilentlyContinue }
}
function Show-JobStatus($job, $text) {
    if ($job.entry) { Set-QueueProgress $job.entry $text } else { Show-ReaderStatus $text $true }
}
function Stop-SaveJob($job, $text) {
    if ($job.entry) { Complete-QueueEntry $job $text } else { Stop-OfflineSave $text }
}
function Request-OfflinePage($job) {
    $request = @{ frameId = $job.frame; url = [string]$job.result.pages[$job.index].url } | ConvertTo-Json -Compress
    $job.task = $job.core.CallDevToolsProtocolMethodAsync('Page.getResourceContent', $request)
}
function Save-OfflinePage($job) {
    $page = $job.result.pages[$job.index]
    $stored = $false
    if (!$job.task.IsFaulted -and !$job.task.IsCanceled) {
        # The reply can be tens of megabytes, which ConvertFrom-Json refuses, so the one
        # base64 field is cut out directly.
        $reply = $job.task.Result
        $key = '"content":"'
        $start = $reply.IndexOf($key, [StringComparison]::Ordinal)
        if ($start -ge 0 -and $reply.Contains('"base64Encoded":true')) {
            $start += $key.Length
            $end = $reply.IndexOf('"', $start, [StringComparison]::Ordinal)
            if ($end -gt $start -and ($end - $start) -le ($script:offlineMaxPage * 4 / 3 + 8)) {
                $data = $null
                try { $data = [Convert]::FromBase64String($reply.Substring($start, $end - $start).Replace('\/','/')) } catch { }
                $extension = Get-ImageExtension $data
                if ($extension) {
                    if (($job.bytes + $data.Length) -gt $script:offlineMaxChapter) { throw 'This chapter is larger than 2 GB.' }
                    $name = ('{0:D3}.{1}' -f ($job.saved.Count + 1), $extension)
                    [System.IO.File]::WriteAllBytes((Join-Path $job.partial $name), $data)
                    $null = $job.saved.Add(@{ file = $name; width = [int]$page.width; height = [int]$page.height })
                    $job.bytes += $data.Length
                    $stored = $true
                }
            }
        }
    }
    if (!$stored) { $job.missing++ }
    $job.index++
}
# Writes chapter.json and puts the chapter in the library, in place of an earlier copy.
function Save-OfflineRecord($job) {
    $entry = $job.entry
    $context = if ($job.tab) { $job.tab.context } else { @{} }
    $earlier = $script:offlineUrls[$job.url]
    $chapter = [ordered]@{
        version = 1; id = $job.id; title = [string]$job.result.title
        series = $(if ($entry) { [string]$entry.series } else { '' }); chapter = $(if ($entry) { $entry.number } else { $null })
        titleId = $(if ($entry) { [string]$entry.titleId } else { '' }); contextTitleId = [string]$context.title; site = [string]$context.site
        url = $job.url; savedAt = (Get-UnixTime); bytes = $job.bytes; missing = $job.missing
        pages = $job.saved.ToArray()
    }
    Complete-OfflineFolder $job.id $job.partial $chapter
    if ($earlier) { try { Remove-OfflineChapter $earlier } catch { } }
}
function Step-SaveJob($job) {
    if ([DateTime]::UtcNow -gt $job.deadline) { Stop-SaveJob $job 'Saving took too long and was stopped. Reload the page and try again.'; return }
    if (!$job.task.IsCompleted) { return }
    switch ($job.state) {
        'collect' {
            if ($job.task.IsFaulted) { throw 'The page did not respond.' }
            $job.state = 'wait'
            $job.task = Invoke-PageScript $job.core 'window.__komaOffline || null'
        }
        'wait' {
            $status = Read-PageResult $job.task
            if (!$status) { throw 'The tab moved to another page.' }
            if ($status.state -eq 'working') {
                if ($status.total) { Show-JobStatus $job "Loading pages: $([int]$status.done) of $([int]$status.total)" }
                $job.task = Invoke-PageScript $job.core 'window.__komaOffline || null'
                return
            }
            $job.result = $status.result
            if ($job.result.state -ne 'ready') {
                $reason = if ($job.result.reason -eq 'protected') { 'This website protects its pages, so this chapter cannot be saved offline. Check whether the publisher''s own app offers downloads.' }
                    else { 'No chapter images were found here. Open the chapter itself, wait for the first pages to appear, and try again.' }
                Stop-SaveJob $job $reason
                return
            }
            $job.result.pages = @($job.result.pages | Select-Object -First 500)
            [System.IO.Directory]::CreateDirectory($job.partial) | Out-Null
            $job.state = 'enable'
            $job.task = $job.core.CallDevToolsProtocolMethodAsync('Page.enable', '{}')
        }
        'enable' {
            $job.state = 'frame'
            $job.task = $job.core.CallDevToolsProtocolMethodAsync('Page.getFrameTree', '{}')
        }
        'frame' {
            $job.frame = [string]($job.task.Result | ConvertFrom-Json).frameTree.frame.id
            $job.state = 'pages'
            Request-OfflinePage $job
        }
        'pages' {
            Save-OfflinePage $job
            $total = $job.result.pages.Count
            if ($job.index -lt $total) {
                Show-JobStatus $job "Saving page $($job.index + 1) of $total"
                Request-OfflinePage $job
            }
            elseif ($job.saved.Count -eq 0) { Stop-SaveJob $job 'The pages could not be read. Reload the page, scroll through it once, and save it again.' }
            elseif ($job.entry) { Complete-QueueEntry $job '' }
            else { Complete-OfflineSave $job }
        }
    }
}

# --- The Save offline button ---
function Test-OfflineSaving($tab) {
    return [bool]($tab -and (($script:offlineJob -and $script:offlineJob.tab -eq $tab) -or ($script:tabScan -and $script:tabScan.tab -eq $tab)))
}
function Update-OfflineButton {
    $offlineButton.Text = if ($script:offlineJob -and $script:activeTab -and $script:offlineJob.tab -eq $script:activeTab) { 'Stop saving' }
        elseif ($script:activeTab -and $script:offlineUrls.ContainsKey([string]$script:activeTab.url)) { 'Save again' }
        else { 'Save offline' }
}
function Stop-OfflineSave($text) {
    $job = $script:offlineJob
    $script:offlineJob = $null
    $offlineTimer.Stop()
    Remove-JobFiles $job
    Update-OfflineButton
    if ($text) { Show-ReaderStatus $text }
}
function Start-OfflineSave {
    $tab = $script:activeTab
    if ($script:offlineJob -and $script:offlineJob.tab -eq $tab) { Stop-OfflineSave 'Saving stopped. Nothing was kept.'; return }
    if ($script:offlineJob) { Show-ReaderStatus 'Another chapter is still being saved. Try again when it finishes.'; return }
    if (!$tab -or !$tab.ready -or !$tab.control -or !$tab.control.CoreWebView2) { Show-ReaderStatus 'Wait for the page to open, then save it.'; return }
    $job = New-SaveJob $tab.control.CoreWebView2 $tab.url
    $job.tab = $tab
    $script:offlineJob = $job
    Update-OfflineButton
    Show-ReaderStatus 'Finding the pages in this chapter...' $true
    $offlineTimer.Start()
}
function Complete-OfflineSave($job) {
    Save-OfflineRecord $job
    $count = $job.saved.Count
    $text = if ($job.missing) { "Saved $count of $($count + $job.missing) pages. Scroll through the whole chapter, then choose Save again to fill the gaps." }
        elseif ($count -le 2) { "Saved $count page(s), which is all this page shows. If the website has a long strip or all pages view, switch to it and save again." }
        else { "Saved offline: $count pages, $([Math]::Max(1, [Math]::Round($job.bytes / 1MB))) MB. Find it in the library under Saved offline." }
    $script:offlineJob = $null
    $offlineTimer.Stop()
    Update-OfflineButton
    Show-ReaderStatus $text
    Send-OfflineChapters
}
$offlineTimer = New-Object System.Windows.Forms.Timer
$offlineTimer.Interval = 30
$offlineTimer.Add_Tick({
    if (!$script:offlineJob) { $offlineTimer.Stop(); return }
    try { Step-SaveJob $script:offlineJob } catch { Stop-OfflineSave "The chapter could not be saved. $($_.Exception.Message)" }
})
$offlineButton.Add_Click({ try { Start-OfflineSave } catch { Stop-OfflineSave 'The page is not ready yet. Try again in a moment.' } })

# --- Editing, importing and exporting ---
function Update-OfflineChapter($message) {
    $id = [string]$message.id
    if (!(Test-OfflineId $id) -or !$script:offlineIndex.ContainsKey($id)) { return }
    $chapter = $script:offlineIndex[$id] | ConvertFrom-Json
    $title = ([string]$message.title).Trim()
    if ($title) { $chapter.title = $title.Substring(0, [Math]::Min(200, $title.Length)) }
    $series = ([string]$message.series).Trim()
    $chapter.series = $series.Substring(0, [Math]::Min(100, $series.Length))
    $chapter.titleId = [string]$message.titleId
    $chapter.chapter = if ($null -eq $message.chapter) { $null } else { [double]$message.chapter }
    Write-FileSafely (Join-Path (Join-Path $script:offlineDir $id) 'chapter.json') ($chapter | ConvertTo-Json -Depth 6 -Compress)
    Read-OfflineChapter $id
}
function Import-ComicArchive($path) {
    $id = [Guid]::NewGuid().ToString('N')
    $partial = Join-Path $script:offlineDir ".partial-$id"
    $archive = $null
    try {
        $archive = [System.IO.Compression.ZipFile]::OpenRead($path)
        $entries = @($archive.Entries | Where-Object { $_.Name -match '\.(jpe?g|png|webp|gif|avif)$' -and $_.FullName -notmatch '(^|/)(__MACOSX/|\.)' } |
            Sort-Object { [regex]::Replace($_.FullName.ToLowerInvariant(), '\d+', { param($match) $match.Value.PadLeft(12, '0') }) })
        if (!$entries.Count) { throw 'It has no pages in it.' }
        if ($entries.Count -gt 2000) { throw 'It has more than 2,000 pages.' }
        [System.IO.Directory]::CreateDirectory($partial) | Out-Null
        $pages = New-Object System.Collections.ArrayList
        $total = [long]0
        foreach ($entry in $entries) {
            if ($entry.Length -gt $script:offlineMaxPage) { throw 'One of its pages is larger than 60 MB.' }
            $total += $entry.Length
            if ($total -gt $script:offlineMaxChapter) { throw 'It is larger than 2 GB.' }
            $memory = New-Object System.IO.MemoryStream
            $stream = $entry.Open()
            try { $stream.CopyTo($memory) } finally { $stream.Dispose() }
            $data = $memory.ToArray()
            $memory.Dispose()
            $extension = Get-ImageExtension $data
            if (!$extension) { continue }
            # Pages get our own names, so nothing in the archive decides where a file is written.
            $name = ('{0:D3}.{1}' -f ($pages.Count + 1), $extension)
            [System.IO.File]::WriteAllBytes((Join-Path $partial $name), $data)
            $null = $pages.Add(@{ file = $name; width = 0; height = 0 })
        }
        if (!$pages.Count) { throw 'It has no readable pages in it.' }
        $chapter = [ordered]@{
            version = 1; id = $id; title = [System.IO.Path]::GetFileNameWithoutExtension($path); series = ''; chapter = $null
            titleId = ''; contextTitleId = ''; site = ''; url = ''; savedAt = (Get-UnixTime); bytes = $total; missing = 0
            pages = $pages.ToArray()
        }
        Complete-OfflineFolder $id $partial $chapter
    } finally {
        if ($archive) { $archive.Dispose() }
        if (Test-Path -LiteralPath $partial) { Remove-Item -LiteralPath $partial -Recurse -Force -ErrorAction SilentlyContinue }
    }
}
function Import-ComicArchives {
    $dialog = New-Object System.Windows.Forms.OpenFileDialog
    $dialog.Title = 'Import chapters'
    $dialog.Filter = 'Comic archives (*.cbz;*.zip)|*.cbz;*.zip'
    $dialog.Multiselect = $true
    try {
        if ($dialog.ShowDialog($form) -ne [System.Windows.Forms.DialogResult]::OK) { return }
        $form.Cursor = [System.Windows.Forms.Cursors]::WaitCursor
        $done = 0
        $problems = @()
        foreach ($path in $dialog.FileNames) {
            try { Import-ComicArchive $path; $done++ }
            catch { $problems += "$([System.IO.Path]::GetFileName($path)) was not imported. $($_.Exception.Message)" }
        }
        Send-OfflineChapters
        $text = if ($done -eq 1) { '1 chapter imported.' } elseif ($done) { "$done chapters imported." } else { '' }
        if ($problems.Count) { $text = ("$text $($problems[0])").Trim() }
        Send-App 'offline-message' @{ text = $text }
    } finally {
        $form.Cursor = [System.Windows.Forms.Cursors]::Default
        $dialog.Dispose()
    }
}
function Write-ComicArchive($chapter, $target) {
    $folder = Join-Path $script:offlineDir $chapter.id
    $temporary = "$target.new"
    $stream = [System.IO.File]::Create($temporary)
    $archive = New-Object System.IO.Compression.ZipArchive($stream, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($page in $chapter.pages) {
            if ([string]$page.file -cnotmatch '^\d{3,4}\.[a-z]{3,4}$') { continue }
            $null = [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, (Join-Path $folder $page.file), $page.file, [System.IO.Compression.CompressionLevel]::NoCompression)
        }
    } finally { $archive.Dispose() }
    if ([System.IO.File]::Exists($target)) { [System.IO.File]::Delete($target) }
    [System.IO.File]::Move($temporary, $target)
}
function Get-SafeFileName($text) {
    $name = [string]$text
    foreach ($character in [System.IO.Path]::GetInvalidFileNameChars()) { $name = $name.Replace([string]$character, ' ') }
    $name = $name.Trim().TrimEnd('.')
    if (!$name) { $name = 'Chapter' }
    return $name.Substring(0, [Math]::Min(120, $name.Length))
}
function Export-ComicArchives($items) {
    $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
    $dialog.Description = 'Choose where to put the CBZ files. Files with the same name are replaced.'
    try {
        if ($dialog.ShowDialog($form) -ne [System.Windows.Forms.DialogResult]::OK) { return }
        $form.Cursor = [System.Windows.Forms.Cursors]::WaitCursor
        $done = 0
        foreach ($item in $items) {
            $id = [string]$item.id
            if (!(Test-OfflineId $id) -or !$script:offlineIndex.ContainsKey($id)) { continue }
            Write-ComicArchive ($script:offlineIndex[$id] | ConvertFrom-Json) (Join-Path $dialog.SelectedPath ((Get-SafeFileName $item.name) + '.cbz'))
            $done++
        }
        Send-App 'offline-message' @{ text = "Exported as CBZ: $done" }
    } finally {
        $form.Cursor = [System.Windows.Forms.Cursors]::Default
        $dialog.Dispose()
    }
}
function Export-ComicArchive($id) {
    if (!(Test-OfflineId $id) -or !$script:offlineIndex.ContainsKey($id)) { return }
    $chapter = $script:offlineIndex[$id] | ConvertFrom-Json
    $dialog = New-Object System.Windows.Forms.SaveFileDialog
    $dialog.Title = 'Export chapter'
    $dialog.Filter = 'Comic archive (*.cbz)|*.cbz'
    $dialog.FileName = (Get-SafeFileName $chapter.title) + '.cbz'
    try {
        if ($dialog.ShowDialog($form) -ne [System.Windows.Forms.DialogResult]::OK) { return }
        Write-ComicArchive $chapter $dialog.FileName
        Send-App 'offline-message' @{ text = 'Chapter exported.' }
    } finally { $dialog.Dispose() }
}
function Handle-OfflineMessage($message) {
    try {
        switch ($message.action) {
            'offline-list' { Send-OfflineChapters; return $true }
            'offline-delete' { Remove-OfflineChapter ([string]$message.id); Send-OfflineChapters; Send-App 'offline-message' @{ text = 'Chapter deleted.' }; return $true }
            'offline-delete-many' {
                $ids = @($message.ids)
                foreach ($id in $ids) { Remove-OfflineChapter ([string]$id) }
                Send-OfflineChapters
                Send-App 'offline-message' @{ text = "Chapters deleted: $($ids.Count)" }
                return $true
            }
            'offline-export-many' { Export-ComicArchives @($message.items); return $true }
            'offline-update' { Update-OfflineChapter $message; Send-OfflineChapters; Send-App 'offline-message' @{ text = 'Chapter saved.' }; return $true }
            'offline-import' { Import-ComicArchives; return $true }
            'offline-export' { Export-ComicArchive ([string]$message.id); return $true }
            'offline-folder' { Start-Process -FilePath $script:offlineDir; return $true }
        }
    } catch {
        Send-OfflineChapters
        Send-App 'offline-message' @{ text = "That did not work. $($_.Exception.Message)" }
        return $true
    }
    return $false
}
