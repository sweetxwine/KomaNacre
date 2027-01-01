# The Bookmark button: reads the page's title and cover, then hands them to the library.
$script:metadataScript = [System.IO.File]::ReadAllText((Join-Path $pageScripts 'metadata.js'))
$script:metadataTask = $null
$script:saveContext = $null
function Complete-Bookmark($metadata) {
    $save.Enabled = $true
    Set-ReaderWorkspaceVisible $false
    Send-App 'bookmark-page' @{
        url = $script:saveContext.url
        site = $script:saveContext.site
        title = $script:saveContext.title
        metadata = $metadata
    }
}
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
    $script:metadataTask = $null
    Complete-Bookmark $metadata
})
$save.Add_Click({
    if (!$script:currentUrl) { return }
    $script:saveContext = @{ url = $script:currentUrl; site = $script:readerContext.site; title = $script:readerContext.title }
    $save.Enabled = $false
    try {
        $script:metadataDeadline = [DateTime]::UtcNow.AddSeconds(5)
        $script:metadataTask = $script:view.CoreWebView2.ExecuteScriptAsync($script:metadataScript)
        $metadataTimer.Start()
    } catch {
        $script:metadataTask = $null
        Complete-Bookmark $null
    }
})
