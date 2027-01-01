# KomaNacre

A Windows app for reading manga and manhwa: browse the sites you use in tabs, keep your place in a library, and save chapters to read without a connection.

## Start

1. Download or clone this repository.
2. Double-click **Start KomaNacre.cmd**.

The first launch downloads Microsoft's WebView2 SDK from NuGet, so it needs an internet connection once. Most Windows 10 and 11 computers already have the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/); install it if the app asks. Node.js is not needed.

**Coming from an older copy?** Choose **Bring in my old library** on the first screen. It finds the daily backups of KomaNacre folders beside this one and copies the titles, history, websites and themes. The old folder is not changed.

## Saving chapters offline

1. Open a chapter in a reader tab.
2. Choose **Save offline** in the toolbar and keep the tab open until the line at the bottom says it is saved.
3. Read it under **Saved offline**, as a long strip or as pages in either direction. Your place is remembered, and finishing a chapter moves its library entry forward.

### A whole series

1. Open the page of a series, or any of its chapters, in a reader tab.
2. Choose **Save all**. KomaNacre finds the chapters and ticks the ones you do not have.
3. Choose **Save chapters**. They are saved one after another while you read or browse. **Downloads** shows the progress, and lets you pause, cancel or try again.

Tick **Save new chapters automatically** and the series is checked every six hours while the app is open. Unfinished downloads carry on the next time you start KomaNacre.

If a website has no chapter list that can be read, you can save from the current chapter on. KomaNacre then follows the link to the next chapter.

Downloads stop and tell you when a website refuses a page or wants to check who is visiting. Open the page in a tab, sign in or finish the check yourself, then choose **Resume**. Locked chapters are left out.

You can also import CBZ or ZIP files, and export one chapter or a whole series as CBZ.

What to expect:

- If a site shows a single page at a time, switch the site to its long strip or all pages view first.
- Save offline keeps the images the page has already shown you and does not request them again. Save all opens each chapter once, with a few seconds between them. It does not unlock paid chapters or get around protected readers. Sites that draw pages in a protected way, such as MANGA Plus, are expected to report that the chapter cannot be saved.
- Images inside an embedded frame are not found.
- Saved chapters are for your own reading. Check a site's terms, and use its own download feature where it has one.

Chapters are ordinary image files in the `offline` folder. They are not part of the daily library backup, so copy that folder yourself if you want to keep them.

## Everything else

- Library with collections, status, ratings, favourites, notes and search.
- **Bookmark** (Ctrl+S) stores the page in the current tab as your place in a series.
- Auto scroll for long strips: press A, then + or - for the speed.
- Windows that a site opens without a click are blocked.
- Chapter alerts from RSS or Atom feeds, reading history and statistics.
- Six themes, plus your own.
- Daily library backups in `KomaNacre Backups`.
- Shortcuts are listed in Settings. F11 is full screen and Ctrl+K searches.

See [memory and graphics](docs/performance.md) for tab unloading and software rendering, and [architecture](docs/architecture.md) for how the code fits together.

## Your data

Everything stays in this folder and is excluded from Git: the browser profile (`.mangahaven-data`), open tabs (`reader-session.json`), unfinished downloads (`offline-queue.json`), backups and saved chapters.

`npm start` runs a limited browser version on Node.js 18 or later. It has no reader tabs or offline saving.

KomaNacre opens websites you choose. Content belongs to its publishers and creators.
