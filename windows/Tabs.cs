using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace KomaNacre
{
    /// <summary>Reader tabs: opening, unloading and restoring them, and the toolbar actions on the current one.</summary>
    partial class MainForm
    {
        sealed class Tab
        {
            public string Url, Label, Site = "", Title = "";
            public Button Button;
            public WebView2 View;
            public bool Ready, Busy;
            public JToken Position, Restore;
            public DateTime? HiddenSince;
        }
        static readonly string PositionScript = Files.PageScript("position.js"), RestoreScript = Files.PageScript("restore-position.js"), PreferenceScript = Files.PageScript("preferences.js"), MetadataScript = Files.PageScript("metadata.js");
        const string KeyScript = "if (!window.__komaKeys) { window.__komaKeys = true; window.addEventListener('keydown', e => { if (e.key === 'F11' || e.key === 'Escape') { if (e.key === 'F11') e.preventDefault(); window.chrome.webview.postMessage(JSON.stringify({ action: e.key === 'F11' ? 'toggle-fullscreen' : 'exit-fullscreen' })); } else if (e.ctrlKey && !e.altKey && ['s', 'k', 'Tab'].includes(e.key)) { e.preventDefault(); window.chrome.webview.postMessage(JSON.stringify({ action: e.key === 's' ? 'bookmark' : e.key === 'k' ? 'search-library' : e.shiftKey ? 'previous-tab' : 'next-tab' })); } }, true); }";
        readonly List<Tab> tabs = new List<Tab>();
        readonly System.Windows.Forms.Timer sessionTimer = new System.Windows.Forms.Timer { Interval = 10000 };
        Tab active;
        bool readerShown;
        string lastSession = "";
        JObject preferences = new JObject { ["zoom"] = 100, ["size"] = "original", ["direction"] = "ltr", ["discardIdle"] = false, ["discardOnSwitch"] = true };
        CancellationTokenSource pageSave, chapterScan;

        CoreWebView2 Core => active != null && active.Ready ? active.View?.CoreWebView2 : null;
        bool UnloadOnSwitch => (bool?)preferences["discardOnSwitch"] != false;

        Tab AddTab(string url, string site, string title, string label)
        {
            var tab = new Tab { Url = url, Site = site ?? "", Title = title ?? "" };
            tab.Button = new Button { Width = S(172), Height = S(32), UseMnemonic = false, AutoEllipsis = true, TextAlign = ContentAlignment.MiddleLeft };
            Style(tab.Button);
            SetLabel(tab, label);
            tab.Button.Click += (s, e) => SelectTab(tab);
            tab.Button.MouseUp += (s, e) => { if (e.Button == MouseButtons.Middle) CloseTab(tab); };
            tabBar.Controls.Add(tab.Button);
            tabs.Add(tab);
            PaintTab(tab);
            return tab;
        }
        void SetLabel(Tab tab, string label)
        {
            label = (label ?? "").Trim();
            if (label.Length == 0) label = "Reader";
            tab.Label = tab.Button.Text = label.Substring(0, Math.Min(80, label.Length));
            hints.SetToolTip(tab.Button, tab.Label);
        }
        void PaintTab(Tab tab)
        {
            tab.Button.BackColor = tab == active ? accent : line;
            tab.Button.ForeColor = tab == active ? ink : text;
            tab.Button.FlatAppearance.MouseOverBackColor = tab == active ? accent : surface;
        }
        void OpenTab(string url, string site, string title, string label)
        {
            var tab = tabs.FirstOrDefault(t => t.Url == url);
            if (tab == null) tab = AddTab(url, site, title, label);
            else if (!string.IsNullOrEmpty(title)) { tab.Site = site ?? ""; tab.Title = title; }
            ShowReader(true, false);
            SelectTab(tab);
        }
        void SelectTab(Tab tab)
        {
            var before = active;
            active = tab;
            if (before != null && before != tab) Hide(before);
            foreach (var other in tabs) { PaintTab(other); if (other.View != null) other.View.Visible = other == tab; }
            address.Text = tab.Url;
            UpdateSaveButton();
            tab.HiddenSince = null;
            if (!readerShown) return;
            if (tab.View == null) Open(tab); else Wake(tab);
        }
        static void Wake(Tab tab)
        {
            try { if (tab.Ready && tab.View.CoreWebView2.IsSuspended) tab.View.CoreWebView2.Resume(); } catch (Exception) { }
        }
        void CloseTab(Tab tab)
        {
            if (tab == null) return;
            var index = tabs.IndexOf(tab);
            if (tab == active) { pageSave?.Cancel(); chapterScan?.Cancel(); }
            tabs.Remove(tab);
            tab.Button.Dispose();
            tab.Ready = false;
            tab.View?.Dispose();
            tab.View = null;
            if (tab != active) return;
            active = null;
            if (tabs.Count > 0) SelectTab(tabs[Math.Min(index, tabs.Count - 1)]); else ShowReader(false);
        }
        void SwitchTab(int step)
        {
            if (tabs.Count > 0) SelectTab(tabs[(tabs.IndexOf(active) + step + tabs.Count) % tabs.Count]);
        }
        void ShowReader(bool show, bool select = true)
        {
            if (show == readerShown) { if (show && select && active != null) SelectTab(active); return; }
            readerShown = show;
            reader.Visible = show;
            if (show) reader.BringToFront(); else library.BringToFront();
            try { if (libraryReady) library.CoreWebView2.MemoryUsageTargetLevel = show ? CoreWebView2MemoryUsageTargetLevel.Low : CoreWebView2MemoryUsageTargetLevel.Normal; } catch (Exception) { }
            if (show && select && active != null) SelectTab(active);
            else if (!show && active != null) Hide(active);
            if (!show) library.Focus();
        }
        /// <summary>Remembers the place in a page that is no longer on screen, then unloads it to give its memory back.</summary>
        async void Hide(Tab tab)
        {
            tab.HiddenSince = DateTime.UtcNow;
            await RememberPlace(tab);
            if (UnloadOnSwitch) Unload(tab);
        }
        bool OnScreen(Tab tab) => readerShown && tab == active;
        void Unload(Tab tab)
        {
            // A page that is being saved or read for its chapters is needed until that ends.
            if (OnScreen(tab) || tab.Busy || !tab.Ready) return;
            tab.Restore = tab.Position;
            tab.Ready = false;
            tab.View.Dispose();
            tab.View = null;
        }
        async Task RememberPlace(Tab tab)
        {
            if (tab == null || !tab.Ready) return;
            try
            {
                var url = tab.Url;
                var task = PageTools.Run(tab.View.CoreWebView2, PositionScript);
                if (await Task.WhenAny(task, Task.Delay(1500)) == task && tab.Url == url) tab.Position = await task;
            }
            catch (Exception) { }
        }

        async void Open(Tab tab)
        {
            var view = tab.View = new WebView2 { Dock = DockStyle.Fill };
            pageHost.Controls.Add(view);
            view.BringToFront();
            try { await view.EnsureCoreWebView2Async(environment); }
            catch (Exception)
            {
                if (tab.View != view) return;
                view.Dispose();
                tab.View = null;
                Status("The page could not be opened. Select the tab to try again.");
                return;
            }
            if (tab.View != view || view.IsDisposed) return;
            tab.Ready = true;
            view.Visible = tab == active;
            Register(tab, view.CoreWebView2);
            view.CoreWebView2.Navigate(tab.Url);
            if (!OnScreen(tab) && UnloadOnSwitch) Unload(tab);
        }
        void Register(Tab tab, CoreWebView2 core)
        {
            core.NavigationCompleted += async (s, e) =>
            {
                try
                {
                    await PageTools.Run(core, KeyScript);
                    if (!e.IsSuccess) return;
                    ApplyPreferences(tab);
                    if (tab.Restore == null) return;
                    var place = tab.Restore;
                    tab.Restore = null;
                    await PageTools.Run(core, $"({RestoreScript})({place.ToString(Formatting.None)})");
                }
                catch (Exception) { }
            };
            // Websites can post these messages too, so only harmless actions are accepted here.
            core.WebMessageReceived += (s, e) =>
            {
                if (!OnScreen(tab)) return;
                string action;
                try { action = (string)JObject.Parse(e.TryGetWebMessageAsString())["action"]; } catch (Exception) { return; }
                switch (action)
                {
                    case "toggle-fullscreen": ToggleFullScreen(); break;
                    case "exit-fullscreen": if (isFullScreen) ToggleFullScreen(); break;
                    case "next-tab": SwitchTab(1); break;
                    case "previous-tab": SwitchTab(-1); break;
                    case "bookmark": BookmarkPage(); break;
                    case "search-library": ShowReader(false); Send("search-library"); break;
                }
            };
            core.DocumentTitleChanged += (s, e) => { if (!string.IsNullOrEmpty(core.DocumentTitle)) SetLabel(tab, core.DocumentTitle); };
            core.SourceChanged += (s, e) =>
            {
                if (core.Source == "about:blank") return;
                if (tab.Url != core.Source) tab.Position = null;
                tab.Url = core.Source;
                if (tab != active) return;
                address.Text = tab.Url;
                UpdateSaveButton();
            };
            core.NewWindowRequested += (s, e) =>
            {
                e.Handled = true;
                // Windows that a page opens by itself, without a click, are almost always adverts.
                var uri = e.IsUserInitiated ? Files.WebAddress(e.Uri) : null;
                if (uri != null) OpenTab(uri.AbsoluteUri, tab.Site, "", "New page");
            };
        }
        void ApplyPreferences(Tab tab)
        {
            if (!tab.Ready) return;
            try
            {
                tab.View.ZoomFactor = (double)preferences["zoom"] / 100;
                _ = PageTools.Run(tab.View.CoreWebView2, $"({PreferenceScript})({preferences.ToString(Formatting.None)})").ContinueWith(t => t.Exception);
            }
            catch (Exception) { }
        }
        void SetPreferences(JObject p)
        {
            string OneOf(string key, params string[] allowed) => allowed.Contains((string)p[key]) ? (string)p[key] : allowed[0];
            preferences = new JObject
            {
                ["zoom"] = Math.Max(75, Math.Min(200, (int)(double)p["zoom"])), ["size"] = OneOf("size", "original", "width", "height"), ["direction"] = OneOf("direction", "ltr", "rtl", "vertical"),
                ["discardIdle"] = (bool?)p["discardIdle"] == true, ["discardOnSwitch"] = (bool?)p["discardOnSwitch"] != false
            };
            foreach (var tab in tabs) ApplyPreferences(tab);
        }
        void GoToAddress()
        {
            var typed = address.Text.Trim();
            if (typed.Length > 0 && !typed.Contains("://")) typed = "https://" + typed;
            var uri = Files.WebAddress(typed);
            if (uri == null) Status("Enter a web address, such as https://www.webtoons.com.");
            else Core?.Navigate(uri.AbsoluteUri);
        }

        // --- Session and memory ---
        async void EveryTenSeconds()
        {
            if (readerShown) await RememberPlace(active);
            SaveSession();
            foreach (var tab in tabs.ToArray())
            {
                if (!tab.Ready || OnScreen(tab) || tab.Busy || tab.HiddenSince == null) continue;
                var hidden = (DateTime.UtcNow - tab.HiddenSince.Value).TotalSeconds;
                if (UnloadOnSwitch || (hidden >= 300 && (bool)preferences["discardIdle"])) Unload(tab);
                else if (hidden >= 30) try { if (!tab.View.CoreWebView2.IsSuspended) await tab.View.CoreWebView2.TrySuspendAsync(); } catch (Exception) { }
            }
        }
        void SaveSession()
        {
            if (!libraryReady) return;
            try
            {
                var json = new JObject
                {
                    ["tabs"] = new JArray(tabs.Select(t => new JObject { ["url"] = t.Url, ["label"] = t.Label, ["context"] = new JObject { ["site"] = t.Site, ["title"] = t.Title }, ["position"] = t.Position?.DeepClone() })),
                    ["active"] = Math.Max(0, tabs.IndexOf(active)), ["readerVisible"] = readerShown, ["fullscreen"] = isFullScreen
                }.ToString();
                if (json == lastSession) return;
                Files.WriteSafely(Files.Session, json);
                lastSession = json;
            }
            catch (IOException) { } catch (UnauthorizedAccessException) { }
        }
        void RestoreSession()
        {
            try
            {
                if (!File.Exists(Files.Session)) return;
                var session = JObject.Parse(File.ReadAllText(Files.Session));
                if ((bool?)session["fullscreen"] == true) ToggleFullScreen();
                foreach (var entry in session["tabs"])
                {
                    var uri = Files.WebAddress((string)entry["url"]);
                    if (uri == null) continue;
                    var tab = AddTab(uri.AbsoluteUri, (string)entry.SelectToken("context.site"), (string)entry.SelectToken("context.title"), (string)entry["label"]);
                    if (entry["position"] is JObject place) tab.Position = tab.Restore = place;
                }
                if (tabs.Count == 0) return;
                active = tabs[Math.Max(0, Math.Min((int)session["active"], tabs.Count - 1))];
                PaintTab(active);
                if ((bool?)session["readerVisible"] == true) ShowReader(true);
            }
            catch (Exception) { }
        }

        // --- Bookmark, Save offline and Save all ---
        async void BookmarkPage()
        {
            var tab = active;
            if (tab == null) return;
            bookmark.Enabled = false;
            JToken metadata = null;
            try
            {
                if (Core != null)
                {
                    var task = PageTools.Run(Core, MetadataScript);
                    if (await Task.WhenAny(task, Task.Delay(5000)) == task) metadata = await task;
                }
            }
            catch (Exception) { }
            bookmark.Enabled = true;
            ShowReader(false);
            Send("bookmark-page", new JObject { ["url"] = tab.Url, ["site"] = tab.Site, ["title"] = tab.Title, ["metadata"] = metadata });
        }
        void UpdateSaveButton() => saveOffline.Text = pageSave != null ? "Stop saving" : active != null && store.Has(active.Url) ? "Save again" : "Save offline";

        async void SaveThisPage()
        {
            if (pageSave != null) { pageSave.Cancel(); return; }
            var tab = active;
            if (Core == null) { Status("Wait for the page to open, then save it."); return; }
            var stop = pageSave = new CancellationTokenSource();
            var message = "";
            var url = tab.Url;
            tab.Busy = true;
            UpdateSaveButton();
            Status("Finding the pages in this chapter...", true);
            try
            {
                var title = "";
                var draft = await PageTools.Save(Core, store, t => Status(t, true), t => title = t, stop.Token);
                try { store.Keep(draft, new JObject { ["title"] = title, ["url"] = url, ["contextTitleId"] = tab.Title, ["site"] = tab.Site }); }
                finally { Files.DeleteFolder(draft.Folder); }
                var count = draft.Pages.Count;
                message = draft.Missing > 0 ? $"Saved {count} of {count + draft.Missing} pages. Scroll through the whole chapter, then choose Save again to fill the gaps."
                    : count <= 2 ? $"Saved {count} page(s), which is all this page shows. If the website has a long strip or all pages view, switch to it and save again."
                    : $"Saved offline: {count} pages, {Math.Max(1, draft.Bytes >> 20)} MB. Find it in the library under Saved offline.";
                SendChapters();
            }
            catch (OperationCanceledException) { message = "Saving stopped. Nothing was kept."; }
            catch (PageException error) { message = error.Message; }
            catch (Exception error) { message = "The chapter could not be saved. " + error.Message; }
            tab.Busy = false;
            pageSave = null;
            if (IsDisposed) return;
            UpdateSaveButton();
            Status(message);
            if (!OnScreen(tab)) Hide(tab);
        }
        async void FindAllChapters()
        {
            if (chapterScan != null) { chapterScan.Cancel(); return; }
            var tab = active;
            if (Core == null) { Status("Wait for the page to open, then choose Save all."); return; }
            var stop = chapterScan = new CancellationTokenSource();
            var message = "";
            tab.Busy = true;
            saveAll.Text = "Stop";
            Status("Looking for the chapters of this series...", true);
            try
            {
                var found = await PageTools.FindChapters(Core, false, t => Status(t, true), stop.Token);
                if (!found["chapters"].Any() && (bool?)found["isChapter"] != true) message = "No chapter list was found here. Open the page of one series, or one of its chapters, and try again.";
                else
                {
                    ShowReader(false);
                    Send("chapters-found", new JObject { ["source"] = "tab", ["url"] = tab.Url, ["title"] = tab.Title, ["site"] = tab.Site, ["result"] = found });
                }
            }
            catch (OperationCanceledException) { message = "Stopped looking for chapters."; }
            catch (Exception) { message = "The chapters could not be listed. Reload the page and try again."; }
            tab.Busy = false;
            chapterScan = null;
            if (IsDisposed) return;
            saveAll.Text = "Save all";
            Status(message);
            if (!OnScreen(tab)) Hide(tab);
        }
    }
}
