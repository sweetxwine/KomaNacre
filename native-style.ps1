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
