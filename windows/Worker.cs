using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Newtonsoft.Json.Linq;

namespace KomaNacre
{
    /// <summary>
    /// Opens one address for the download queue, in a page of its own behind the library. What to open and
    /// what to do after a failure is decided in public/js/queue.js.
    /// </summary>
    sealed class Worker : IDisposable
    {
        const string Check = "(() => /just a moment|attention required|verify (that )?you are (a )?human|are you a robot|security check|access denied/i.test(document.title) || !!document.querySelector('#challenge-form, #challenge-running, #challenge-stage'))()";
        readonly Form form;
        readonly ChapterStore store;
        readonly Func<CoreWebView2Environment> environment;
        readonly Action<string, JObject> send;
        readonly System.Windows.Forms.Timer idle = new System.Windows.Forms.Timer { Interval = 60000 };
        WebView2 view;
        CancellationTokenSource stop;
        Task current = Task.CompletedTask;
        string currentId;
        ulong? navigation;
        bool shown, done, ok, locked, dead;
        int status;
        public event Action Saved;

        public Worker(Form form, ChapterStore store, Func<CoreWebView2Environment> environment, Action<string, JObject> send)
        {
            this.form = form; this.store = store; this.environment = environment; this.send = send;
            // The page is closed after a minute without work, which gives its memory back.
            idle.Tick += (s, e) => Close();
        }

        public async void Start(JObject job)
        {
            idle.Stop();
            stop?.Cancel();
            var id = currentId = (string)job["id"];
            var mine = stop = new CancellationTokenSource();
            var before = current;
            var finished = new TaskCompletionSource<bool>();
            current = finished.Task;
            JObject reply = null;
            try
            {
                await before;
                reply = await Work(job, mine.Token);
            }
            catch (OperationCanceledException) { }
            catch (PageException e) { reply = Failed(e.Message, e.Again); }
            catch (Exception e) { reply = Failed("The chapter could not be saved. " + e.Message, true); }
            finally
            {
                // The page stays locked until the next address, or a late advert would load in it.
                try { if (view?.CoreWebView2 != null) view.CoreWebView2.Stop(); } catch (Exception) { }
                finished.SetResult(true);
            }
            if (currentId == id) idle.Start();
            if (reply == null || mine.IsCancellationRequested) return;
            reply["id"] = id;
            send("job-done", reply);
        }
        public void Stop(string id) { if (id == currentId) stop?.Cancel(); }
        static JObject Failed(string text, bool again) => new JObject { ["outcome"] = "failed", ["text"] = text, ["again"] = again };
        static JObject Outcome(string name) => new JObject { ["outcome"] = name };

