package app.komanacre;

import android.content.Context;
import android.view.View;
import android.webkit.WebView;

/** A web view that keeps working while the app is in the background, so that downloads can go on. */
final class LiveWebView extends WebView {
    LiveWebView(Context context) { super(context); }

    @Override protected void onWindowVisibilityChanged(int visibility) {
        super.onWindowVisibilityChanged(View.VISIBLE);
    }
}
