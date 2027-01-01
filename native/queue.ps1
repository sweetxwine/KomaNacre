# The download queue. It opens one chapter at a time in a page of its own, behind the library, and
# saves it with the same steps as the Save offline button. It waits a few seconds between chapters,
# and it stops and says so when a website refuses, asks for a check or asks it to slow down.
$script:queuePath = Join-Path $root 'offline-queue.json'
$script:findScript = [System.IO.File]::ReadAllText((Join-Path $pageScripts 'find-chapters.js'))
$script:checkScript = "(() => ({ blocked: /just a moment|attention required|verify (that )?you are (a )?human|are you a robot|security check|access denied/i.test(document.title) || !!document.querySelector('#challenge-form, #challenge-running, #challenge-stage') }))()"
$script:queue = New-Object System.Collections.ArrayList
$script:queuePaused = $false
$script:queueReason = ''      # why it stopped by itself
$script:queueUrl = ''         # the page to look at when it did
$script:queueNote = ''        # what it is waiting for
$script:queueSaved = 0        # saved since the queue was last empty
$script:queueFailures = 0     # failed in a row
$script:queueLimited = 0      # times in a row the website asked to slow down
$script:queueOffline = 0      # times in a row the website could not be reached
$script:queueNext = [DateTime]::MinValue
$script:queueGap = 4          # seconds between chapters
$script:queueMinPages = 3
$script:queueScans = New-Object System.Collections.ArrayList
$script:queueJob = $null
$script:worker = $null
$script:tabScan = $null

# --- The list ---
function New-QueueEntry($item) {
    $uri = Get-WebAddress $item.url
    if (!$uri) { return $null }
    $label = ([string]$item.label).Trim()
    if (!$label) { $label = $uri.AbsoluteUri }
    $series = ([string]$item.series).Trim()
    return @{
        id = [Guid]::NewGuid().ToString('N'); url = $uri.AbsoluteUri
        label = $label.Substring(0, [Math]::Min(200, $label.Length)); series = $series.Substring(0, [Math]::Min(100, $series.Length))
        number = $(if ($null -eq $item.number) { $null } else { [double]$item.number }); titleId = [string]$item.titleId
        follow = [Math]::Max(0, [Math]::Min(500, [int]$item.follow)); state = 'waiting'; detail = ''; attempts = 0
    }
}
function Write-Queue {
    try {
        $entries = @($script:queue | ForEach-Object { @{ url = $_.url; label = $_.label; series = $_.series; number = $_.number; titleId = $_.titleId; follow = $_.follow; failed = ($_.state -eq 'failed'); detail = $_.detail } })
        Write-FileSafely $script:queuePath (ConvertTo-Json -InputObject @{ paused = $script:queuePaused; reason = $script:queueReason; url = $script:queueUrl; entries = $entries } -Depth 5 -Compress)
    } catch { }
}
function Send-Queue {
    $entries = @($script:queue | ForEach-Object { @{ id = $_.id; url = $_.url; label = $_.label; series = $_.series; number = $_.number; titleId = $_.titleId; state = $_.state; detail = $_.detail } })
    Send-App 'queue-state' @{ entries = $entries; paused = $script:queuePaused; reason = $script:queueReason; url = $script:queueUrl; note = $script:queueNote; saved = $script:queueSaved }
}
function Update-Queue {
    Write-Queue
    Send-Queue
}
function Set-QueueProgress($entry, $text) {
    $entry.detail = $text
    $now = [DateTime]::UtcNow
    if ($script:queueProgressAt -and ($now - $script:queueProgressAt).TotalMilliseconds -lt 400) { return }
    $script:queueProgressAt = $now
    Send-App 'queue-progress' @{ id = $entry.id; text = $text }
}
function Set-QueueNote($text) {
    if ($script:queueNote -ceq $text) { return }
    $script:queueNote = $text
    Send-Queue
}
function Add-QueueEntries($items) {
    $added = 0
    $known = @{}
    foreach ($entry in $script:queue) { $known[$entry.url] = $entry }
    foreach ($item in @($items)) {
        if ($script:queue.Count -ge 3000) { break }
        $entry = New-QueueEntry $item
        if (!$entry) { continue }
        if ($known.ContainsKey($entry.url)) {
            # Asking again for a chapter that failed gives it another try.
            $old = $known[$entry.url]
            if ($old.state -eq 'failed') { $old.state = 'waiting'; $old.detail = ''; $old.attempts = 0; $added++ }
            continue
        }
        if (!$entry.follow -and $script:offlineUrls.ContainsKey($entry.url)) { continue }
        $null = $script:queue.Add($entry)
        $known[$entry.url] = $entry
        $added++
    }
    return $added
}
function Initialize-Queue {
    if (!(Test-Path -LiteralPath $script:queuePath)) { return }
    try {
        $saved = [System.IO.File]::ReadAllText($script:queuePath) | ConvertFrom-Json
        foreach ($item in @($saved.entries)) {
            $entry = New-QueueEntry $item
            if (!$entry) { continue }
            if ($item.failed) { $entry.state = 'failed'; $entry.detail = [string]$item.detail }
            $null = $script:queue.Add($entry)
        }
        $script:queuePaused = [bool]$saved.paused
        $script:queueReason = [string]$saved.reason
        $script:queueUrl = [string]$saved.url
    } catch { }
    # Gives the library and the restored tabs a moment before the rest carries on.
    $script:queueNext = [DateTime]::UtcNow.AddSeconds(5)
    $queueTimer.Start()
}
function Get-NextQueueEntry {
    foreach ($entry in $script:queue) { if ($entry.state -eq 'waiting') { return $entry } }
    return $null
}
function Suspend-Queue($reason, $url) {
    Stop-QueueJob
    $script:queuePaused = $true
    $script:queueReason = [string]$reason
    $script:queueUrl = [string]$url
    $script:queueNote = ''
    if ($reason) { Show-QueueBalloon "Downloads paused. $reason" }
    Update-Queue
}
function Resume-Queue {
    $script:queuePaused = $false
    $script:queueReason = ''
    $script:queueUrl = ''
    $script:queueNote = ''
    $script:queueFailures = 0
    $script:queueLimited = 0
    $script:queueOffline = 0
    $script:queueNext = [DateTime]::UtcNow
    $queueTimer.Start()
    Update-Queue
}
function Show-QueueBalloon($text) {
    try {
        $script:notificationIcon.BalloonTipTitle = 'KomaNacre'
        $script:notificationIcon.BalloonTipText = $text
        $script:notificationIcon.ShowBalloonTip(5000)
    } catch { }
}

