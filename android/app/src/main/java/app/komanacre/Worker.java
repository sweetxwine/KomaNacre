package app.komanacre;

import android.content.Context;
import android.graphics.Bitmap;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Message;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.util.concurrent.CancellationException;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.BiConsumer;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Opens one address for the download queue, in a page of its own behind the library. What to open and
 * what to do after a failure is decided in public/js/queue.js.
 */
final class Worker {
    private static final String CHECK = "/just a moment|attention required|verify (that )?you are (a )?human|are you a robot|security check|access denied/i.test(document.title) || !!document.querySelector('#challenge-form, #challenge-running, #challenge-stage')";
    private final Context context;
    private final ViewGroup host;
    private final ChapterStore store;
    private final PageTools tools;
    private final BiConsumer<String, JSONObject> send;
    private final Runnable saved;
    private final ExecutorService thread = Executors.newSingleThreadExecutor();
    private final Runnable closeLater = this::close;
    private PageTools.Stop stop = new PageTools.Stop();
    private String currentId = "";
    private WebView view;
    // Written on the main thread, read by the working thread.
    private volatile boolean started, shown, done, ok, locked, dead, failing;
    private volatile int status, pendingStatus;

    Worker(Context context, ViewGroup host, ChapterStore store, PageTools tools, BiConsumer<String, JSONObject> send, Runnable saved) {
        this.context = context; this.host = host; this.store = store; this.tools = tools; this.send = send; this.saved = saved;
    }
    void start(JSONObject job) {
        PageTools.MAIN.removeCallbacks(closeLater);
        stop.on = true;
        PageTools.Stop mine = stop = new PageTools.Stop();
        currentId = job.optString("id");
        thread.execute(() -> {
            JSONObject reply;
            try { reply = work(job, mine); }
            catch (CancellationException e) { reply = null; }
            catch (PageException e) { reply = failed(e.getMessage(), e.again); }
            catch (Exception e) { reply = failed("The chapter could not be saved. " + e.getMessage(), true); }
            JSONObject answer = reply;
            PageTools.MAIN.post(() -> {
                // The page stays locked until the next address, or a late advert would load in it.
                if (view != null) view.stopLoading();
                if (answer == null || mine.on) return;
                // The page is closed after a minute without work, which gives its memory back.
                PageTools.MAIN.postDelayed(closeLater, 60000);
                send.accept("job-done", put(answer, "id", job.optString("id")));
            });
        });
    }
    void stop(String id) { if (id.equals(currentId)) { stop.on = true; PageTools.MAIN.postDelayed(closeLater, 60000); } }

    private static JSONObject put(JSONObject object, String key, Object value) {
        try { return object.put(key, value); } catch (JSONException e) { throw new IllegalStateException(e); }
    }
    private static JSONObject outcome(String name) { return put(new JSONObject(), "outcome", name); }
    private static JSONObject failed(String text, boolean again) { return put(put(outcome("failed"), "text", text), "again", again); }