        async Task<JObject> Work(JObject job, CancellationToken token)
        {
            var uri = Files.WebAddress((string)job["url"]);
            if (uri == null) return Failed("This is not a web address.", false);
            if ((bool?)job["save"] == true && !HasRoom()) return Outcome("space");
            token.ThrowIfCancellationRequested();
            if (dead) Close();
            if (view == null) await Open();
            var core = view.CoreWebView2;
            token.ThrowIfCancellationRequested();

            locked = done = shown = false;
            navigation = null;
            core.Navigate(uri.AbsoluteUri);
            var until = DateTime.UtcNow.AddSeconds(45);
            DateTime? refused = null;
            while (true)
            {
                if (dead) throw new PageException("The page stopped responding.", true);
                if (done && !ok)
                {
                    if (status == 404 || status == 410) return Failed("The website no longer has this page.", false);
                    if (status == 429) return Outcome("limited");
                    if (status == 401 || status == 403 || status == 503)
                    {
                        // Some pages refuse once and then open by themselves, so give it a moment first.
                        refused = refused ?? DateTime.UtcNow.AddSeconds(15);
                        if (DateTime.UtcNow >= refused) return Outcome("refused");
                    }
                    else if (status >= 400) return Failed($"The website answered with error {status}.", true);
                    else return Outcome("offline");
                }
                else if (done || DateTime.UtcNow > until)
                {
                    // Without this the page of the chapter before it would be saved under this chapter's name.
                    if (!shown) return Outcome("offline");
                    await Task.Delay(1200, token);
                    if (!done || ok) break;
                }
                await Task.Delay(100, token);
            }
            var now = Files.WebAddress(core.Source);
            if (now == null || now.Host != uri.Host || (now.AbsolutePath == "/" && uri.AbsolutePath != "/")) return Failed("The website sent this link to another page.", false);
            if ((bool?)await PageTools.Run(core, Check) == true) return Outcome("refused");
            // Once a chapter is being read, adverts must not take its page somewhere else.
            locked = true;

            var reply = Outcome("ready");
            var number = job["number"];
            Action<string> report = text => send("job-progress", new JObject { ["id"] = job["id"], ["text"] = text });
            var find = (string)job["find"] ?? "";
            if (find.Length > 0)
            {
                var found = await PageTools.FindChapters(core, find == "next", text => { }, token);
                if (find == "all") { reply["result"] = found; return reply; }
                reply["next"] = found["next"];
                if (found["number"] != null && found["number"].Type != JTokenType.Null) number = found["number"];
            }
            if ((bool?)job["save"] != true) return reply;
            var title = "";
            Draft draft;
            try { draft = await PageTools.Save(core, store, report, t => title = t, token); }
            catch (PageException e) { var failed = Failed(e.Message, e.Again); failed["next"] = reply["next"]; return failed; }
            try
            {
                token.ThrowIfCancellationRequested();
                if (draft.Pages.Count < ((int?)job["minPages"] ?? 1))
                {
                    var few = Failed($"Only {draft.Pages.Count} page(s) were showing. If the website has a long strip or all pages view, switch to it in a reader tab, then try again.", false);
                    few["next"] = reply["next"];
                    return few;
                }
                if (draft.Missing > 0 && (bool?)job["keepGaps"] != true) return Failed($"{draft.Missing} pages did not load.", true);
                store.Keep(draft, new JObject { ["title"] = title, ["series"] = job["series"], ["number"] = number, ["titleId"] = job["titleId"], ["url"] = uri.AbsoluteUri });
            }
            finally { Files.DeleteFolder(draft.Folder); }
            Saved?.Invoke();
            reply["saved"] = true;
            return reply;
        }

        async Task Open()
        {
            dead = false;
            view = new WebView2 { TabStop = false };
            view.SetBounds(0, 0, 1200, 900);
            form.Controls.Add(view);
            // It stays visible to the website but sits behind the library and the reader.
            view.SendToBack();
            try { await view.EnsureCoreWebView2Async(environment()); }
            catch { Close(); throw; }
            var core = view.CoreWebView2;
            core.IsMuted = true;
            core.Settings.AreDefaultScriptDialogsEnabled = false;
            core.NewWindowRequested += (s, e) => e.Handled = true;
            core.DownloadStarting += (s, e) => e.Cancel = true;
            core.PermissionRequested += (s, e) => e.State = CoreWebView2PermissionState.Deny;
            core.ProcessFailed += (s, e) => { if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited || e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited || e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessUnresponsive) dead = true; };
            core.NavigationStarting += (s, e) =>
            {
                if (locked || !(e.Uri.StartsWith("http:", StringComparison.OrdinalIgnoreCase) || e.Uri.StartsWith("https:", StringComparison.OrdinalIgnoreCase))) { e.Cancel = true; return; }
                navigation = e.NavigationId;
                done = shown = false;
            };
            // Cancelling above keeps the page in place, but by then the request may be on its way. This stops that too.
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.Document);
            core.WebResourceRequested += (s, e) => { if (locked) e.Response = core.Environment.CreateWebResourceResponse(null, 204, "No Content", ""); };
            core.ContentLoading += (s, e) => { if (e.NavigationId == navigation) shown = true; };
            core.NavigationCompleted += (s, e) =>
            {
                if (e.NavigationId != navigation) return;
                ok = e.IsSuccess; status = e.HttpStatusCode; done = true;
            };
            // Websites only load their images while the page counts as visible, also when the window is minimised.
            await core.CallDevToolsProtocolMethodAsync("Emulation.setFocusEmulationEnabled", "{\"enabled\":true}");
        }
        static bool HasRoom()
        {
            try { return new DriveInfo(Path.GetPathRoot(Files.Chapters)).AvailableFreeSpace > 1L << 30; } catch (Exception) { return true; }
        }
        void Close()
        {
            idle.Stop();
            view?.Dispose();
            view = null;
        }
        public void Dispose() { stop?.Cancel(); idle.Dispose(); Close(); }
    }
}
