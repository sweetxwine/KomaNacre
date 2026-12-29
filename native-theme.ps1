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
        foreach ($button in @($back,$forward,$libraryButton,$go,$closeTab,$fullButton)) {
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
