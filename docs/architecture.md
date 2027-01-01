# Architecture

| Folder | What it holds |
| --- | --- |
| `KomaNacre.ps1` | Entry point. Loads the files in `native/` in order. |
| `native/` | The Windows host in PowerShell and WinForms: window, tabs, session, memory, backups, feeds, saved chapters. |
| `page/` | Scripts that run inside website tabs: title and cover, scroll position, reading preferences, chapter images. |
| `public/` | The library interface. Plain ES modules with no build step. |
| `tests/` | `npm test` for library logic. `browser_check.py` drives the interface and page collector in Chrome. |

## Messages

`public/js/bridge.js` and `native/bridge.ps1` are the two ends of one channel. The interface posts `{ action }` and Windows answers with `{ type }`. Website tabs use a separate handler that accepts only tab switching, search, bookmark and full screen, because any website can post to it.

The interface is served from `https://app.komanacre.example` and saved chapters from `https://offline.komanacre.example`. Both are folder mappings that exist only in the library view, so websites cannot read them.

## Saving a chapter

1. `page/collect-pages.js` waits for the page's images to load and lists those in the element that holds most of the chapter. Canvas and blob images are reported as protected.
2. `native/offline.ps1` asks the browser for each loaded image with `Page.getResourceContent`. This makes no new request.
3. Each image is checked by its file signature and written to `offline/.partial-<id>`.
4. `chapter.json` is written last and the folder is renamed to `offline/<id>`. Interrupted saves are removed at the next start.

## Stored data

Library data keeps the 1.x storage keys and backup format. `store.js` checks and fills in everything it loads, so older backups work.

## Scripts in website tabs

Use `Invoke-PageScript` and never `ExecuteScriptAsync` in reader tabs. WebView2 treats the second as a click by the person, and a page can then open advert windows.
