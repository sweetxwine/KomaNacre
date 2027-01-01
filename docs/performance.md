# Memory and graphics on Windows

## Tabs

**Settings, Reader preferences, Keep only the current tab loaded** is on by default. Switching tabs saves the scroll position, unloads the old page and loads the new one. Websites can lose state that is not in their address. Turn it off to keep pages alive: hidden tabs are then suspended after 30 seconds, and can be unloaded after five minutes.

A tab that is saving a chapter stays loaded until it finishes. Downloads use one extra page, which is closed a minute after the last chapter.

**Memory report** shows the private memory of the WebView2 processes. This differs from the figure in Task Manager.

## Graphics

Hardware acceleration is the default. For graphics problems, turn on **Software rendering** in Settings and restart, or start `KomaNacre.exe --software-rendering` once. It can use more CPU and make scrolling slower.

**Lightweight interface** removes the slanted panels, textures and motion from KomaNacre itself. It does not change websites.
