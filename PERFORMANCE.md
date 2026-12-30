# Low-memory workspace

Launch **Start KomaNacre.cmd** from this folder. This copy uses its own profile, session and backups. It does not change the original app.

## Default behavior

**Keep only the active reader loaded** is enabled under Settings → Reader preferences. Switching tabs saves the available scroll position, releases the previous WebView, and then loads the selected tab. Returning to a tab reloads its URL. A site may lose in-page state that it does not expose through its URL or scroll position.

Turn this option off if preserving a live page matters more than memory. In that mode, hidden tabs are eligible for WebView2 suspension after 30 seconds. The optional five-minute release setting also applies in that mode.

## Measuring

Use **Settings → Memory report** to see the process group's private memory estimate, loaded and unloaded reader counts, and the largest WebView2 process types. This differs from Task Manager's working set. Compare the same site and tab count after switching between tabs.

WebView2 has browser, GPU, utility and renderer processes even with one active reader. Large webtoon images and site scripts can still consume significant memory. Actual savings vary by site and runtime.
