# Starts a copy of the real app in Windows PowerShell 5.1 and uses it against a small local site.
# Usage: powershell.exe -STA -ExecutionPolicy Bypass -File tests\windows_check.ps1 -Output C:\some\folder
param([Parameter(Mandatory = $true)][string]$Output)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$work = Join-Path ([System.IO.Path]::GetTempPath()) ('komanacre-' + [Guid]::NewGuid().ToString('N'))
$app = Join-Path $work 'KomaNacre'
New-Item -ItemType Directory -Force -Path $Output, $app, (Join-Path $work 'site'), (Join-Path $work 'Old copy\KomaNacre Backups') | Out-Null

$failed = $false
foreach ($file in @(Get-ChildItem -LiteralPath $repo -Recurse -Filter '*.ps1')) {
    $tokens = $null; $problems = $null
    $null = [System.Management.Automation.Language.Parser]::ParseFile($file.FullName, [ref]$tokens, [ref]$problems)
    foreach ($problem in $problems) { Write-Host "$($file.Name):$($problem.Extent.StartLineNumber) $($problem.Message)"; $failed = $true }
}
if ($failed) { exit 1 }

foreach ($name in @('KomaNacre.ps1','native','page','public')) { Copy-Item -LiteralPath (Join-Path $repo $name) -Destination $app -Recurse }
Add-Type -AssemblyName System.Drawing
foreach ($n in 1..12) {
    $bitmap = New-Object System.Drawing.Bitmap(800, 1200)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.Clear([System.Drawing.Color]::FromArgb((40 + $n * 15), 80, (220 - $n * 12)))
    $graphics.DrawString("Page $n", (New-Object System.Drawing.Font('Segoe UI', 90)), [System.Drawing.Brushes]::White, 60, 400)
    $graphics.Dispose()
    $bitmap.Save((Join-Path $work "site\p$n.jpg"), [System.Drawing.Imaging.ImageFormat]::Jpeg)
    $bitmap.Dispose()
}
$images = (1..12 | ForEach-Object { "<img loading=lazy src=/p$_.jpg style='display:block'>" }) -join ''
[System.IO.File]::WriteAllText((Join-Path $work 'site\chapter-3.html'), "<!doctype html><title>Glass Garden - Chapter 3</title><body style='margin:0'><h1 id=top>Top of the page</h1><main>$images</main><script>setTimeout(()=>window.open('/advert.html'),300)</script>")
[System.IO.File]::WriteAllText((Join-Path $work 'site\other.html'), '<!doctype html><title>Other page</title><p>Nothing to save here')
# A series of five more chapters. The last one shows a single page, so it is not worth keeping.
foreach ($n in 5..9) {
    $pages = if ($n -eq 8) { '<img src=/p1.jpg>' } else { (1..5 | ForEach-Object { "<img loading=lazy src=/p$_.jpg style='display:block'>" }) -join '' }
    [System.IO.File]::WriteAllText((Join-Path $work "site\chapter-$n.html"), "<!doctype html><title>Glass Garden - Chapter $n</title><main>$pages</main><script>setTimeout(()=>{location.href='/advert.html'},2500)</script>")
}
$rows = (8..5 | ForEach-Object { "<li><a href=/manga/glass-garden/chapter-$_.html>Chapter $_</a></li>" }) -join ''
[System.IO.File]::WriteAllText((Join-Path $work 'site\series.html'), "<!doctype html><title>Glass Garden</title><h1>Glass Garden</h1><ul>$rows</ul>")
[System.IO.File]::WriteAllText((Join-Path $work 'server.js'), @'
const fs = require('fs'), path = require('path');
require('http').createServer((q, r) => fs.readFile(path.join(__dirname, 'site', path.basename(q.url)), (e, d) => {
  // Chapter 7 is refused until the file called allow exists.
  if (/chapter-7/.test(q.url) && !fs.existsSync(path.join(__dirname, 'allow'))) { r.writeHead(403, { 'Content-Type': 'text/html' }); return r.end('<title>Refused</title>'); }
  r.writeHead(e ? 404 : 200, { 'Content-Type': q.url.endsWith('.jpg') ? 'image/jpeg' : 'text/html', 'Cache-Control': 'no-store' }); r.end(d);
})).listen(8123, '127.0.0.1');
'@)
[System.IO.File]::WriteAllText((Join-Path $work 'Old copy\KomaNacre Backups\KomaNacre-2026-12-30.json'), '{"version":1,"workspace":{"titles":[{"id":"t0","title":"Glass Garden","chapter":2,"total":24,"status":"reading","collection":"Fantasy","art":1,"url":"http://127.0.0.1:8123/chapter-3.html","site":"","updated":1798700000000}],"sites":[{"id":"w","name":"Test site","url":"http://127.0.0.1:8123/other.html","color":"#1ca768"}],"collections":["Fantasy"],"history":[]},"extras":{},"theme":null,"palettes":null}')

# The copy runs the same entry point, with the steps below loaded just before the window opens.
$entry = Join-Path $app 'KomaNacre.ps1'
$source = [System.IO.File]::ReadAllText($entry)
$run = '[System.Windows.Forms.Application]::Run($form)'
if (!$source.Contains($run)) { throw 'The entry point changed. Update this check.' }
[System.IO.File]::WriteAllText($entry, $source.Replace($run, ". (Join-Path `$root 'steps.ps1')`r`n    $run"))
[System.IO.File]::WriteAllText((Join-Path $app 'steps.ps1'), @'
$checkWork = Split-Path $root -Parent
$checkOutput = $env:KOMANACRE_CHECK
$script:checkIndex = 0; $script:checkStarted = $false; $script:probe = $null; $script:checkFailed = $false
function Write-Check($text) { [System.IO.File]::AppendAllText((Join-Path $checkOutput 'log.txt'), "$text`r`n") }
function Save-Screen($name) {
    $b = $form.Bounds
    $bitmap = New-Object System.Drawing.Bitmap($b.Width, $b.Height)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    try { $graphics.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $bitmap.Save((Join-Path $checkOutput "$name.png")) } catch { Write-Check "  no picture: $($_.Exception.Message)" }
    $graphics.Dispose(); $bitmap.Dispose()
}
# True once the expression is true in the given view.
function Test-Page($control, $js) {
    if (!$control -or !$control.CoreWebView2) { return $false }
    if (!$script:probe) { $script:probe = Invoke-PageScript $control.CoreWebView2 "!!($js)"; return $false }
    if (!$script:probe.IsCompleted) { return $false }
    $answer = ((Read-PageResult $script:probe) -eq $true); $script:probe = $null
    return $answer
}
function Invoke-Library($js) { $null = $main.CoreWebView2.ExecuteScriptAsync($js) }
function Click-Library($selector) { Invoke-Library "document.querySelector('$selector').click()" }
$steps = @(
    @{ name = 'library opens'; until = { Test-Page $main "document.querySelector('.welcome h1')" } }
    @{ name = 'finds the old library'; go = { Save-Screen '1-first-run'; Click-Library '[data-action=find-workspaces]' }; until = { Test-Page $main "document.querySelector('[data-action=load-workspace]')" } }
    @{ name = 'brings it in and backs it up'; go = { Click-Library '[data-action=load-workspace]' }; until = { (Test-Page $main "document.querySelectorAll('.koma').length===1") -and @(Get-ChildItem -LiteralPath $script:backupDir -Filter '*.json' -ErrorAction SilentlyContinue).Count -eq 1 } }
    @{ name = 'opens the chapter in a tab'; go = { Save-Screen '2-overview'; Click-Library '[data-action=resume]' }; until = { $script:activeTab -and $script:activeTab.ready -and $script:activeTab.label -like 'Glass Garden*' -and (Test-Page $script:view "document.images.length===12") } }
    @{ name = 'page starts below the toolbars'; until = { $script:readerShowing -and $script:view.PointToScreen([System.Drawing.Point]::Empty).Y -ge $bar.PointToScreen([System.Drawing.Point]::Empty).Y + $bar.Height } }
    @{ name = 'saves the chapter offline'; go = { Save-Screen '3-reader'; $offlineButton.PerformClick() }; until = { Save-OnceWhileBusy; $script:offlineIndex.Count -eq 1 -and !$script:offlineJob } }
    @{ name = 'saved pages are identical to the site'; until = {
        $chapter = @($script:offlineIndex.Values)[0] | ConvertFrom-Json
        $same = @($chapter.pages).Count -eq 12 -and $chapter.missing -eq 0
        foreach ($n in 1..12) { $same = $same -and ((Get-FileHash (Join-Path $script:offlineDir ("{0}\{1:D3}.jpg" -f $chapter.id, $n))).Hash -eq (Get-FileHash (Join-Path $checkWork "site\p$n.jpg")).Hash) }
        $same -and $offlineButton.Text -eq 'Save again' -and $statusLabel.Text -like 'Saved offline: 12 pages*' } }
    @{ name = 'advert window was blocked'; until = { $script:readerTabs.Count -eq 1 } }
    @{ name = 'explains a page with nothing to save'; go = { Save-Screen '4-saved'; $address.Text = '127.0.0.1:8123/other.html'; $address.Text = 'http://127.0.0.1:8123/other.html'; $go.PerformClick(); $script:clicked = $false }; until = {
        if ($script:activeTab.url -like '*other.html' -and !$script:clicked -and (Test-Page $script:view "document.readyState==='complete'&&document.title==='Other page'")) { $script:clicked = $true; $offlineButton.PerformClick() }
        $script:clicked -and $statusLabel.Text -like 'No chapter images*' -and !$script:offlineJob } }
    @{ name = 'goes back'; go = { $back.PerformClick() }; until = { $script:activeTab.url -like '*chapter-3.html' -and (Test-Page $script:view "document.images.length===12") } }
    @{ name = 'bookmark fills in the chapter'; go = { $save.PerformClick() }; until = { Test-Page $main "document.querySelector('dialog [name=chapter]')?.value==='3'&&document.querySelector('dialog [name=title]').value==='t0'" } }
    @{ name = 'bookmark saves'; go = { Save-Screen '5-bookmark'; Click-Library 'dialog .btn.primary' }; until = { Test-Page $main "JSON.parse(localStorage.getItem('mangahaven.workspace.v1')).titles[0].chapter===3" } }
    @{ name = 'reads the saved chapter'; go = { Click-Library '#side [data-id=offline]'; Invoke-Library "setTimeout(()=>document.querySelector('.series .btn.primary').click(),300)" }; until = { Test-Page $main "document.querySelector('.stage img')?.naturalWidth===800" } }
    @{ name = 'edits a saved chapter'; go = { Save-Screen '6-offline-reader'; Invoke-Library "document.querySelector('[data-read=close]').click();document.querySelector('[data-action=offline-edit]').click();document.querySelector('dialog [name=chapter]').value='7.5';document.querySelector('dialog .btn.primary').click()" }; until = { Test-Page $main "document.querySelector('.series li strong').textContent==='Chapter 7.5'" } }
    @{ name = 'exports and imports a CBZ'; go = {
        $script:cbz = Join-Path $checkWork 'Golden Tide Chapter 2.cbz'
        Write-ComicArchive (@($script:offlineIndex.Values)[0] | ConvertFrom-Json) $script:cbz
        Import-ComicArchive $script:cbz; Send-OfflineChapters }; until = { $script:offlineIndex.Count -eq 2 -and (Test-Page $main "document.querySelectorAll('.series').length===2") } }
    @{ name = 'refuses an archive without pages'; until = {
        $bad = Join-Path $checkWork 'bad.cbz'
        if (!(Test-Path $bad)) { [System.IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $root 'page'), $bad) }
        try { Import-ComicArchive $bad; $false } catch { $_.Exception.Message -eq 'It has no pages in it.' -and @(Get-ChildItem -LiteralPath $script:offlineDir -Directory).Count -eq 2 } } }
    @{ name = 'deletes a chapter'; go = { Save-Screen '7-saved-list'; Click-Library '[data-action=offline-delete]'; Invoke-Library "document.querySelector('[data-answer=yes]').click()" }; until = { $script:offlineIndex.Count -eq 1 -and @(Get-ChildItem -LiteralPath $script:offlineDir -Directory).Count -eq 1 } }
    @{ name = 'opens a second tab and unloads the first'; go = { Click-Library '#side [data-id=sites]'; Invoke-Library "setTimeout(()=>document.querySelector('[data-action=browse-site]').click(),200)" }; until = { $script:readerTabs.Count -eq 2 -and $script:readerTabs[0].lazy -and $script:readerTabs[1].ready } }
    @{ name = 'switches back and reloads it'; go = { Switch-ReaderTab -1 }; until = { $script:activeTab -eq $script:readerTabs[0] -and $script:activeTab.ready -and (Test-Page $script:view "document.images.length===12") } }
    @{ name = 'closes a tab'; go = { Save-Screen '8-two-tabs'; Close-ReaderTab $script:readerTabs[1] }; until = { $script:readerTabs.Count -eq 1 -and $script:activeTab } }
    @{ name = 'lists every chapter of a series'; go = {
        $script:queueGap = 0; $script:clicked = $false
        $address.Text = 'http://127.0.0.1:8123/manga/glass-garden/series.html'; $go.PerformClick() }; until = {
        if (!$script:clicked) { if (Test-Page $script:view "document.readyState==='complete'&&document.title==='Glass Garden'") { $script:clicked = $true; $allButton.PerformClick() }; $false }
        else { Test-Page $main "document.querySelectorAll('.choose input:checked').length===4&&document.querySelector('[name=series]').value==='Glass Garden'" } } }
    @{ name = 'saves them one after another'; go = { Save-Screen '8b-choose'; Invoke-Library "document.querySelector('[name=follow]').checked=true;document.querySelector('[data-start]').click()" }; until = {
        $numbers = @($script:offlineIndex.Values | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.titleId -eq 't0' -and @($_.pages).Count -eq 5 -and $_.missing -eq 0 } | ForEach-Object { $_.chapter })
        $numbers -contains 5 -and $numbers -contains 6 } }
    @{ name = 'stops and explains when the website refuses'; go = { Save-Screen '8c-downloads' }; until = { $script:queuePaused -and $script:queueReason -like 'The website refused*' -and $script:queueUrl -like '*chapter-7.html' -and (Test-Page $main "document.querySelector('.notice [data-action=queue-open]')") } }
    @{ name = 'keeps the list on disk'; until = { @(([System.IO.File]::ReadAllText($script:queuePath) | ConvertFrom-Json).entries).Count -eq 2 } }
    @{ name = 'resumes, and leaves out a chapter with one page'; go = { Save-Screen '8d-paused'; [System.IO.File]::WriteAllText((Join-Path $checkWork 'allow'), ''); Click-Library '[data-action=queue-resume]' }; until = {
        $script:queue.Count -eq 1 -and $script:queue[0].state -eq 'failed' -and $script:queue[0].detail -like 'Only 1 page*' -and !$script:queueJob -and $script:queueSaved -eq 3 } }
    @{ name = 'saves a new chapter by itself'; go = {
        $list = Join-Path $checkWork 'site\series.html'
        [System.IO.File]::WriteAllText($list, [System.IO.File]::ReadAllText($list).Replace('<ul>', '<ul><li><a href=/manga/glass-garden/chapter-9.html>Chapter 9</a></li>'))
        Click-Library '[data-action=follow-check]' }; until = { @($script:offlineUrls.Keys | Where-Object { $_ -like '*chapter-9.html' }).Count -eq 1 } }
    @{ name = 'leaves no unfinished files'; until = { !$script:queueJob -and @(Get-ChildItem -LiteralPath $script:offlineDir -Directory -Filter '.partial-*').Count -eq 0 -and $script:readerTabs.Count -eq 1 } }
    @{ name = 'changes theme'; go = { Set-ReaderWorkspaceVisible $false; Click-Library '#side [data-id=settings]'; Invoke-Library "setTimeout(()=>document.querySelector('[data-action=theme][data-id=paper]').click(),200)" }; until = { $form.BackColor.R -eq 233 } }
    @{ name = 'full screen works'; go = { Save-Screen '9-settings'; Toggle-ReaderFullscreen }; until = { if ($script:fullscreen) { Toggle-ReaderFullscreen }; !$script:fullscreen } }
)
$script:busyPicture = $false
function Save-OnceWhileBusy { if (!$script:busyPicture -and $offlineButton.Text -eq 'Stop saving' -and $statusLabel.Visible) { $script:busyPicture = $true; Save-Screen '3b-saving' } }
$checkTimer = New-Object System.Windows.Forms.Timer
$checkTimer.Interval = 120
$checkTimer.Add_Tick({
    if ($script:checkIndex -ge $steps.Count -or $script:checkFailed) { $checkTimer.Stop(); $form.Close(); return }
    $step = $steps[$script:checkIndex]
    try {
        if (!$script:checkStarted) { $script:checkStarted = $true; $script:probe = $null; $script:checkDeadline = [DateTime]::UtcNow.AddSeconds(40); if ($step.go) { & $step.go } }
        if (& $step.until) { Write-Check "ok    $($step.name)"; $script:checkIndex++; $script:checkStarted = $false; return }
        if ([DateTime]::UtcNow -lt $script:checkDeadline) { return }
        throw "timed out. Status line: '$($statusLabel.Text)'"
    } catch {
        Write-Check "FAIL  $($step.name): $($_.Exception.Message) $($_.InvocationInfo.PositionMessage)"
        Save-Screen 'failure'; $script:checkFailed = $true
    }
})
$checkTimer.Start()
$form.Add_FormClosed({
    if (!$script:checkFailed -and $script:checkIndex -ge $steps.Count) { Write-Check 'DONE' }
    foreach ($problem in $Error) { Write-Check "error seen: $($problem.Exception.Message) $($problem.InvocationInfo.PositionMessage)" }
})
'@)

$env:KOMANACRE_CHECK = $Output
$log = Join-Path $Output 'log.txt'
$server = Start-Process node -ArgumentList "`"$(Join-Path $work 'server.js')`"" -PassThru -WindowStyle Hidden
try {
    $process = Start-Process powershell.exe -ArgumentList "-NoProfile -STA -ExecutionPolicy Bypass -File `"$entry`"" -PassThru -RedirectStandardError (Join-Path $Output 'stderr.txt')
    if (!$process.WaitForExit(420000)) { $process.Kill(); Write-Host 'The app did not close.' }
} finally { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
if (Test-Path $log) { Get-Content $log | Write-Host }
Get-Content (Join-Path $Output 'stderr.txt') | Write-Host
$session = Join-Path $app 'reader-session.json'
$tabs = if (Test-Path $session) { @(([System.IO.File]::ReadAllText($session) | ConvertFrom-Json).tabs).Count } else { 0 }
Write-Host "Tabs kept for next time: $tabs"
if (!(Test-Path $log) -or !(Select-String -Path $log -Pattern '^DONE$' -Quiet) -or $tabs -ne 1) { exit 1 }
exit 0
