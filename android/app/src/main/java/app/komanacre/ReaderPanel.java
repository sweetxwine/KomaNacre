package app.komanacre;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Message;
import android.text.InputType;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.ProgressBar;
import android.widget.TextView;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CancellationException;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

/** Websites in tabs, with an address bar above and the actions below. Only the current tab is loaded. */
final class ReaderPanel extends LinearLayout {
    private static final class Tab {
        String url, label = "", site = "", title = "";
        JSONObject position;
    }
    private final MainActivity app;
    private final List<Tab> tabs = new ArrayList<>();
    private final FrameLayout page;
    private final LinearLayout top, bottom;
    private final EditText address;
    private final ImageButton library, more;
    private final Button count, save, saveAll;
    private final List<Button> actions = new ArrayList<>();
    private final ProgressBar progress;
    private final TextView status;
    private final Runnable hideStatus;
    private final File sessionFile;
    private final String positionScript, restoreScript, preferenceScript, metadataScript;
    private Tab active;
    private WebView view;
    private JSONObject restore, preferences = new JSONObject();
    private PageTools.Stop saving, finding;

    ReaderPanel(MainActivity app) throws IOException {
        super(app);
        this.app = app;
        setOrientation(VERTICAL);
        sessionFile = new File(app.getFilesDir(), "reader-session.json");
        positionScript = PageTools.script(app, "position.js");
        restoreScript = PageTools.script(app, "restore-position.js");
        preferenceScript = PageTools.script(app, "preferences.js");
        metadataScript = PageTools.script(app, "metadata.js");

        top = new LinearLayout(app);
        top.setGravity(Gravity.CENTER_VERTICAL);
        library = icon(R.drawable.ic_library, "Library", v -> app.showReader(false));
        address = new EditText(app);
        address.setSingleLine(true);
        address.setTextSize(15);
        address.setSelectAllOnFocus(true);
        address.setHint("Web address");
        address.setContentDescription("Address");
        address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        address.setImeOptions(EditorInfo.IME_ACTION_GO);
        address.setOnEditorActionListener((v, action, event) -> { goToAddress(); return true; });
        count = new Button(app, null, android.R.attr.borderlessButtonStyle);
        count.setMinWidth(dp(44));
        count.setMinimumWidth(dp(44));
        count.setOnClickListener(v -> pickTab());
        more = icon(R.drawable.ic_more, "More", this::openMenu);
        top.addView(library, new LayoutParams(dp(48), dp(52)));
        top.addView(address, new LayoutParams(0, dp(44), 1));
        top.addView(count, new LayoutParams(dp(48), dp(52)));
        top.addView(more, new LayoutParams(dp(44), dp(52)));
        addView(top);

        progress = new ProgressBar(app, null, android.R.attr.progressBarStyleHorizontal);
        progress.setVisibility(INVISIBLE);
        addView(progress, new LayoutParams(LayoutParams.MATCH_PARENT, dp(3)));
        page = new FrameLayout(app);
        addView(page, new LayoutParams(LayoutParams.MATCH_PARENT, 0, 1));
        status = new TextView(app);
        status.setPadding(dp(16), dp(10), dp(16), dp(10));
        status.setVisibility(GONE);
        status.setAccessibilityLiveRegion(ACCESSIBILITY_LIVE_REGION_POLITE);
        addView(status);
        hideStatus = () -> status.setVisibility(GONE);

        bottom = new LinearLayout(app);
        action("Back", R.drawable.ic_back, v -> goBack());
        action("Bookmark", R.drawable.ic_bookmark, v -> bookmark());
        save = action("Save", R.drawable.ic_save, v -> saveThisPage());
        saveAll = action("Save all", R.drawable.ic_save_all, v -> findAllChapters());
        addView(bottom);
        restoreSession();
    }
    private int dp(int size) { return Math.round(size * getResources().getDisplayMetrics().density); }
    private ImageButton icon(int drawable, String label, OnClickListener click) {
        ImageButton button = new ImageButton(app, null, android.R.attr.borderlessButtonStyle);
        button.setImageResource(drawable);
        button.setContentDescription(label);
        button.setOnClickListener(click);
        return button;
    }
    private Button action(String label, int drawable, OnClickListener click) {
        Button button = new Button(app, null, android.R.attr.borderlessButtonStyle);
        button.setText(label);
        button.setAllCaps(false);
        button.setTextSize(12);
        button.setSingleLine(true);
        button.setEllipsize(TextUtils.TruncateAt.END);
        button.setPadding(dp(2), dp(8), dp(2), dp(6));
        button.setCompoundDrawablePadding(dp(2));
        button.setCompoundDrawablesWithIntrinsicBounds(0, drawable, 0, 0);
        button.setOnClickListener(click);
        bottom.addView(button, new LayoutParams(0, dp(58), 1));
        actions.add(button);
        return button;
    }
    void colors(int ink, int surface, int line, int accent, int text) {
        setBackgroundColor(ink);
        page.setBackgroundColor(ink);
        top.setBackgroundColor(surface);
        bottom.setBackgroundColor(surface);
        status.setBackgroundColor(line);
        status.setTextColor(text);
        address.setTextColor(text);
        address.setHintTextColor((text & 0xFFFFFF) | 0x99000000);
        address.setBackgroundTintList(ColorStateList.valueOf(line));
        progress.setProgressTintList(ColorStateList.valueOf(accent));
        count.setTextColor(accent);
        library.setImageTintList(ColorStateList.valueOf(text));
        more.setImageTintList(ColorStateList.valueOf(text));
        for (Button button : actions) { button.setTextColor(text); button.setCompoundDrawableTintList(ColorStateList.valueOf(button == saveAll ? accent : text)); }
    }
    private void say(String text, boolean keep) {
        removeCallbacks(hideStatus);
        status.setText(text);
        status.setVisibility(text.isEmpty() ? GONE : VISIBLE);
        if (!keep) postDelayed(hideStatus, 8000);
    }

