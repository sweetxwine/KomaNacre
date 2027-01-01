# The main window: the library view, and a reader panel with tabs, a toolbar and the web pages.
$script:graphicsSettingsPath = Join-Path $root 'graphics-settings.json'
$script:preferredSoftwareRendering = $false
try {
    if (Test-Path -LiteralPath $script:graphicsSettingsPath) {
        $graphicsSettings = [System.IO.File]::ReadAllText($script:graphicsSettingsPath) | ConvertFrom-Json
        $script:preferredSoftwareRendering = ($graphicsSettings.softwareRendering -eq $true)
    }
} catch { }
$script:softwareRendering = if ($null -ne $requestedSoftwareRendering) { $requestedSoftwareRendering } else { $script:preferredSoftwareRendering }

$form = New-Object System.Windows.Forms.Form
$form.Text = if ($script:softwareRendering) { 'KomaNacre (software rendering)' } else { 'KomaNacre' }
$form.Width = 1320
$form.Height = 860
$form.StartPosition = 'CenterScreen'
$form.BackColor = $ink
$form.MinimumSize = New-Object System.Drawing.Size(1090,560)
$form.Font = New-Object System.Drawing.Font('Segoe UI',10)
$main = New-Object Microsoft.Web.WebView2.WinForms.WebView2
$main.Dock = 'Fill'
$form.Controls.Add($main)
$panel = New-Object System.Windows.Forms.Panel
$panel.Dock = 'Fill'
$panel.Visible = $false
$form.Controls.Add($panel)

# Docking runs from the last control added to the first. The page area is added first so that it
# gets the space left under the tabs and toolbar, and nothing covers the top of a website.
$readerHost = New-Object System.Windows.Forms.Panel
$readerHost.Dock = 'Fill'
$readerHost.BackColor = $ink
$panel.Controls.Add($readerHost)
$view = New-Object Microsoft.Web.WebView2.WinForms.WebView2
$view.Dock = 'Fill'
$readerHost.Controls.Add($view)

$statusLabel = New-Object System.Windows.Forms.Label
$statusLabel.Dock = 'Bottom'
$statusLabel.Height = 32
$statusLabel.Visible = $false
$statusLabel.UseMnemonic = $false
$statusLabel.AutoEllipsis = $true
$statusLabel.TextAlign = 'MiddleLeft'
$statusLabel.Padding = New-Object System.Windows.Forms.Padding(14,0,14,0)
$statusLabel.BackColor = $surface
$statusLabel.ForeColor = $textColor
$panel.Controls.Add($statusLabel)

$bar = New-Object System.Windows.Forms.FlowLayoutPanel
$bar.Dock = 'Top'
$bar.Height = 55
$bar.WrapContents = $false
$bar.BackColor = $ink
$bar.Padding = New-Object System.Windows.Forms.Padding(10,5,10,4)
$panel.Controls.Add($bar)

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
$tabBrand.Height = 36
$tabBar.Controls.Add($tabBrand)
$panel.Controls.Add($tabBar)

$toolTip = New-Object System.Windows.Forms.ToolTip
function Add-ReaderButton($label, $width, $hint = '') {
    $button = New-Object System.Windows.Forms.Button
    $button.Text = $label
    $button.Width = $width
    $button.Height = 34
    Set-ReaderButtonStyle $button ($label -eq 'Bookmark')
    if ($hint) { $toolTip.SetToolTip($button, $hint) }
    $bar.Controls.Add($button)
    return $button
}
$libraryButton = Add-ReaderButton 'Library' 76 'Return to your library'
$back = Add-ReaderButton 'Back' 62
$forward = Add-ReaderButton 'Forward' 80
$reload = Add-ReaderButton 'Reload' 72
$address = New-Object System.Windows.Forms.TextBox
$address.Width = 420
$address.BackColor = $surface
$address.ForeColor = $textColor
$address.Font = New-Object System.Drawing.Font('Segoe UI',11)
$address.Margin = New-Object System.Windows.Forms.Padding(12,8,8,0)
$address.BorderStyle = 'FixedSingle'
$bar.Controls.Add($address)
Set-RoundedControl $address 7
$go = Add-ReaderButton 'Go' 44
$save = Add-ReaderButton 'Bookmark' 92 'Save this page as your place in a series (Ctrl+S)'
$offlineButton = Add-ReaderButton 'Save offline' 124 'Keep the chapter on this page on this computer'
$allButton = Add-ReaderButton 'Save all' 84 'Find every chapter of this series and save them one after another'
$closeTab = Add-ReaderButton 'Close tab' 84 'You can also middle-click a tab'
$fullButton = Add-ReaderButton 'Full screen' 96 'F11'
function Resize-AddressBox {
    $used = $bar.Padding.Horizontal + $address.Margin.Horizontal
    foreach ($control in $bar.Controls) {
        if ($control -ne $address) { $used += $control.Width + $control.Margin.Horizontal }
    }
    $address.Width = [Math]::Max(100, $bar.ClientSize.Width - $used)
}
$bar.Add_SizeChanged({ Resize-AddressBox })

# A line of feedback under the page. It clears itself unless work is still going on.
$statusTimer = New-Object System.Windows.Forms.Timer
$statusTimer.Interval = 9000
$statusTimer.Add_Tick({ $statusTimer.Stop(); $statusLabel.Visible = $false })
function Show-ReaderStatus($text, $keep = $false) {
    $statusTimer.Stop()
    $statusLabel.Text = $text
    $statusLabel.Visible = $true
    if (!$keep) { $statusTimer.Start() }
}
