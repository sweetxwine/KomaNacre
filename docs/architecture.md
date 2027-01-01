# Architecture

One interface and one set of page scripts, with a small native app around them on each platform.

| Folder | What it holds |
| --- | --- |
| `public/` | The library, reader and download queue. Plain ES modules with no build step. |
| `page/` | Scripts that run inside websites: title and cover, scroll position, reading preferences, chapter list, chapter images. |
| `windows/` | The Windows app in C# with WebView2, and its installer. |
| `android/` | The Android app in Java with the system WebView. No libraries. |
| `tests/` | `npm test` for logic, `browser_check.py` for the interface in Chrome, `app_check.py` for the real apps. |

## Messages

`public/js/bridge.js` is the page's end of the channel. The page sends `{ action }` and the app answers with `{ type }`. The other ends are `HandleMessage` in `windows/Services.cs` and `handle` in `MainActivity.java`.

The interface is served from `https://app.komanacre.example` and saved chapters from `https://offline.komanacre.example`. Both exist only inside the library view, so websites cannot read them. On Windows, website tabs can send a few harmless messages, such as switching tabs. On Android they have no bridge at all.

## Downloads

1. **Save all** runs `page/find-chapters.js` in the tab. It groups links by the part of the address in front of the chapter number, reads further list pages of the same website, and marks chapters that look locked.
2. `public/js/plan.js` decides which chapters are new, and `public/js/downloads.js` shows the chooser and the Downloads page.
3. `public/js/queue.js` holds the queue and every rule about it: the order, the pause of four to six seconds between chapters, when to wait, when to try again, and when to stop. It sends `job-start` for one address at a time.
4. The worker (`Worker.cs`, `Worker.java`) opens that address in a page behind the library, runs `page/collect-pages.js`, stores the images and answers with `job-done` and an outcome: `ready`, `failed`, `refused`, `limited`, `offline`, `metered` or `space`.

The app stores the queue in `download-queue.json` after every change, and hands it back when the page says `hello`. Browser storage can take a minute to reach the disk, so a crash would lose it.

Timing goes through the app (`wake`), because browsers slow down timers in pages that are not visible.

Windows asks the browser for each image it has already loaded (`Page.getResourceContent`), so nothing is requested twice. Android has no such call, so the app requests the images again with the page's own cookies, browser name and referrer.

Once a chapter is open its page cannot navigate elsewhere, so adverts cannot replace it. A refusal or a visitor check pauses the queue.

## Stored data

Library data keeps the 1.x storage keys and backup format. `store.js` checks and fills in everything it loads, so older backups work. A chapter is a folder with its images and a `chapter.json`, written as `.partial-<id>` and renamed when complete. The format is the same on both platforms.

## Scripts in website tabs on Windows

Use `PageTools.Run` and never `ExecuteScriptAsync`. WebView2 treats the second as a click by the person, and a page can then open advert windows.