    // --- Tabs ---
    boolean hasTabs() { return !tabs.isEmpty(); }
    void open(String url, String site, String title, String label) {
        Tab tab = null;
        for (Tab other : tabs) if (other.url.equals(url)) tab = other;
        if (tab == null) {
            tab = new Tab();
            tab.url = url;
            tab.label = label;
            tabs.add(tab);
        }
        if (!title.isEmpty() || tab.title.isEmpty()) { tab.site = site; tab.title = title; }
        select(tab);
        app.showReader(true);
    }
    private void select(Tab tab) {
        if (tab == active && view != null) return;
        cancelWork();
        WebView before = view;
        Tab left = active;
        active = tab;
        view = null;
        if (before != null) {
            before.setVisibility(GONE);
            // The place in the page is read before the page is closed.
            PageTools.MAIN.postDelayed(() -> discard(before), 2000);
            before.evaluateJavascript(positionScript, value -> { keepPosition(left, value); discard(before); });
        }
        update();
        load();
    }
    private void discard(WebView old) {
        if (old.getParent() == null) return;
        page.removeView(old);
        old.destroy();
    }
    /** Loads the current tab if it is not loaded yet. */
    void load() {
        if (view != null || active == null) return;
        restore = active.position;
        WebView created = new WebView(app);
        Sites.configure(created);
        created.getSettings().setSupportMultipleWindows(true);
        created.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        attach(active, created);
        page.addView(created, 0, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        view = created;
        applyPreferences();
        created.loadUrl(active.url);
    }
    private void attach(Tab tab, WebView web) {
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) { return !Sites.isWeb(request.getUrl()); }
            @Override public void onPageStarted(WebView v, String url, Bitmap icon) { moved(tab, url); }
            @Override public void doUpdateVisitedHistory(WebView v, String url, boolean reload) { moved(tab, url); }
            @Override public void onPageFinished(WebView v, String url) {
                if (v != view) return;
                applyPreferences();
                if (restore != null) v.evaluateJavascript("(" + restoreScript + ")(" + restore + ")", null);
                restore = null;
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                if (v == view) { cancelWork(); view = null; say("The page stopped working. Choose the tab again to reload it.", false); }
                discard(v);
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView v, int value) { if (v == view) { progress.setProgress(value); progress.setVisibility(value < 100 ? VISIBLE : INVISIBLE); } }
            @Override public void onReceivedTitle(WebView v, String title) { if (title != null && !title.isEmpty()) tab.label = title.substring(0, Math.min(80, title.length())); }
            @Override public boolean onCreateWindow(WebView v, boolean dialog, boolean gesture, Message result) {
                // Windows that a page opens by itself, without a tap, are almost always adverts.
                if (!gesture) return false;
                WebView catcher = new WebView(app);
                catcher.setWebViewClient(new WebViewClient() {
                    @Override public boolean shouldOverrideUrlLoading(WebView c, WebResourceRequest request) {
                        if (Sites.isWeb(request.getUrl())) open(request.getUrl().toString(), tab.site, "", "New page");
                        c.post(c::destroy);
                        return true;
                    }
                });
                ((WebView.WebViewTransport) result.obj).setWebView(catcher);
                result.sendToTarget();
                return true;
            }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams params) { return app.chooseFile(callback, params); }
        });
    }
    private void moved(Tab tab, String url) {
        if (!Sites.isWeb(Uri.parse(url))) return;
        if (!url.equals(tab.url)) tab.position = null;
        tab.url = url;
        if (tab == active) update();
    }
    void update() {
        if (active != null && !address.hasFocus()) address.setText(active.url);
        count.setText(String.valueOf(tabs.size()));
        count.setContentDescription(tabs.size() == 1 ? "1 tab" : tabs.size() + " tabs");
        save.setText(saving != null ? "Stop" : active != null && app.store.has(active.url) ? "Save again" : "Save");
        saveAll.setText(finding != null ? "Stop" : "Save all");
    }
    private void closeTab() {
        if (active == null) return;
        cancelWork();
        int at = tabs.indexOf(active);
        tabs.remove(active);
        if (view != null) discard(view);
        view = null;
        active = null;
        if (tabs.isEmpty()) app.showReader(false); else select(tabs.get(Math.min(at, tabs.size() - 1)));
        saveSession();
    }
    private void pickTab() {
        String[] names = new String[tabs.size()];
        for (int i = 0; i < names.length; i++) names[i] = (tabs.get(i) == active ? "\u2022 " : "") + (tabs.get(i).label.isEmpty() ? tabs.get(i).url : tabs.get(i).label);
        new AlertDialog.Builder(app).setTitle("Tabs").setItems(names, (dialog, i) -> select(tabs.get(i))).setNegativeButton("Close this tab", (dialog, which) -> closeTab()).show();
    }
    private void openMenu(View anchor) {
        PopupMenu menu = new PopupMenu(app, anchor);
        menu.getMenu().add("Reload").setOnMenuItemClickListener(i -> { if (view != null) view.reload(); else load(); return true; });
        menu.getMenu().add("Forward").setEnabled(view != null && view.canGoForward()).setOnMenuItemClickListener(i -> { view.goForward(); return true; });
        menu.getMenu().add("Share link").setOnMenuItemClickListener(i -> { app.startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, active.url), null)); return true; });
        menu.getMenu().add("Open in browser").setOnMenuItemClickListener(i -> {
            try { app.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(active.url))); } catch (ActivityNotFoundException e) { say("No browser was found.", false); }
            return true;
        });
        menu.getMenu().add("Close tab").setOnMenuItemClickListener(i -> { closeTab(); return true; });
        if (active != null) menu.show();
    }
    void goBack() { if (view != null && view.canGoBack()) view.goBack(); else app.showReader(false); }
    private void goToAddress() {
        String typed = address.getText().toString().trim();
        if (!typed.isEmpty() && !typed.contains("://")) typed = "https://" + typed;
        Uri uri = Uri.parse(typed);
        if (!Sites.isWeb(uri)) { say("Enter a web address, such as https://www.webtoons.com.", false); return; }
        address.clearFocus();
        app.getSystemService(InputMethodManager.class).hideSoftInputFromWindow(getWindowToken(), 0);
        if (view != null) view.loadUrl(uri.toString());
    }
    void preferences(JSONObject values) { preferences = values; applyPreferences(); }
    private void applyPreferences() {
        if (view == null) return;
        view.getSettings().setTextZoom(Math.max(75, Math.min(200, preferences.optInt("zoom", 100))));
        if (preferences.length() > 0) view.evaluateJavascript("(" + preferenceScript + ")(" + preferences + ")", null);
    }

    // --- Session ---
    private void keepPosition(Tab tab, String value) {
        try { if (tab != null && new JSONTokener(value).nextValue() instanceof JSONObject) tab.position = new JSONObject(value); } catch (JSONException ignored) { }
    }
    /** Called when the reader or the whole app goes out of view. */
    void leave() {
        Tab tab = active;
        if (view != null) view.evaluateJavascript(positionScript, value -> { keepPosition(tab, value); saveSession(); });
        saveSession();
    }
    private void saveSession() {
        try {
            JSONArray list = new JSONArray();
            for (Tab tab : tabs) list.put(new JSONObject().put("url", tab.url).put("label", tab.label).put("site", tab.site).put("title", tab.title).put("position", tab.position));
            ChapterStore.writeSafely(sessionFile, new JSONObject().put("tabs", list).put("active", tabs.indexOf(active)).toString());
        } catch (IOException | JSONException ignored) { }
    }
    private void restoreSession() {
        try (InputStream in = new FileInputStream(sessionFile)) {
            JSONObject session = new JSONObject(new String(ChapterStore.readAll(in, 8 << 20), StandardCharsets.UTF_8));
            JSONArray list = session.getJSONArray("tabs");
            for (int i = 0; i < list.length(); i++) {
                JSONObject entry = list.getJSONObject(i);
                if (!Sites.isWeb(Uri.parse(entry.getString("url")))) continue;
                Tab tab = new Tab();
                tab.url = entry.getString("url");
                tab.label = entry.optString("label");
                tab.site = entry.optString("site");
                tab.title = entry.optString("title");
                tab.position = entry.optJSONObject("position");
                tabs.add(tab);
            }
            if (!tabs.isEmpty()) active = tabs.get(Math.max(0, Math.min(tabs.size() - 1, session.optInt("active"))));
        } catch (IOException | JSONException ignored) { }
    }

    // --- Bookmark, Save and Save all ---
    private void bookmark() {
        if (active == null) return;
        Tab tab = active;
        new Thread(() -> {
            Object metadata = JSONObject.NULL;
            try { if (view != null) metadata = PageTools.run(view, metadataScript); } catch (Exception ignored) { }
            Object found = metadata;
            PageTools.MAIN.post(() -> {
                app.showReader(false);
                try { app.send("bookmark-page", new JSONObject().put("url", tab.url).put("site", tab.site).put("title", tab.title).put("metadata", found)); } catch (JSONException ignored) { }
            });
        }).start();
    }
    private void cancelWork() {
        if (saving != null) saving.on = true;
        if (finding != null) finding.on = true;
    }
    private void saveThisPage() {
        if (saving != null) { saving.on = true; return; }
        if (view == null) return;
        PageTools.Stop stop = saving = new PageTools.Stop();
        WebView web = view;
        Tab tab = active;
        String url = tab.url;
        update();
        say("Finding the pages in this chapter...", true);
        new Thread(() -> {
            String message;
            try {
                PageTools.Saved saved = app.tools.save(web, text -> PageTools.MAIN.post(() -> say(text, true)), stop);
                try { app.store.keep(saved.draft, new JSONObject().put("title", saved.title).put("url", url).put("contextTitleId", tab.title).put("site", tab.site)); }
                finally { saved.draft.discard(); }
                int pages = saved.draft.pages.length();
                message = saved.draft.missing > 0 ? "Saved " + pages + " of " + (pages + saved.draft.missing) + " pages. Choose Save again to fill the gaps."
                        : pages <= 2 ? "Saved " + pages + " page(s), which is all this page shows. If the website has a long strip or all pages view, switch to it and save again."
                        : "Saved: " + pages + " pages, " + Math.max(1, saved.draft.bytes >> 20) + " MB. Find it in the library under Saved.";
            } catch (CancellationException e) { message = "Saving stopped. Nothing was kept."; }
            catch (PageException e) { message = e.getMessage(); }
            catch (Exception e) { message = "The chapter could not be saved. " + e.getMessage(); }
            String text = message;
            PageTools.MAIN.post(() -> { saving = null; update(); say(text, false); app.sendChapters(); });
        }).start();
    }
    private void findAllChapters() {
        if (finding != null) { finding.on = true; return; }
        if (view == null) return;
        PageTools.Stop stop = finding = new PageTools.Stop();
        WebView web = view;
        Tab tab = active;
        update();
        say("Looking for the chapters of this series...", true);
        new Thread(() -> {
            String message = "";
            JSONObject found = null;
            try {
                found = app.tools.findChapters(web, false, text -> PageTools.MAIN.post(() -> say(text, true)), stop);
                if (found.getJSONArray("chapters").length() == 0 && !found.optBoolean("isChapter")) { message = "No chapter list was found here. Open the page of one series, or one of its chapters, and try again."; found = null; }
            } catch (CancellationException e) { message = "Stopped looking for chapters."; }
            catch (Exception e) { message = "The chapters could not be listed. Reload the page and try again."; }
            String text = message;
            JSONObject result = found;
            PageTools.MAIN.post(() -> {
                finding = null;
                update();
                say(text, false);
                if (result == null) return;
                app.showReader(false);
                try { app.send("chapters-found", new JSONObject().put("source", "tab").put("url", tab.url).put("title", tab.title).put("site", tab.site).put("result", result)); } catch (JSONException ignored) { }
            });
        }).start();
    }
}
