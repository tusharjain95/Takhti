package com.takhti.app;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.IOException;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/";
    private static final Map<String,String> MIME = new HashMap<>();
    private static final Set<String> ASSETS = new HashSet<>(Arrays.asList(
        "index.html", "style.css", "app.js", "storage.js", "model.js", "icon-192.png", "icon-512.png", "manifest.webmanifest"
    ));
    static {
        MIME.put("html", "text/html"); MIME.put("css", "text/css"); MIME.put("js", "text/javascript");
        MIME.put("png", "image/png"); MIME.put("webmanifest", "application/manifest+json");
    }
    private WebView notebook;

    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        notebook = new WebView(this);
        notebook.setBackgroundColor(Color.rgb(246, 243, 234));
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            notebook.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
        }
        WebSettings w = notebook.getSettings();
        w.setJavaScriptEnabled(true);
        w.setDomStorageEnabled(true);
        w.setAllowFileAccess(false);
        w.setAllowContentAccess(false);
        w.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        w.setBlockNetworkLoads(true);
        notebook.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) { return !isLocal(req.getUrl()); }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri uri = req.getUrl();
                if (!isLocal(uri) || !"GET".equals(req.getMethod())) return missing();
                String name = uri.getPath();
                if (name == null || "/".equals(name)) name = "/index.html";
                name = name.substring(1);
                if (!ASSETS.contains(name)) return missing();
                try {
                    String suffix = name.substring(name.lastIndexOf('.') + 1);
                    String mime = MIME.get(suffix);
                    return new WebResourceResponse(mime, mime.startsWith("image/") ? null : "UTF-8", 200, "OK",
                        Collections.singletonMap("Content-Security-Policy", "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"), getAssets().open(name));
                } catch (IOException e) { return missing(); }
            }
        });
        setContentView(notebook);
        notebook.loadUrl(HOME);
    }
    private static boolean isLocal(Uri uri) { return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) && (uri.getPort() == -1 || uri.getPort() == 443); }
    private static WebResourceResponse missing() { return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, null); }
    @Override public void onDestroy() { if (notebook != null) notebook.destroy(); super.onDestroy(); }
}
