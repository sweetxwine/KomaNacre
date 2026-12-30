# Graphics comparison

This copy has an independent profile. Close its window before switching between launch modes.

- **Start KomaNacre.cmd** uses the rendering mode selected under **Settings → Rendering mode**. Restart the app after changing it. Hardware acceleration is the default.
- **Start KomaNacre Software Test.cmd** explicitly requests software rendering for troubleshooting, regardless of the saved preference. WebView2 may still start a GPU process. Software rendering can increase CPU and system RAM usage and can make scrolling slower.

The lightweight interface removes decorative artwork, shadows and transitions from KomaNacre's own interface. It does not change the contents of websites you visit.

Use **Settings → Memory report** to compare the same chapter and tab count in both modes. The report measures process private system memory, not dedicated GPU memory. Task Manager may show different working-set figures.

Microsoft recommends hardware acceleration for normal use. The software test uses a WebView2 browser flag for troubleshooting, and behavior can vary across runtime versions.

See [Microsoft's performance guidance](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/performance).
