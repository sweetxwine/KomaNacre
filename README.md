# KomaNacre

An app for Windows and Android for reading manga and manhwa: browse the sites you use in tabs, keep your place in a library, and save whole series to read without a connection.

## Install

Get the files from [Releases](https://github.com/sweetxwine/KomaNacre/releases).

**Windows 10 or 11:** run `KomaNacre-Setup-<version>.exe`. It installs for your account only and needs no administrator. The app is not signed with a paid certificate, so Windows may say "Windows protected your PC". Choose **More info**, then **Run anyway**.

**Android 8 or later:** open `KomaNacre-<version>.apk` on the device and allow installing from this source when Android asks.

**Coming from version 1 or 2 on Windows?** Choose **Bring in my old library** on the first screen. It looks in Downloads, Desktop and Documents for the old folder and copies the titles, history, websites, themes and saved chapters. The old folder is not changed. You need to sign in to websites again.

## Save a whole series

1. Open the page of a series, or any of its chapters, in a reader tab.
2. Choose **Save all**. KomaNacre finds the chapters and ticks the ones you do not have.
3. Choose **Save chapters**. They are saved one after another while you read or browse. **Downloads** shows the progress.

Tick **Save new chapters automatically** and the series is checked every six hours while the app is open. Unfinished downloads carry on the next time you start the app. If a website has no chapter list that can be read, you can save from the current chapter on, and KomaNacre follows the link to the next one.

**Save offline** (**Save** on Android) keeps only the chapter that is open.

What to expect:

- Downloads stop and tell you when a website refuses a page or wants to check who is visiting. Open the page in a tab, sign in or finish the check yourself, then choose **Resume**. KomaNacre never tries to get past a check.
- Locked and paid chapters are left out. Sites that draw pages in a protected way, such as MANGA Plus, cannot be saved.
- If a site shows a single page at a time, switch the site to its long strip or all pages view first.
- On Android, downloads use Wi-Fi only unless you change that in Settings. They go on while you use other apps, and stop if you swipe KomaNacre away.
- Saved chapters are for your own reading. Check a site's terms, and use its own download feature where it has one.

## Reading

- Long strip, single pages or two pages side by side, left to right or right to left.
- Auto scroll for long strips. On Windows press A, then + or - for the speed.
- On a phone, tap the middle to show or hide the bars, and tap the sides or swipe to turn pages.
- Your place is remembered, and finishing a chapter moves its library entry forward. Chapters can be deleted after reading, if you turn that on.
- Import CBZ or ZIP files, and export one chapter or a whole series as CBZ.

## Everything else

- Library with collections, status, ratings, favourites, notes and search.
- **Bookmark** stores the page in the current tab as your place in a series.
- Windows that a site opens without a click are blocked.
- Chapter alerts from RSS or Atom feeds, reading history and statistics.
- Six themes, plus your own.

## Your data

Everything stays on your device. There is no account. Windows keeps it in `%LOCALAPPDATA%\KomaNacre`, and uninstalling leaves that folder in place. On Android, uninstalling deletes it.

A backup of the library is written each day you make changes. To move to another device, use **Export library** in Settings and **Restore from file** on the other one. Chapters move as CBZ files.

Once a day the app asks GitHub whether a newer version exists.

KomaNacre opens websites you choose. Content belongs to its publishers and creators.

## Build it yourself

- Windows: install the .NET SDK and [Inno Setup 6](https://jrsoftware.org/isinfo.php), then run `windows/build.ps1`.
- Android: open `android` in Android Studio, or run `./gradlew assembleDebug` there.

See [architecture](docs/architecture.md) and [releasing](docs/releasing.md).
