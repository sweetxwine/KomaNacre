package app.komanacre;

import android.annotation.SuppressLint;
import android.content.Context;
import android.net.Uri;
import android.webkit.CookieManager;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.Map;

/** Settings for web views, and the two addresses that only the library can open. */
final class Sites {
    static final String APP = "app.komanacre.example", OFFLINE = "offline.komanacre.example";
    private static final Map<String, String> TYPES = Map.ofEntries(Map.entry("html", "text/html"), Map.entry("js", "text/javascript"), Map.entry("css", "text/css"), Map.entry("svg", "image/svg+xml"),
            Map.entry("jpg", "image/jpeg"), Map.entry("png", "image/png"), Map.entry("webp", "image/webp"), Map.entry("gif", "image/gif"), Map.entry("avif", "image/avif"));

    static boolean isWeb(Uri uri) { return ("http".equals(uri.getScheme()) || "https".equals(uri.getScheme())) && uri.getHost() != null; }

    @SuppressLint("SetJavaScriptEnabled")
    static void configure(WebView view) {
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, true);
    }

    /** Answers for the library's own addresses. Null means that the request goes to the internet. */
    static WebResourceResponse answer(Context context, File chapters, Uri uri) {
        String path = uri.getPath() == null ? "" : uri.getPath().replaceFirst("^/", "");
        boolean app = APP.equals(uri.getHost());
        if (!app && !OFFLINE.equals(uri.getHost())) return null;
        try {
            if (!path.matches("[A-Za-z0-9_./-]+") || path.contains("..")) throw new IOException();
            if (!app && !path.matches("[0-9a-f]{32}/\\d{3,4}\\.[a-z]{3,4}")) throw new IOException();
            InputStream in = app ? context.getAssets().open("public/" + path) : new FileInputStream(new File(chapters, path));
            String type = TYPES.get(path.substring(path.lastIndexOf('.') + 1));
            return new WebResourceResponse(type == null ? "application/octet-stream" : type, type != null && type.startsWith("text/") ? "utf-8" : null, 200, "OK", Collections.singletonMap("Cache-Control", app ? "no-cache" : "max-age=3600"), in);
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
    }
}