# --- The page that does the work ---
function Close-Worker {
    if ($script:worker -and $script:worker.control) { try { $script:worker.control.Dispose() } catch { } }
    $script:worker = $null
}
function Open-Worker {
    $control = New-Object Microsoft.Web.WebView2.WinForms.WebView2
    $control.TabStop = $false
    $control.SetBounds(0, 0, 1200, 900)
    $form.Controls.Add($control)
    # It stays visible to the website but sits behind the library and the reader.
    $control.SendToBack()
    $script:worker = @{ control = $control; core = $null; task = $control.EnsureCoreWebView2Async($script:webEnvironment); navigation = $null; shown = $false; done = $false; ok = $false; status = 0; locked = $false; dead = $false; idle = $null }
}
function Register-Worker($core) {
    $core.IsMuted = $true
    $core.Settings.AreDefaultScriptDialogsEnabled = $false
    $core.add_NewWindowRequested({ param($sender, $eventArgs) $eventArgs.Handled = $true })
    $core.add_DownloadStarting({ param($sender, $eventArgs) $eventArgs.Cancel = $true })
    $core.add_PermissionRequested({ param($sender, $eventArgs) $eventArgs.State = [Microsoft.Web.WebView2.Core.CoreWebView2PermissionState]::Deny })
    $core.add_ProcessFailed({ param($sender, $eventArgs) if ($script:worker -and [string]$eventArgs.ProcessFailedKind -in @('BrowserProcessExited','RenderProcessExited','RenderProcessUnresponsive')) { $script:worker.dead = $true } })
    $core.add_NavigationStarting({
        param($sender, $eventArgs)
        if (!$script:worker) { return }
        # Once a chapter is being read, adverts must not take its page somewhere else.
        if ($script:worker.locked -or $eventArgs.Uri -notmatch '^(https?|about):') { $eventArgs.Cancel = $true; return }
        $script:worker.navigation = $eventArgs.NavigationId
        $script:worker.done = $false
        $script:worker.shown = $false
    })
    $core.add_ContentLoading({
        param($sender, $eventArgs)
        if ($script:worker -and $eventArgs.NavigationId -eq $script:worker.navigation) { $script:worker.shown = $true }
    })
    $core.add_NavigationCompleted({
        param($sender, $eventArgs)
        if (!$script:worker -or $eventArgs.NavigationId -ne $script:worker.navigation) { return }
        $script:worker.ok = $eventArgs.IsSuccess
        $script:worker.status = [int]$eventArgs.HttpStatusCode
        $script:worker.done = $true
    })
    # Websites only load their images while the page counts as visible, also when the window is minimised.
    $null = $core.CallDevToolsProtocolMethodAsync('Emulation.setFocusEmulationEnabled', '{"enabled":true}')
}
function Stop-QueueJob {
    $job = $script:queueJob
    $script:queueJob = $null
    if (!$job) { return }
    Remove-JobFiles $job.save
    if ($job.entry -and $job.entry.state -eq 'saving') { $job.entry.state = 'waiting'; $job.entry.detail = '' }
    # A scan is asked for again by the library, so it is answered as not done.
    if ($job.scan) { Send-App 'chapters-found' @{ source = 'follow'; url = $job.scan; result = @{ state = 'failed'; chapters = @() } } }
    Reset-Worker
}
function Reset-Worker {
    if (!$script:worker) { return }
    $script:worker.locked = $false
    $script:worker.idle = [DateTime]::UtcNow
    try { if ($script:worker.core) { $script:worker.core.Stop() } } catch { }
}
function Start-QueueJob($entry, $scan) {
    $url = if ($entry) { $entry.url } else { $scan }
    $script:queueJob = @{ entry = $entry; scan = $scan; url = $url; state = 'open'; until = [DateTime]::UtcNow.AddSeconds(60); refused = $null; task = $null; next = ''; save = $null }
    if ($entry) {
        $entry.state = 'saving'
        $entry.detail = 'Opening the chapter'
        $entry.attempts++
        $script:queueNote = ''
        Send-Queue
    }
    if (!$script:worker) { Open-Worker }
    $script:worker.idle = $null
}
# Ends the current chapter. An empty text means that its pages are on disk and ready to be kept.
function Complete-QueueEntry($save, $text, $again = $false) {
    $job = $script:queueJob
    $entry = $job.entry
    if (!$text -and $save.saved.Count -lt $script:queueMinPages) { $text = "Only $($save.saved.Count) page(s) were showing. If the website has a long strip or all pages view, switch to it in a reader tab, then try again." }
    elseif (!$text -and $save.missing -and $entry.attempts -lt 2) { $text = "$($save.missing) pages did not load."; $again = $true }
    if (!$text) {
        Save-OfflineRecord $save
        $script:queue.Remove($entry)
        $script:queueSaved++
        $script:queueFailures = 0
        Update-OfflineButton
        Send-OfflineChapters
    } else {
        Remove-JobFiles $save
        $entry.detail = $text
        if ($again -and $entry.attempts -lt 2) { $entry.state = 'waiting' }
        else { $entry.state = 'failed'; $script:queueFailures++ }
    }
    $finished = ($entry.state -ne 'waiting')
    if ($finished -and $entry.follow -gt 0) { Add-FollowingChapter $entry $job.next }
    $script:queueJob = $null
    Reset-Worker
    $script:queueNext = [DateTime]::UtcNow.AddSeconds($script:queueGap + (Get-Random -Minimum 0 -Maximum 3))
    if ($script:queueFailures -ge 3) {
        $script:queueFailures = 0
        Suspend-Queue "Three chapters in a row could not be saved. $text" $entry.url
        return
    }
    Update-Queue
    if (!(Get-NextQueueEntry) -and $script:queueSaved) {
        $failed = @($script:queue | Where-Object { $_.state -eq 'failed' }).Count
        Show-QueueBalloon ("Downloads finished. Chapters saved: $($script:queueSaved)." + $(if ($failed) { " Not saved: $failed." } else { '' }))
    }
}
function Add-FollowingChapter($entry, $next) {
    if (!$next -or $entry.follow -le 1) { return }
    foreach ($other in $script:queue) { if ($other.url -eq $next) { return } }
    $following = New-QueueEntry @{ url = $next; label = 'Next chapter'; series = $entry.series; number = $null; titleId = $entry.titleId; follow = ($entry.follow - 1) }
    if ($following) { $null = $script:queue.Insert(0, $following) }
}
function Stop-QueueAttempt($text, $again) {
    $job = $script:queueJob
    if ($job.scan) {
        Send-App 'chapters-found' @{ source = 'follow'; url = $job.scan; result = @{ state = 'failed'; chapters = @() } }
        $script:queueJob = $null
        Reset-Worker
        return
    }
    Complete-QueueEntry $job.save $text $again
}
# Puts the chapter back and tries it again later, without counting it as a failure.
function Wait-Queue($seconds, $note) {
    $entry = $script:queueJob.entry
    if (!$entry) { Stop-QueueAttempt '' $false; return }
    Stop-QueueJob
    $entry.attempts = 0
    $script:queueNext = [DateTime]::UtcNow.AddSeconds($seconds)
    Set-QueueNote $note
}
function Resolve-FailedPage($job) {
    $status = $script:worker.status
    if ($status -in @(404, 410)) { Stop-QueueAttempt 'The website no longer has this page.' $false; return }
    if ($job.scan) { Stop-QueueAttempt '' $false; return }
    if ($status -eq 429) {
        $script:queueLimited++
        if ($script:queueLimited -ge 3) { Suspend-Queue 'The website keeps asking for fewer requests. Try again later.' $job.url }
        elseif ($script:queueLimited -eq 2) { Wait-Queue 600 'The website asked to slow down. Trying again in ten minutes.' }
        else { Wait-Queue 120 'The website asked to slow down. Trying again in two minutes.' }
        return
    }
    if ($status -in @(401, 403, 503)) {
        # Some pages refuse once and then open by themselves, so give it a moment first.
        if (!$job.refused) { $job.refused = [DateTime]::UtcNow.AddSeconds(15) }
        if ([DateTime]::UtcNow -ge $job.refused) { Suspend-Queue 'The website refused the page or wants to check who is visiting. Open it in a tab, sign in or finish the check yourself, then resume.' $job.url }
        return
    }
    if ($status -ge 400) { Stop-QueueAttempt "The website answered with error $status." $true; return }
    Wait-QueueOffline $job
}
function Wait-QueueOffline($job) {
    if ($job.scan) { Stop-QueueAttempt '' $false; return }
    $script:queueOffline++
    if ($script:queueOffline -ge 20) { Suspend-Queue 'The website could not be reached. Check the connection, then resume.' $job.url }
    else { Wait-Queue 30 'The website could not be reached. Trying again every 30 seconds.' }
}
function Step-QueueJob {
    $job = $script:queueJob
    $now = [DateTime]::UtcNow
    if ($script:worker.dead) { Close-Worker; Stop-QueueAttempt 'The page stopped responding.' $true; return }
    switch ($job.state) {
        'open' {
            if (!$script:worker.core) {
                if (!$script:worker.task.IsCompleted) { return }
                if ($script:worker.task.IsFaulted -or $script:worker.task.IsCanceled) { Close-Worker; Stop-QueueAttempt 'The page could not be opened.' $true; return }
                $script:worker.core = $script:worker.control.CoreWebView2
                Register-Worker $script:worker.core
            }
            $script:worker.locked = $false
            $script:worker.done = $false
            $script:worker.shown = $false
            $script:worker.navigation = $null
            $script:worker.core.Navigate($job.url)
            $job.state = 'load'
            $job.until = $now.AddSeconds(45)
        }
        'load' {
            if ($script:worker.done -and !$script:worker.ok) { Resolve-FailedPage $job; return }
            # A page that is still loading adverts after 45 seconds usually has its chapter ready.
            if (!$script:worker.done -and $now -lt $job.until) { return }
            # Without this the page of the chapter before it would be saved under this chapter's name.
            if (!$script:worker.shown) { Wait-QueueOffline $job; return }
            $script:queueOffline = 0
            $script:queueLimited = 0
            $job.state = 'settle'
            $job.until = $now.AddMilliseconds(1200)
        }
        'settle' {
            if ($now -lt $job.until) { return }
            if ($script:worker.done -and !$script:worker.ok) { $job.state = 'load'; return }
            $asked = Get-WebAddress $job.url
            $shown = Get-WebAddress $script:worker.core.Source
            if (!$shown -or $shown.Host -ne $asked.Host -or ($shown.AbsolutePath -eq '/' -and $asked.AbsolutePath -ne '/')) { Stop-QueueAttempt 'The website sent this link to another page.' $false; return }
            $job.state = 'check'
            $job.until = [DateTime]::UtcNow.AddSeconds(20)
            $job.task = Invoke-PageScript $script:worker.core $script:checkScript
        }
        'check' {
            if (!$job.task.IsCompleted) { if ($now -gt $job.until) { Stop-QueueAttempt 'The page did not respond.' $true }; return }
            if ((Read-PageResult $job.task).blocked) {
                if ($job.scan) { Stop-QueueAttempt '' $false }
                else { Suspend-Queue 'The website wants to check who is visiting. Open it in a tab and finish the check yourself, then resume.' $job.url }
                return
            }
            $script:worker.locked = $true
            if ($job.scan -or $job.entry.follow -gt 0) {
                $options = if ($job.scan) { '{}' } else { '{"nextOnly":true}' }
                $job.task = Invoke-PageScript $script:worker.core "($($script:findScript))($options)"
                $job.state = 'find'
                $job.until = [DateTime]::UtcNow.AddMinutes(4)
            } else { Start-QueueSave $job }
        }
        'find' {
            if ($now -gt $job.until) { Stop-QueueAttempt 'The chapter list took too long to read.' $true; return }
            if (!$job.task.IsCompleted) { return }
            $status = Read-PageResult $job.task
            if ($status -isnot [bool] -and $status.state -eq 'finished') {
                if ($job.scan) {
                    Send-App 'chapters-found' @{ source = 'follow'; url = $job.scan; result = $status.result }
                    $script:queueJob = $null
                    Reset-Worker
                    return
                }
                $job.next = [string]$status.result.next
                if ($null -ne $status.result.number) { $job.entry.number = [double]$status.result.number; $job.entry.label = "Chapter $($status.result.number)"; Send-Queue }
                if ($script:offlineUrls.ContainsKey($job.url)) {
                    # Already on this computer. It was only opened to find the chapter after it.
                    $entry = $job.entry
                    $script:queue.Remove($entry)
                    Add-FollowingChapter $entry $job.next
                    $script:queueJob = $null
                    Reset-Worker
                    $script:queueNext = [DateTime]::UtcNow.AddSeconds($script:queueGap)
                    Update-Queue
                } else { Start-QueueSave $job }
                return
            }
            $job.task = Invoke-PageScript $script:worker.core 'window.__komaChapters || null'
        }
        'save' { Step-SaveJob $job.save }
    }
}
function Start-QueueSave($job) {
    $job.save = New-SaveJob $script:worker.core $job.url
    $job.save.entry = $job.entry
    $job.state = 'save'
}
function Test-DiskSpace {
    try { return ([System.IO.DriveInfo]::new([System.IO.Path]::GetPathRoot($script:offlineDir)).AvailableFreeSpace -gt 1GB) } catch { return $true }
}
function Step-Queue {
    if ($script:queueJob) { Step-QueueJob; return }
    if ($script:queuePaused) { if ($script:worker) { Close-Worker }; $queueTimer.Stop(); return }
    $now = [DateTime]::UtcNow
    if ($now -lt $script:queueNext) { return }
    if ($script:queueScans.Count) {
        $scan = $script:queueScans[0]
        $script:queueScans.RemoveAt(0)
        Start-QueueJob $null $scan
        return
    }
    $entry = Get-NextQueueEntry
    if ($entry) {
        if (!(Test-DiskSpace)) { Suspend-Queue 'Less than 1 GB is free on this drive. Make some room, then resume.' ''; return }
        Start-QueueJob $entry $null
        return
    }
    # The page is closed after a minute without work, which gives its memory back.
    if (!$script:worker) { $queueTimer.Stop() }
    elseif ($script:worker.idle -and ($now - $script:worker.idle).TotalSeconds -gt 60) { Close-Worker; $queueTimer.Stop() }
}
$queueTimer = New-Object System.Windows.Forms.Timer
$queueTimer.Interval = 50
$queueTimer.Add_Tick({
    try { Step-Queue } catch {
        $problem = $_.Exception.Message
        try { if ($script:queueJob) { Stop-QueueAttempt "The chapter could not be saved. $problem" $true } } catch { $script:queueJob = $null; Close-Worker }
    }
})
function Remove-QueueEntries($ids) {
    foreach ($id in @($ids)) {
        if ($script:queueJob -and $script:queueJob.entry -and $script:queueJob.entry.id -ceq $id) { Stop-QueueJob }
        foreach ($entry in @($script:queue.ToArray())) { if ($entry.id -ceq $id) { $script:queue.Remove($entry) } }
    }
}
function Handle-QueueMessage($message) {
    switch ($message.action) {
        'queue-state' { Send-Queue }
        'queue-add' {
            if (!(Get-NextQueueEntry) -and !$script:queueJob) { $script:queueSaved = 0 }
            $added = Add-QueueEntries $message.entries
            if ($added -and !$message.quiet) { Resume-Queue } else { $queueTimer.Start(); Update-Queue }
        }
        'queue-pause' { Suspend-Queue '' '' }
        'queue-resume' { Resume-Queue }
        'queue-remove' { Remove-QueueEntries $message.ids; Update-Queue }
        'queue-retry' {
            foreach ($entry in $script:queue) { if ($entry.state -eq 'failed') { $entry.state = 'waiting'; $entry.detail = ''; $entry.attempts = 0 } }
            Resume-Queue
        }
        'queue-scan' {
            $uri = Get-WebAddress $message.url
            if ($uri -and !$script:queueScans.Contains($uri.AbsoluteUri)) { $null = $script:queueScans.Add($uri.AbsoluteUri); $queueTimer.Start() }
        }
    }
}