    private JSONObject work(JSONObject job, PageTools.Stop stop) throws Exception {
        Uri uri = Uri.parse(job.optString("url"));
        if (!Sites.isWeb(uri)) return failed("This is not a web address.", false);
        if (job.optBoolean("wifiOnly") && !onWifi()) return outcome("metered");
        if (job.optBoolean("save") && store.root.getUsableSpace() < 1L << 30) return outcome("space");
        stop.check();
        CompletableFuture<WebView> opened = new CompletableFuture<>();
        PageTools.MAIN.post(() -> {
            try {
                if (dead) close();
                if (view == null) open();
                locked = started = shown = done = failing = false;
                pendingStatus = 0;
                view.loadUrl(uri.toString());
                opened.complete(view);
            } catch (RuntimeException e) { opened.completeExceptionally(e); }
        });
        WebView page = opened.get(30, TimeUnit.SECONDS);

        long until = System.currentTimeMillis() + 45000, refused = 0;
        while (true) {
            if (dead) throw new PageException("The page stopped responding.", true);
            if (done && !ok) {
                if (status == 404 || status == 410) return failed("The website no longer has this page.", false);
                if (status == 429) return outcome("limited");
                if (status == 401 || status == 403 || status == 503) {
                    // Some pages refuse once and then open by themselves, so give it a moment first.
                    if (refused == 0) refused = System.currentTimeMillis() + 15000;
                    if (System.currentTimeMillis() >= refused) return outcome("refused");
                } else if (status >= 400) return failed("The website answered with error " + status + ".", true);
                else return outcome("offline");
            } else if (done || System.currentTimeMillis() > until) {
                // Without this the page of the chapter before it would be saved under this chapter's name.
                if (!shown) return outcome("offline");
                stop.sleep(1200);
                if (!done || ok) break;
            }
            stop.sleep(100);
        }
        Uri now = Uri.parse(String.valueOf(PageTools.run(page, "location.href")));
        if (now.getHost() == null || !now.getHost().equals(uri.getHost()) || ("/".equals(now.getPath()) && uri.getPath() != null && uri.getPath().length() > 1)) return failed("The website sent this link to another page.", false);
        if (Boolean.TRUE.equals(PageTools.run(page, CHECK))) return outcome("refused");
        // Once a chapter is being read, adverts must not take its page somewhere else.
        locked = true;

        JSONObject reply = outcome("ready");
        Object number = job.opt("number");
        String find = job.optString("find");
        if (!find.isEmpty()) {
            JSONObject found = tools.findChapters(page, find.equals("next"), text -> { }, stop);
            if (find.equals("all")) return reply.put("result", found);
            reply.put("next", found.optString("next"));
            if (!found.isNull("number")) number = found.get("number");
        }
        if (!job.optBoolean("save")) return reply;
        PageTools.Saved result;
        try {
            result = tools.save(page, text -> PageTools.MAIN.post(() -> { if (!stop.on) send.accept("job-progress", put(put(new JSONObject(), "id", job.optString("id")), "text", text)); }), stop);
        } catch (PageException e) { return failed(e.getMessage(), e.again).put("next", reply.optString("next")); }
        try {
            stop.check();
            int count = result.draft.pages.length();
            if (count < job.optInt("minPages", 1)) return failed("Only " + count + " page(s) were showing. If the website has a long strip or all pages view, switch to it in a reader tab, then try again.", false).put("next", reply.optString("next"));
            if (result.draft.missing > 0 && !job.optBoolean("keepGaps")) return failed(result.draft.missing + " pages did not load.", true);
            store.keep(result.draft, new JSONObject().put("title", result.title).put("series", job.optString("series")).put("number", number == null ? JSONObject.NULL : number).put("titleId", job.optString("titleId")).put("url", uri.toString()));
        } finally { result.draft.discard(); }
        PageTools.MAIN.post(saved);
        return reply.put("saved", true);
    }
    private boolean onWifi() {
        ConnectivityManager manager = context.getSystemService(ConnectivityManager.class);
        Network network = manager.getActiveNetwork();
        NetworkCapabilities now = network == null ? null : manager.getNetworkCapabilities(network);
        // Without any connection the website is simply not reached, which has its own message.
        return now == null || now.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || now.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET);
    }

    private void open() {
        dead = false;
        view = new LiveWebView(context);
        Sites.configure(view);
        view.getSettings().setSupportMultipleWindows(true);
        // It is part of the window, so websites load their images, but it sits behind everything else.
        host.addView(view, 0, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        view.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onCreateWindow(WebView v, boolean dialog, boolean gesture, Message result) { return false; }
            @Override public boolean onJsAlert(WebView v, String url, String message, android.webkit.JsResult r) { r.cancel(); return true; }
            @Override public boolean onJsConfirm(WebView v, String url, String message, android.webkit.JsResult r) { r.cancel(); return true; }
            @Override public boolean onJsPrompt(WebView v, String url, String message, String d, android.webkit.JsPromptResult r) { r.cancel(); return true; }
            @Override public boolean onJsBeforeUnload(WebView v, String url, String message, android.webkit.JsResult r) { r.confirm(); return true; }
        });
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                return request.isForMainFrame() && (locked || !Sites.isWeb(request.getUrl()));
            }
            @Override public void onPageStarted(WebView v, String url, Bitmap icon) { started = true; done = false; }
            @Override public void doUpdateVisitedHistory(WebView v, String url, boolean reload) { shown = true; }
            @Override public void onReceivedHttpError(WebView v, WebResourceRequest request, WebResourceResponse response) { if (request.isForMainFrame()) { failing = true; pendingStatus = response.getStatusCode(); } }
            @Override public void onReceivedError(WebView v, WebResourceRequest request, WebResourceError error) { if (request.isForMainFrame()) failing = true; }
            @Override public void onPageFinished(WebView v, String url) {
                // The end of the page before this one can still arrive after the new address was asked for.
                if (!started && !failing) return;
                ok = !failing;
                status = pendingStatus;
                failing = false;
                pendingStatus = 0;
                done = true;
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) { dead = true; return true; }
        });
    }
    void close() {
        PageTools.MAIN.removeCallbacks(closeLater);
        if (view == null) return;
        host.removeView(view);
        view.destroy();
        view = null;
    }
    void shutDown() { stop.on = true; thread.shutdownNow(); close(); }
}
