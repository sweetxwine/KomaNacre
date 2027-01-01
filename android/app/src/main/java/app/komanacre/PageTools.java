package app.komanacre;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CancellationException;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

/** Work inside a loaded website page. Everything here waits for answers, so it never runs on the main thread. */
final class PageTools {
    /** Lets one thread ask another to give up. */
    static final class Stop {
        volatile boolean on;
        void check() { if (on) throw new CancellationException(); }
        void sleep(long ms) throws InterruptedException { check(); Thread.sleep(ms); check(); }
    }
    static final Handler MAIN = new Handler(Looper.getMainLooper());
    private final String collect, find, agent;
    private final ChapterStore store;

    PageTools(Context context, ChapterStore store) throws IOException {
        this.store = store;
        collect = script(context, "collect-pages.js");
        find = script(context, "find-chapters.js");
        agent = WebSettings.getDefaultUserAgent(context);
    }
    static String script(Context context, String name) throws IOException {
        try (InputStream in = context.getAssets().open("page/" + name)) { return new String(ChapterStore.readAll(in, 1 << 20), StandardCharsets.UTF_8); }
    }

    /** The value of an expression in the page: JSONObject, String, Boolean, a number, or JSONObject.NULL. */
    static Object run(WebView view, String script) throws Exception {
        CompletableFuture<String> reply = new CompletableFuture<>();
        MAIN.post(() -> { try { view.evaluateJavascript(script, reply::complete); } catch (RuntimeException e) { reply.completeExceptionally(e); } });
        try { return new JSONTokener(reply.get(20, TimeUnit.SECONDS)).nextValue(); }
        catch (TimeoutException e) { throw new PageException("The page did not respond.", true); }
    }
    private static JSONObject poll(WebView view, String name, Consumer<JSONObject> working, Stop stop) throws Exception {
        long until = System.currentTimeMillis() + 240000;
        while (true) {
            stop.check();
            Object status = run(view, "window." + name + " || null");
            if (!(status instanceof JSONObject)) throw new PageException("The tab moved to another page.", true);
            if ("finished".equals(((JSONObject) status).optString("state"))) return ((JSONObject) status).getJSONObject("result");
            if (System.currentTimeMillis() > until) throw new PageException("The page took too long. Reload it and try again.", true);
            working.accept((JSONObject) status);
            stop.sleep(150);
        }
    }
    JSONObject findChapters(WebView view, boolean nextOnly, Consumer<String> report, Stop stop) throws Exception {
        run(view, "(" + find + ")({ nextOnly: " + nextOnly + " })");
        return poll(view, "__komaChapters", s -> { if (s.optInt("found") > 0) report.accept("Chapters found so far: " + s.optInt("found")); }, stop);
    }

    static final class Saved {
        ChapterStore.Draft draft;
        String title;
    }
    /**
     * Saves the chapter that a page shows. The page lists its images and the app downloads them again,
     * because Android does not hand over the copies the page has already loaded.
     */
    Saved save(WebView view, Consumer<String> report, Stop stop) throws Exception {
        run(view, collect);
        JSONObject found = poll(view, "__komaOffline", s -> { if (s.optInt("total") > 0) report.accept("Loading pages: " + s.optInt("done") + " of " + s.optInt("total")); }, stop);
        if (!"ready".equals(found.optString("state")))
            throw new PageException("protected".equals(found.optString("reason"))
                    ? "This website protects its pages, so this chapter cannot be saved. Check whether the publisher's own app offers downloads."
                    : "No chapter images were found here. Open the chapter itself, wait for the first pages to appear, and try again.", false);
        JSONArray pages = found.getJSONArray("pages");
        String address = found.optString("address");
        Saved saved = new Saved();
        saved.title = found.optString("title");
        saved.draft = store.newDraft();
        boolean good = false;
        try {
            for (int i = 0; i < pages.length(); i++) {
                stop.check();
                report.accept("Saving page " + (i + 1) + " of " + pages.length());
                JSONObject page = pages.getJSONObject(i);
                byte[] data = download(page.getString("url"), address, stop);
                if (!saved.draft.add(data, page.optInt("width"), page.optInt("height"))) saved.draft.missing++;
            }
            if (saved.draft.pages.length() == 0) throw new PageException("The pages could not be read. Reload the page, scroll through it once, and save it again.", true);
            good = true;
            return saved;
        } finally { if (!good) saved.draft.discard(); }
    }
    /** Asks the way the page itself did: same browser name, sign-in and page address. Returns null when it fails. */
    private byte[] download(String url, String page, Stop stop) throws InterruptedException {
        for (int attempt = 0; attempt < 2; attempt++) {
            if (attempt > 0) stop.sleep(1500);
            HttpURLConnection connection = null;
            try {
                URL target = new URL(url), from = new URL(page);
                connection = (HttpURLConnection) target.openConnection();
                connection.setConnectTimeout(20000);
                connection.setReadTimeout(30000);
                connection.setRequestProperty("User-Agent", agent);
                connection.setRequestProperty("Accept", "image/avif,image/webp,image/apng,image/*,*/*;q=0.8");
                boolean same = target.getProtocol().equals(from.getProtocol()) && target.getAuthority().equals(from.getAuthority());
                if (!(from.getProtocol().equals("https") && target.getProtocol().equals("http"))) connection.setRequestProperty("Referer", same ? page : from.getProtocol() + "://" + from.getAuthority() + "/");
                String cookies = CookieManager.getInstance().getCookie(url);
                if (cookies != null) connection.setRequestProperty("Cookie", cookies);
                if (connection.getResponseCode() == 200) try (InputStream in = connection.getInputStream()) { return ChapterStore.readAll(in, ChapterStore.MAX_PAGE); }
            } catch (IOException ignored) {
            } finally { if (connection != null) connection.disconnect(); }
        }
        return null;
    }
}
