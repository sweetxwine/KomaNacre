using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace KomaNacre
{
    /// <summary>Messages with the library page, and the things only Windows can do for it.</summary>
    partial class MainForm
    {
        static readonly string Version = Assembly.GetExecutingAssembly().GetCustomAttribute<AssemblyInformationalVersionAttribute>().InformationalVersion;
        readonly NotifyIcon tray = new NotifyIcon { Text = "KomaNacre" };
        readonly HttpClient http = new HttpClient { Timeout = TimeSpan.FromSeconds(20), MaxResponseContentBufferSize = 5 << 20 };
        readonly List<Timer> wakes = new List<Timer>();
        List<(string Folder, string Text)> workspaces = new List<(string, string)>();

        [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);

        void InitializeServices()
        {
            System.Net.ServicePointManager.SecurityProtocol |= System.Net.SecurityProtocolType.Tls12;
            http.DefaultRequestHeaders.UserAgent.ParseAdd("KomaNacre/" + Version);
            tray.Icon = Icon;
            tray.Visible = true;
            tray.MouseClick += (s, e) => OpenRequested();
            tray.BalloonTipClicked += (s, e) => OpenRequested();
            sessionTimer.Tick += (s, e) => EveryTenSeconds();
        }
        void DisposeServices() { tray.Visible = false; tray.Dispose(); http.Dispose(); }

        void Send(string type, JObject body = null)
        {
            if (IsDisposed || library.CoreWebView2 == null) return;
            var message = body ?? new JObject();
            message["type"] = type;
            library.CoreWebView2.PostWebMessageAsJson(message.ToString(Formatting.None));
        }
        void Say(string message) => Send("offline-message", new JObject { ["text"] = message });
        void SendChapters() => Send("offline-list", new JObject { ["chapters"] = store.List() });

        void HandleMessage(JObject m)
        {
            switch ((string)m["action"])
            {
                case "hello": Send("host", new JObject { ["platform"] = "windows", ["version"] = Version, ["queue"] = File.Exists(Files.Queue) ? File.ReadAllText(Files.Queue) : "" }); break;
                case "keep-queue": Files.WriteSafely(Files.Queue, (string)m["text"]); break;
                case "open-reader":
                    var uri = Files.WebAddress((string)m["url"]);
                    if (uri != null) OpenTab(uri.AbsoluteUri, (string)m["site"], (string)m["title"], (string)m["name"]);
                    break;
                case "show-tabs":
                    if (tabs.Count > 0) ShowReader(true); else Say("No tabs are open. Open a website or a title first.");
                    break;
                case "next-tab": if (tabs.Count > 0) { SwitchTab(1); ShowReader(true); } break;
                case "previous-tab": if (tabs.Count > 0) { SwitchTab(-1); ShowReader(true); } break;
                case "toggle-fullscreen": ToggleFullScreen(); break;
                case "exit-fullscreen": if (isFullScreen) ToggleFullScreen(); break;
                case "set-theme": SetPalette(m["palette"] as JObject); break;
                case "reader-preferences": SetPreferences((JObject)m["preferences"]); break;
                case "memory-report": ShowMemory(); break;

                case "offline-list": SendChapters(); break;
                case "offline-delete-many":
                    var ids = m["ids"].Select(i => (string)i).ToArray();
                    try { foreach (var id in ids) store.Delete(id); }
                    finally { SendChapters(); UpdateSaveButton(); }
                    if ((bool?)m["quiet"] != true) Say(ids.Length == 1 ? "Chapter deleted." : $"Chapters deleted: {ids.Length}");
                    break;
                case "offline-update": store.Update(m); SendChapters(); Say("Chapter saved."); break;
                case "offline-import": PickArchives(); break;
                case "offline-export": ExportOne((string)m["id"], (string)m["name"]); break;
                case "offline-export-many": ExportMany((JArray)m["items"]); break;
                case "offline-folder": Process.Start("explorer.exe", $"\"{Files.Chapters}\""); break;

                case "job-start": worker.Start(m); break;
                case "job-stop": worker.Stop((string)m["id"]); break;
                case "wake": Wake((int)m["ms"]); break;
                // Keeps the computer awake, but not its screen, until the last chapter is saved.
                case "queue-status": SetThreadExecutionState((bool)m["active"] ? 0x80000001 : 0x80000000); break;
                case "notify": tray.ShowBalloonTip(5000, "KomaNacre", (string)m["text"], ToolTipIcon.None); break;
                case "fetch-text": FetchText((string)m["id"], m["urls"].Select(u => (string)u).ToArray()); break;
                case "open-link":
                    if (((string)m["url"] ?? "").StartsWith("https://github.com/sweetxwine/KomaNacre/", StringComparison.Ordinal)) Process.Start((string)m["url"]);
                    break;

                case "backup-workspace": SaveBackup((JObject)m["backup"]); break;
                case "open-backups": Directory.CreateDirectory(Files.Backups); Process.Start("explorer.exe", $"\"{Files.Backups}\""); break;
                case "find-workspaces": FindWorkspaces(); break;
                case "load-workspace": SendWorkspace((int)m["index"]); break;
                case "copy-chapters": CopyChapters((int)m["index"]); break;
                case "get-rendering-mode": SendRendering(false, ""); break;
                case "set-rendering-mode":
                    try { Files.WriteSafely(Files.Graphics, new JObject { ["softwareRendering"] = (bool)m["softwareRendering"] }.ToString()); SendRendering(true, ""); }
                    catch (IOException) { SendRendering(false, "The rendering setting could not be saved."); }
                    break;
            }
        }
        void Wake(int ms)
        {
            var timer = new Timer { Interval = Math.Max(1, Math.Min(ms, 3600000)) };
            timer.Tick += (s, e) => { timer.Dispose(); wakes.Remove(timer); Send("wake"); };
            wakes.Add(timer);
            timer.Start();
        }
        async void FetchText(string id, string[] urls)
        {
            async Task<JObject> Read(string url)
            {
                try
                {
                    if (Files.WebAddress(url) == null) throw new InvalidOperationException();
                    return new JObject { ["url"] = url, ["text"] = await http.GetStringAsync(url) };
                }
                catch (Exception) { return new JObject { ["url"] = url, ["error"] = true }; }
            }
            var results = await Task.WhenAll(urls.Take(200).Select(Read));
            Send("fetch-result", new JObject { ["id"] = id, ["results"] = new JArray(results) });
        }

        // --- Files the reader picks ---
        void PickArchives()
        {
            using (var dialog = new OpenFileDialog { Title = "Import chapters", Filter = "Comic archives (*.cbz;*.zip)|*.cbz;*.zip", Multiselect = true })
                if (dialog.ShowDialog(this) == DialogResult.OK) ImportArchives(dialog.FileNames);
        }
        void ImportArchives(string[] files)
        {
            if (files.Length == 0) return;
            UseWaitCursor = true;
            var done = 0;
            var problem = "";
            foreach (var file in files)
            {
                try { store.Import(file); done++; }
                catch (Exception error) { if (problem.Length == 0) problem = $"{Path.GetFileName(file)} was not imported. {error.Message}"; }
            }
            UseWaitCursor = false;
            SendChapters();
            Say($"{(done == 0 ? "" : done == 1 ? "1 chapter imported." : done + " chapters imported.")} {problem}".Trim());
        }
        void ExportOne(string id, string name)
        {
            using (var dialog = new SaveFileDialog { Title = "Export chapter", Filter = "Comic archive (*.cbz)|*.cbz", FileName = Files.SafeName(name) + ".cbz" })
            {
                if (dialog.ShowDialog(this) != DialogResult.OK) return;
                store.Export(id, dialog.FileName);
                Say("Chapter exported.");
            }
        }
        void ExportMany(JArray items)
        {
            using (var dialog = new FolderBrowserDialog { Description = "Choose where to put the CBZ files. Files with the same name are replaced." })
            {
                if (dialog.ShowDialog(this) != DialogResult.OK) return;
                UseWaitCursor = true;
                try { foreach (var item in items) store.Export((string)item["id"], Path.Combine(dialog.SelectedPath, Files.SafeName((string)item["name"]) + ".cbz")); }
                finally { UseWaitCursor = false; }
                Say($"Exported as CBZ: {items.Count}");
            }
        }

        // --- Backups and older copies ---
        void SaveBackup(JObject backup)
        {
            if ((int?)backup?["version"] != 1 || backup["workspace"] == null) return;
            try
            {
                Directory.CreateDirectory(Files.Backups);
                Files.WriteSafely(Path.Combine(Files.Backups, $"KomaNacre-{DateTime.Now:yyyy-MM-dd}.json"), backup.ToString());
            }
            catch (IOException) { } catch (UnauthorizedAccessException) { }
        }
        /// <summary>Older versions ran from a folder, usually in Downloads, and kept their backups there.</summary>
        async void FindWorkspaces()
        {
            var found = await Task.Run(() =>
            {
                var places = new[] { Files.Data, Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads"), Environment.GetEnvironmentVariable("KOMANACRE_OLD") };
                var until = DateTime.UtcNow.AddSeconds(8);
                var queue = new Queue<(string Path, int Depth)>(places.Where(p => !string.IsNullOrEmpty(p)).Select(p => (p, 0)));
                var items = new List<(string Folder, string Text, long Date, int Titles, int Chapters)>();
                while (queue.Count > 0 && DateTime.UtcNow < until)
                {
                    var (folder, depth) = queue.Dequeue();
                    try
                    {
                        var file = Directory.Exists(Path.Combine(folder, "KomaNacre Backups")) ? new DirectoryInfo(Path.Combine(folder, "KomaNacre Backups")).GetFiles("KomaNacre-*.json").OrderByDescending(f => f.LastWriteTimeUtc).FirstOrDefault() : null;
                        if (file != null)
                        {
                            var content = File.ReadAllText(file.FullName);
                            var backup = JObject.Parse(content);
                            if ((int?)backup["version"] == 1 && backup.SelectToken("workspace.titles") is JArray titles)
                            {
                                var offline = Path.Combine(folder, "offline");
                                var chapters = folder != Files.Data && Directory.Exists(offline) ? Directory.GetDirectories(offline).Count(d => File.Exists(Path.Combine(d, "chapter.json"))) : 0;
                                items.Add((folder, content, ((DateTimeOffset)file.LastWriteTimeUtc).ToUnixTimeMilliseconds(), titles.Count, chapters));
                            }
                        }
                        if (depth < 4)
                            foreach (var child in new DirectoryInfo(folder).GetDirectories())
                                if ((child.Attributes & (FileAttributes.Hidden | FileAttributes.System | FileAttributes.ReparsePoint)) == 0 && child.Name != "node_modules" && !child.Name.StartsWith(".")) queue.Enqueue((child.FullName, depth + 1));
                    }
                    catch (Exception e) when (e is IOException || e is UnauthorizedAccessException || e is JsonException) { }
                }
                return items.GroupBy(i => i.Folder).Select(g => g.First()).OrderByDescending(i => i.Date).Take(12).ToList();
            });
            workspaces = found.Select(f => (f.Folder, f.Text)).ToList();
            Send("workspaces", new JObject { ["items"] = new JArray(found.Select(f => new JObject { ["folder"] = f.Folder == Files.Data ? "This app's own backup" : Path.GetFileName(f.Folder), ["date"] = f.Date, ["titles"] = f.Titles, ["chapters"] = f.Chapters })) });
        }
        void SendWorkspace(int index)
        {
            if (index >= 0 && index < workspaces.Count) Send("workspace-data", new JObject { ["index"] = index, ["folder"] = Path.GetFileName(workspaces[index].Folder), ["backup"] = JObject.Parse(workspaces[index].Text) });
        }
        async void CopyChapters(int index)
        {
            if (index < 0 || index >= workspaces.Count || workspaces[index].Folder == Files.Data) return;
            var offline = Path.Combine(workspaces[index].Folder, "offline");
            if (!Directory.Exists(offline)) return;
            Say("Copying your saved chapters. This can take a few minutes.");
            try
            {
                var copied = await Task.Run(() => store.CopyFrom(offline, n => { }));
                store.Add(copied);
                SendChapters();
                Say($"Saved chapters copied: {copied.Count}. The old folder was not changed.");
            }
            catch (Exception error) { Say("The saved chapters could not all be copied. " + error.Message); }
        }

        // --- Graphics and memory ---
        static bool PreferredSoftwareRendering()
        {
            try { return File.Exists(Files.Graphics) && (bool?)JObject.Parse(File.ReadAllText(Files.Graphics))["softwareRendering"] == true; } catch (Exception) { return false; }
        }
        void SendRendering(bool saved, string error) => Send("rendering-mode", new JObject { ["preferred"] = PreferredSoftwareRendering(), ["active"] = softwareRendering, ["saved"] = saved, ["error"] = error });
        void ShowMemory()
        {
            var processes = new List<(string Kind, long Bytes)>();
            foreach (var info in environment.GetProcessInfos())
                try { using (var process = Process.GetProcessById(info.ProcessId)) processes.Add((info.Kind.ToString(), process.PrivateMemorySize64)); } catch (ArgumentException) { }
            var largest = string.Join("\n", processes.OrderByDescending(p => p.Bytes).Take(5).Select(p => $"{p.Kind}: {p.Bytes >> 20} MB"));
            MessageBox.Show(this, $"Graphics: {(softwareRendering ? "software rendering" : "hardware acceleration")}\nMemory used by web pages: {processes.Sum(p => p.Bytes) >> 20} MB in {processes.Count} processes\nTabs loaded: {tabs.Count(t => t.Ready)} of {tabs.Count}\n\nLargest processes\n{largest}\n\nThis is private system memory. Task Manager shows a different figure.", "KomaNacre memory report");
        }
    }
}
