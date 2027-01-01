package app.komanacre;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The app's only screen: the library page, the reader in front of it, and the download page behind it. */
public final class MainActivity extends Activity {
    private static final int IMPORT = 1, EXPORT = 2, EXPORT_MANY = 3, SAVE_TEXT = 4, WEB_FILE = 5;
    private static final String HOME = "https://" + Sites.APP + "/index.html";
    ChapterStore store;
    PageTools tools;
    private final ExecutorService files = Executors.newSingleThreadExecutor(), network = Executors.newFixedThreadPool(4);
    private FrameLayout root;
    private WebView library;
    private ReaderPanel reader;
    private Worker worker;
    private boolean fullScreen, libraryReady;
    private JSONObject pending;
    private ValueCallback<Uri[]> webFile;
    private final List<Uri> toImport = new ArrayList<>();

    private interface Task { void run() throws Exception; }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        DownloadService.channels(this);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.ink));
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        try {
            store = new ChapterStore(new File(getFilesDir(), "offline"));
            tools = new PageTools(this, store);
            reader = new ReaderPanel(this);
        } catch (IOException e) { throw new IllegalStateException(e); }
        worker = new Worker(this, root, store, tools, this::send, () -> { sendChapters(); reader.update(); });
        openLibrary();
        reader.setVisibility(View.GONE);
        root.addView(reader, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        opened(getIntent());
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void openLibrary() {
        library = new LiveWebView(this);
        Sites.configure(library);
        library.getSettings().setBuiltInZoomControls(false);
        library.getSettings().setTextZoom(100);
        library.setBackgroundColor(getColor(R.color.ink));
        // Only this page gets the bridge, and it can never leave the app's own address.
        library.addJavascriptInterface(new Object() {
            @JavascriptInterface public void post(String message) {
                runOnUiThread(() -> { try { handle(new JSONObject(message)); } catch (Exception e) { say("That did not work. " + e.getMessage()); } });
            }
        }, "KomaAndroid");
        library.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) { return !request.getUrl().toString().startsWith("https://" + Sites.APP + "/"); }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest request) { return Sites.answer(MainActivity.this, store.root, request.getUrl()); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) { recreate(); return true; }
        });
        library.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams params) { return chooseFile(callback, params); }
        });
        root.addView(library, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        library.loadUrl(HOME);
    }

    // --- Messages with the library page ---
    void send(String type, JSONObject body) {
        if (library == null) return;
        try { library.evaluateJavascript("window.__komaReceive && __komaReceive(" + body.put("type", type) + ")", null); } catch (JSONException ignored) { }
    }
    private void say(String text) { try { send("offline-message", new JSONObject().put("text", text)); } catch (JSONException ignored) { } }
    void sendChapters() { try { send("offline-list", new JSONObject().put("chapters", store.list())); } catch (JSONException ignored) { } }

    private void handle(JSONObject m) throws Exception {
        switch (m.getString("action")) {
            case "hello":
                libraryReady = true;
                String queue = "";
                try (InputStream in = new FileInputStream(new File(getFilesDir(), "download-queue.json"))) { queue = new String(ChapterStore.readAll(in, 32 << 20), StandardCharsets.UTF_8); } catch (IOException ignored) { }
                send("host", new JSONObject().put("platform", "android").put("version", BuildConfig.VERSION_NAME).put("queue", queue));
                importWaiting();
                break;
            case "keep-queue": {
                String text = m.getString("text");
                files.execute(() -> { try { ChapterStore.writeSafely(new File(getFilesDir(), "download-queue.json"), text); } catch (IOException ignored) { } });
                break;
            }
            case "open-reader":
                if (Sites.isWeb(Uri.parse(m.getString("url")))) reader.open(m.getString("url"), m.optString("site"), m.optString("title"), m.optString("name"));
                break;
            case "show-tabs": if (reader.hasTabs()) showReader(true); else say("No tabs are open. Open a website or a title first."); break;
            case "leave": moveTaskToBack(true); break;
            case "toggle-fullscreen": setFullScreen(!fullScreen); break;
            case "exit-fullscreen": setFullScreen(false); break;
            case "reading":
                if (m.getBoolean("on")) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else { getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); setFullScreen(false); }
                break;
            case "set-theme": colors(m.getJSONObject("palette")); break;
            case "reader-preferences": reader.preferences(m.getJSONObject("preferences")); break;

            case "offline-list": sendChapters(); break;
            case "offline-delete-many": {
                JSONArray ids = m.getJSONArray("ids");
                boolean quiet = m.optBoolean("quiet");
                inBackground(() -> { for (int i = 0; i < ids.length(); i++) store.delete(ids.getString(i)); }, quiet ? "" : ids.length() == 1 ? "Chapter deleted." : "Chapters deleted: " + ids.length());
                break;
            }
            case "offline-update": store.update(m); sendChapters(); say("Chapter saved."); break;
            case "offline-import": pick(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true), IMPORT, null); break;
            case "offline-export": pick(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE, safeName(m.getString("name")) + ".cbz"), EXPORT, m); break;
            case "offline-export-many": pick(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), EXPORT_MANY, m); break;
            case "save-file": pick(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, safeName(m.getString("name"))), SAVE_TEXT, m); break;

            case "job-start": worker.start(m); break;
            case "job-stop": worker.stop(m.getString("id")); break;
            case "wake": root.postDelayed(() -> send("wake", new JSONObject()), Math.max(1, Math.min(m.getLong("ms"), 3600000))); break;
            case "queue-status":
                if (m.getBoolean("active") && Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 0);
                DownloadService.show(this, m.getBoolean("active"), m.optInt("left") + " to go. " + m.optString("text"));
                break;
            case "notify": getSystemService(NotificationManager.class).notify(2, DownloadService.note(this, "news", m.getString("text")).setAutoCancel(true).build()); break;
            case "fetch-text": fetchText(m.getString("id"), m.getJSONArray("urls")); break;
            case "open-link":
                if (m.getString("url").startsWith("https://github.com/sweetxwine/KomaNacre/")) startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(m.getString("url"))));
                break;
            case "backup-workspace": {
                String backup = m.getJSONObject("backup").toString();
                files.execute(() -> {
                    File folder = getExternalFilesDir("backups");
                    if (folder == null) return;
                    try { ChapterStore.writeSafely(new File(folder, "KomaNacre-" + LocalDate.now() + ".json"), backup); } catch (IOException ignored) { }
                    File[] old = folder.listFiles((dir, name) -> name.endsWith(".json"));
                    if (old == null) return;
                    Arrays.sort(old);
                    for (int i = 0; i < old.length - 30; i++) old[i].delete();
                });
                break;
            }
            default: break;
        }
    }
    /** Runs file work away from the screen, then shows the result and the new list. */
    private void inBackground(Task task, String done) {
        files.execute(() -> {
            String message = done;
            try { task.run(); } catch (Exception e) { message = "That did not work. " + e.getMessage(); }
            String text = message;
            runOnUiThread(() -> { sendChapters(); reader.update(); if (!text.isEmpty()) say(text); });
        });
    }
    private void fetchText(String id, JSONArray urls) {
        List<Future<JSONObject>> replies = new ArrayList<>();
        for (int i = 0; i < Math.min(200, urls.length()); i++) {
            String url = urls.optString(i);
            replies.add(network.submit(() -> {
                JSONObject reply = new JSONObject().put("url", url);
                HttpURLConnection connection = null;
                try {
                    if (!Sites.isWeb(Uri.parse(url))) return reply.put("error", true);
                    connection = (HttpURLConnection) new URL(url).openConnection();
                    connection.setConnectTimeout(20000);
                    connection.setReadTimeout(20000);
                    connection.setRequestProperty("User-Agent", "KomaNacre/" + BuildConfig.VERSION_NAME);
                    if (connection.getResponseCode() != 200) return reply.put("error", true);
                    try (InputStream in = connection.getInputStream()) { return reply.put("text", new String(ChapterStore.readAll(in, 5 << 20), StandardCharsets.UTF_8)); }
                } catch (IOException e) { return reply.put("error", true); }
                finally { if (connection != null) connection.disconnect(); }
            }));
        }
        new Thread(() -> {
            JSONArray results = new JSONArray();
            for (Future<JSONObject> reply : replies) try { results.put(reply.get()); } catch (Exception ignored) { }
            runOnUiThread(() -> { try { send("fetch-result", new JSONObject().put("id", id).put("results", results)); } catch (JSONException ignored) { } });
        }).start();
    }

    // --- Files the reader picks ---
    private static String safeName(String name) { return name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", " ").trim(); }
    private void pick(Intent intent, int code, JSONObject message) {
        pending = message;
        try { startActivityForResult(intent, code); } catch (ActivityNotFoundException e) { say("This device has no app for choosing files."); }
    }
    boolean chooseFile(ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
        if (webFile != null) webFile.onReceiveValue(null);
        webFile = callback;
        // The type a website or page asks for hides files whose type Android does not know.
        try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), WEB_FILE); return true; }
        catch (ActivityNotFoundException e) { webFile = null; return false; }
    }
    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (code == WEB_FILE) {
            if (webFile != null) webFile.onReceiveValue(result == RESULT_OK && data != null && data.getData() != null ? new Uri[]{data.getData()} : null);
            webFile = null;
            return;
        }
        JSONObject m = pending;
        pending = null;
        if (result != RESULT_OK || data == null) return;
        if (code == IMPORT) {
            if (data.getClipData() != null) for (int i = 0; i < data.getClipData().getItemCount(); i++) toImport.add(data.getClipData().getItemAt(i).getUri());
            else if (data.getData() != null) toImport.add(data.getData());
            importWaiting();
            return;
        }
        Uri target = data.getData();
        if (m == null || target == null) return;
        if (code == EXPORT) inBackground(() -> store.exportArchive(m.getString("id"), write(target)), "Chapter exported.");
        else if (code == SAVE_TEXT) inBackground(() -> { try (OutputStream out = write(target)) { out.write(m.getString("text").getBytes(StandardCharsets.UTF_8)); } }, "Library exported.");
        else if (code == EXPORT_MANY) {
            JSONArray items = m.optJSONArray("items");
            say("Exporting the chapters.");
            inBackground(() -> {
                Uri folder = DocumentsContract.buildDocumentUriUsingTree(target, DocumentsContract.getTreeDocumentId(target));
                for (int i = 0; i < items.length(); i++) {
                    Uri file = DocumentsContract.createDocument(getContentResolver(), folder, "application/octet-stream", safeName(items.getJSONObject(i).getString("name")) + ".cbz");
                    if (file == null) throw new IOException("A file could not be created.");
                    store.exportArchive(items.getJSONObject(i).getString("id"), write(file));
                }
            }, "Exported as CBZ: " + items.length());
        }
    }
    private OutputStream write(Uri uri) throws IOException {
        OutputStream out = getContentResolver().openOutputStream(uri, "wt");
        if (out == null) throw new IOException("The file could not be opened.");
        return out;
    }
    private void importWaiting() {
        if (!libraryReady || toImport.isEmpty()) return;
        List<Uri> list = new ArrayList<>(toImport);
        toImport.clear();
        files.execute(() -> {
            int done = 0;
            String problem = "";
            for (Uri uri : list) {
                String name = nameOf(uri);
                File copy = new File(getCacheDir(), "import.zip");
                try (InputStream in = getContentResolver().openInputStream(uri); OutputStream out = new FileOutputStream(copy)) {
                    if (in == null) throw new IOException("It could not be opened.");
                    ChapterStore.copy(in, out);
                    store.importArchive(copy, name);
                    done++;
                } catch (Exception e) { if (problem.isEmpty()) problem = name + " was not imported. " + e.getMessage(); }
                copy.delete();
            }
            String text = ((done == 0 ? "" : done == 1 ? "1 chapter imported." : done + " chapters imported.") + " " + problem).trim();
            runOnUiThread(() -> { sendChapters(); say(text); });
        });
    }
    private String nameOf(Uri uri) {
        try (Cursor cursor = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst() && cursor.getString(0) != null) return cursor.getString(0);
        } catch (RuntimeException ignored) { }
        return uri.getLastPathSegment() == null ? "Chapter" : uri.getLastPathSegment();
    }
    private void opened(Intent intent) {
        if (!Intent.ACTION_VIEW.equals(intent.getAction()) || intent.getData() == null) return;
        toImport.add(intent.getData());
        importWaiting();
    }
    @Override protected void onNewIntent(Intent intent) { super.onNewIntent(intent); opened(intent); }

    // --- The window ---
    void showReader(boolean show) {
        if (!show && reader.getVisibility() == View.VISIBLE) reader.leave();
        reader.setVisibility(show ? View.VISIBLE : View.GONE);
        if (show) { reader.update(); reader.load(); } else library.requestFocus();
    }
    private void setFullScreen(boolean on) {
        if (fullScreen == on) return;
        fullScreen = on;
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController bars = getWindow().getInsetsController();
            if (bars == null) return;
            bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            if (on) bars.hide(WindowInsets.Type.systemBars()); else bars.show(WindowInsets.Type.systemBars());
        } else root.setSystemUiVisibility(on ? View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY : 0);
    }
    private void colors(JSONObject p) throws JSONException {
        int ink = Color.parseColor(p.getString("bg"));
        root.setBackgroundColor(ink);
        reader.colors(ink, Color.parseColor(p.getString("panel")), Color.parseColor(p.getString("line")), Color.parseColor(p.getString("accent")), Color.parseColor(p.getString("text")));
        boolean light = Color.luminance(ink) > 0.4;
        if (Build.VERSION.SDK_INT >= 30 && getWindow().getInsetsController() != null) {
            int flags = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            getWindow().getInsetsController().setSystemBarsAppearance(light ? flags : 0, flags);
        }
    }
    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (reader.getVisibility() == View.VISIBLE) reader.goBack(); else send("back", new JSONObject());
    }
    @Override protected void onStop() { super.onStop(); reader.leave(); }
    @Override protected void onDestroy() {
        DownloadService.show(this, false, "");
        worker.shutDown();
        files.shutdown();
        network.shutdown();
        if (library != null) { root.removeView(library); library.destroy(); library = null; }
        super.onDestroy();
    }
}
