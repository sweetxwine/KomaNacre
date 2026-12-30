# KomaNacre

This is an independent graphics workspace. See [Graphics comparison](GRAPHICS.md) and [Performance notes](PERFORMANCE.md) for rendering options and memory controls.

A Windows desktop workspace for browsing manga and manhwa sites, keeping a library, and resuming reading.

## Get started

1. Download or clone this repository.
2. Install the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) if it is not already installed.
3. Double-click **Start KomaNacre.cmd**.

The first launch downloads the Microsoft WebView2 SDK package from NuGet. Windows PowerShell and an internet connection are required. Node.js is optional.

## Features

- Browse sites in desktop reader tabs and save chapter links to your library.
- Resume open tabs and supported scroll positions on launch.
- Organize titles into collections and track chapter progress.
- Customize colors, reader sizing and reading direction.
- View reading statistics, configure RSS or Atom chapter alerts, and restore daily backups.
- Use F11 for fullscreen, Ctrl+K for library search, Ctrl+Tab to switch reader tabs, and Ctrl+S to save a page.

Reader settings and scroll restoration depend on the website's layout. Some readers do not expose their current page position. Chapter alerts require a feed you add under Settings.

## Local data

The desktop app creates a WebView profile, session file, and backup folder locally. These are excluded from Git. Your library and browsing data stay on your computer.

The optional browser version can be started with `npm start` using Node.js 18 or later. It has limited access to navigation inside other websites.

KomaNacre opens websites you choose. Content belongs to its respective publishers and creators.
