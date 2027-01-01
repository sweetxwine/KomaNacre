# Messages between the library view and Windows. The app posts { action }, and gets { type } back.
function Send-AppJson($json) {
    if ($main.CoreWebView2) { $main.CoreWebView2.PostWebMessageAsJson($json) }
}
function Send-App($type, $body = @{}) {
    $message = @{} + $body
    $message.type = $type
    Send-AppJson (ConvertTo-Json -InputObject $message -Depth 12 -Compress)
}
function Send-RenderingMode($saved, $errorText) {
    Send-App 'rendering-mode' @{ preferred = $script:preferredSoftwareRendering; active = $script:softwareRendering; saved = $saved; error = $errorText }
}
function Set-ReaderPreferences($p) {
    $script:readerPrefs = @{
        zoom = [Math]::Max(75, [Math]::Min(200, [int]$p.zoom))
        size = if ($p.size -in @('original','width','height')) { $p.size } else { 'original' }
        direction = if ($p.direction -in @('ltr','rtl','vertical')) { $p.direction } else { 'ltr' }
        discardIdle = [bool]$p.discardIdle
        discardOnSwitch = ($p.discardOnSwitch -ne $false)
    }
    foreach ($tab in $script:readerTabs) { Apply-ReaderPreferences $tab.control }
}
function Handle-AppMessage($message) {
    if (([string]$message.action).StartsWith('offline-')) { $null = Handle-OfflineMessage $message; return }
    if (([string]$message.action).StartsWith('queue-')) { Handle-QueueMessage $message; return }
    switch ($message.action) {
        'open-reader' {
            $uri = Get-WebAddress $message.url
            if (!$uri) { return }
            Set-ReaderWorkspaceVisible $true $false
            Open-ReaderTab $uri.AbsoluteUri @{ site = $message.site; title = $message.title } $message.name
        }
        'show-tabs' {
            if ($script:readerTabs.Count -gt 0) { Set-ReaderWorkspaceVisible $true }
            else { Send-App 'offline-message' @{ text = 'No tabs are open. Open a website or a title first.' } }
        }
        'next-tab' { if ($script:readerTabs.Count) { Switch-ReaderTab 1; Set-ReaderWorkspaceVisible $true } }
        'previous-tab' { if ($script:readerTabs.Count) { Switch-ReaderTab -1; Set-ReaderWorkspaceVisible $true } }
        'toggle-fullscreen' { Toggle-ReaderFullscreen }
        'exit-fullscreen' { if ($script:fullscreen) { Toggle-ReaderFullscreen } }
        'set-theme' { Set-NativePalette $message.palette; Update-OfflineButton }
        'reader-preferences' { Set-ReaderPreferences $message.preferences }
        'memory-report' { Show-ReaderMemoryReport }
        'backup-workspace' { Save-AutomaticBackup $message.backup }
        'open-backups' {
            [System.IO.Directory]::CreateDirectory($script:backupDir) | Out-Null
            Start-Process -FilePath $script:backupDir
        }
        'find-workspaces' { Find-Workspaces }
        'load-workspace' { Send-Workspace ([int]$message.index) }
        'check-feeds' { Start-ChapterFeedCheck $message.feeds }
        'notify-chapters' {
            $script:notificationIcon.BalloonTipTitle = 'KomaNacre'
            $script:notificationIcon.BalloonTipText = "New chapters found: $([int]$message.count)"
            $script:notificationIcon.ShowBalloonTip(4000)
        }
        'get-rendering-mode' { Send-RenderingMode $false '' }
        'set-rendering-mode' {
            try {
                if ($message.softwareRendering -isnot [bool]) { return }
                Write-FileSafely $script:graphicsSettingsPath (@{ softwareRendering = $message.softwareRendering } | ConvertTo-Json)
                $script:preferredSoftwareRendering = $message.softwareRendering
                Send-RenderingMode $true ''
            } catch { Send-RenderingMode $false 'The rendering setting could not be saved.' }
        }
    }
}
