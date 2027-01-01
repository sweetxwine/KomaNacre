$ink = [System.Drawing.Color]::FromArgb(20,20,30)
$surface = [System.Drawing.Color]::FromArgb(29,28,41)
$line = [System.Drawing.Color]::FromArgb(62,55,82)
$accent = [System.Drawing.Color]::FromArgb(170,139,250)
$textColor = [System.Drawing.Color]::FromArgb(239,235,250)
function Set-RoundedControl($control, $radius) {
    $applyShape = {
        param($sender, $eventArgs)
        if ($sender.Width -lt 2 -or $sender.Height -lt 2) { return }
        $shape = New-Object System.Drawing.Drawing2D.GraphicsPath
        $diameter = [int][Math]::Min($radius * 2, [Math]::Min($sender.Width, $sender.Height))
        $shape.AddArc(0,0,$diameter,$diameter,180,90)
        $shape.AddArc(($sender.Width-$diameter-1),0,$diameter,$diameter,270,90)
        $shape.AddArc(($sender.Width-$diameter-1),($sender.Height-$diameter-1),$diameter,$diameter,0,90)
        $shape.AddArc(0,($sender.Height-$diameter-1),$diameter,$diameter,90,90)
        $oldRegion = $sender.Region
        $sender.Region = New-Object System.Drawing.Region($shape)
        if ($oldRegion) { $oldRegion.Dispose() }
        $shape.Dispose()
    }.GetNewClosure()
    $control.Add_SizeChanged($applyShape)
    & $applyShape $control $null
}
function Set-ReaderButtonStyle($button, $primary = $false) {
    $button.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $button.FlatAppearance.BorderSize = 0
    $button.BackColor = if ($primary) { $accent } else { $surface }
    $button.ForeColor = if ($primary) { $ink } else { $textColor }
    $button.FlatAppearance.MouseOverBackColor = if ($primary) { [System.Drawing.Color]::FromArgb(193,170,255) } else { $line }
    $button.FlatAppearance.MouseDownBackColor = $line
    $button.Font = New-Object System.Drawing.Font('Segoe UI Semibold',10)
    $button.Cursor = [System.Windows.Forms.Cursors]::Hand
    $button.Margin = New-Object System.Windows.Forms.Padding(4,5,4,5)
    Set-RoundedControl $button 9
}
function Set-NativePalette($palette) {
    try {
        foreach ($key in @('bg','side','panel','line','accent','text')) {
            if ([string]$palette.$key -notmatch '^#[0-9a-fA-F]{6}$') { return }
        }
        $script:ink = [System.Drawing.ColorTranslator]::FromHtml($palette.bg)
        $script:surface = [System.Drawing.ColorTranslator]::FromHtml($palette.panel)
        $script:line = [System.Drawing.ColorTranslator]::FromHtml($palette.line)
        $script:accent = [System.Drawing.ColorTranslator]::FromHtml($palette.accent)
        $script:textColor = [System.Drawing.ColorTranslator]::FromHtml($palette.text)
        $form.BackColor = $ink
        $bar.BackColor = $ink
        $tabBar.BackColor = $surface
        $tabBrand.ForeColor = $accent
        $address.BackColor = $surface
        $address.ForeColor = $textColor
        $readerHost.BackColor = $ink
        $statusLabel.BackColor = $surface
        $statusLabel.ForeColor = $textColor
        foreach ($button in @($back,$forward,$reload,$libraryButton,$go,$offlineButton,$allButton,$closeTab,$fullButton)) {
            $button.BackColor = $surface
            $button.ForeColor = $textColor
            $button.FlatAppearance.MouseOverBackColor = $line
        }
        $save.BackColor = $accent
        $save.ForeColor = $ink
        foreach ($tab in $script:readerTabs) {
            $tab.button.BackColor = if ($tab -eq $script:activeTab) { $accent } else { $line }
            $tab.button.ForeColor = if ($tab -eq $script:activeTab) { $ink } else { $textColor }
            $tab.button.FlatAppearance.MouseOverBackColor = $line
        }
    } catch { }
}