# --- The Save all button: lists the chapters of the series in the current tab ---
function Stop-TabScan($text) {
    $script:tabScan = $null
    $scanTimer.Stop()
    $allButton.Text = 'Save all'
    if ($text) { Show-ReaderStatus $text }
}
function Start-TabScan {
    if ($script:tabScan) { Stop-TabScan 'Stopped looking for chapters.'; return }
    $tab = $script:activeTab
    if (!$tab -or !$tab.ready -or !$tab.control -or !$tab.control.CoreWebView2) { Show-ReaderStatus 'Wait for the page to open, then choose Save all.'; return }
    $script:tabScan = @{ tab = $tab; core = $tab.control.CoreWebView2; url = [string]$tab.url; until = [DateTime]::UtcNow.AddMinutes(4); task = (Invoke-PageScript $tab.control.CoreWebView2 "($($script:findScript))({})") }
    $allButton.Text = 'Stop'
    Show-ReaderStatus 'Looking for the chapters of this series...' $true
    $scanTimer.Start()
}
$scanTimer = New-Object System.Windows.Forms.Timer
$scanTimer.Interval = 150
$scanTimer.Add_Tick({
    $scan = $script:tabScan
    if (!$scan) { $scanTimer.Stop(); return }
    try {
        if ([DateTime]::UtcNow -gt $scan.until) { Stop-TabScan 'Looking for chapters took too long. Reload the page and try again.'; return }
        if (!$scan.task.IsCompleted) { return }
        $status = Read-PageResult $scan.task
        if ($null -eq $status) { throw 'The tab moved to another page.' }
        if ($status -is [bool] -or $status.state -ne 'finished') {
            if ($status -isnot [bool] -and $status.found) { Show-ReaderStatus "Chapters found so far: $([int]$status.found)" $true }
            $scan.task = Invoke-PageScript $scan.core 'window.__komaChapters || null'
            return
        }
        if (!@($status.result.chapters).Count -and !$status.result.isChapter) { Stop-TabScan 'No chapter list was found here. Open the page of one series, or one of its chapters, and try again.'; return }
        Stop-TabScan ''
        $statusLabel.Visible = $false
        Set-ReaderWorkspaceVisible $false
        Send-App 'chapters-found' @{ source = 'tab'; url = $scan.url; title = [string]$scan.tab.context.title; site = [string]$scan.tab.context.site; result = $status.result }
    } catch { Stop-TabScan 'The chapters could not be listed. Reload the page and try again.' }
})
$allButton.Add_Click({ try { Start-TabScan } catch { Stop-TabScan 'The page is not ready yet. Try again in a moment.' } })
