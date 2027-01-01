using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
using Newtonsoft.Json.Linq;

namespace KomaNacre
{
    /// <summary>A problem to show to the reader. Again means that a second try may work.</summary>
    sealed class PageException : Exception
    {
        public readonly bool Again;
        public PageException(string text, bool again = false) : base(text) { Again = again; }
    }

    /// <summary>Work inside a loaded website page. Used by reader tabs and by the download queue.</summary>
    static class PageTools
    {
        static readonly string Collect = Files.PageScript("collect-pages.js");
        static readonly string Find = Files.PageScript("find-chapters.js");

        /// <summary>
        /// Runs a script in a website. ExecuteScriptAsync counts as a click by the person, which lets
        /// adverts open windows, so this uses the DevTools call that does not.
        /// </summary>
        public static async Task<JToken> Run(CoreWebView2 core, string script)
        {
            var request = new JObject { ["expression"] = script, ["returnByValue"] = true, ["userGesture"] = false };
            var reply = JObject.Parse(await core.CallDevToolsProtocolMethodAsync("Runtime.evaluate", request.ToString()));
            if (reply["exceptionDetails"] != null) throw new PageException("The page script failed.", true);
            return reply["result"]?["value"];
        }

        static async Task<JObject> Poll(CoreWebView2 core, string name, int minutes, Action<JObject> working, CancellationToken stop)
        {
            var until = DateTime.UtcNow.AddMinutes(minutes);
            while (true)
            {
                stop.ThrowIfCancellationRequested();
                if (!(await Run(core, $"window.{name} || null") is JObject status)) throw new PageException("The tab moved to another page.", true);
                if ((string)status["state"] == "finished") return (JObject)status["result"];
                if (DateTime.UtcNow > until) throw new PageException("The page took too long. Reload it and try again.", true);
                working(status);
                await Task.Delay(120, stop);
            }
        }

        public static async Task<JObject> FindChapters(CoreWebView2 core, bool nextOnly, Action<string> report, CancellationToken stop)
        {
            await Run(core, $"({Find})({{ nextOnly: {(nextOnly ? "true" : "false")} }})");
            return await Poll(core, "__komaChapters", 4, s => { if ((int?)s["found"] > 0) report($"Chapters found so far: {s["found"]}"); }, stop);
        }

        /// <summary>
        /// Saves the chapter that a page shows. The page lists its images, and the browser hands over the
        /// copies it has already loaded. Nothing is requested from the website a second time.
        /// </summary>
        public static async Task<Draft> Save(CoreWebView2 core, ChapterStore store, Action<string> report, Action<string> title, CancellationToken stop)
        {
            await Run(core, Collect);
            var found = await Poll(core, "__komaOffline", 4, s => { if ((int?)s["total"] > 0) report($"Loading pages: {s["done"]} of {s["total"]}"); }, stop);
            if ((string)found["state"] != "ready")
                throw new PageException((string)found["reason"] == "protected"
                    ? "This website protects its pages, so this chapter cannot be saved. Check whether the publisher's own app offers downloads."
                    : "No chapter images were found here. Open the chapter itself, wait for the first pages to appear, and try again.");
            title((string)found["title"]);
            await core.CallDevToolsProtocolMethodAsync("Page.enable", "{}");
            var frame = (string)JObject.Parse(await core.CallDevToolsProtocolMethodAsync("Page.getFrameTree", "{}")).SelectToken("frameTree.frame.id");
            var pages = (JArray)found["pages"];
            var draft = store.NewDraft();
            try
            {
                for (var i = 0; i < pages.Count; i++)
                {
                    stop.ThrowIfCancellationRequested();
                    report($"Saving page {i + 1} of {pages.Count}");
                    var page = pages[i];
                    string reply = null;
                    try { reply = await core.CallDevToolsProtocolMethodAsync("Page.getResourceContent", new JObject { ["frameId"] = frame, ["url"] = page["url"] }.ToString()); }
                    catch (Exception e) when (!(e is OperationCanceledException) && !(e is ObjectDisposedException)) { }
                    if (reply == null || !await Task.Run(() => Write(draft, reply, page))) draft.Missing++;
                }
                if (draft.Pages.Count == 0) throw new PageException("The pages could not be read. Reload the page, scroll through it once, and save it again.", true);
                return draft;
            }
            catch { Files.DeleteFolder(draft.Folder); throw; }
        }
        static bool Write(Draft draft, string reply, JToken page)
        {
            var content = JObject.Parse(reply);
            var text = (string)content["content"];
            if ((bool?)content["base64Encoded"] != true || text == null || text.Length > ChapterStore.MaxPage * 4 / 3 + 8) return false;
            return draft.Add(Convert.FromBase64String(text), (int)page["width"], (int)page["height"]);
        }
    }
}
