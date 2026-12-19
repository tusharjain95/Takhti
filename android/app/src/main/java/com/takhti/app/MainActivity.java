package com.takhti.app;

import android.app.Activity;
import android.content.Intent;
import android.widget.FrameLayout;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebChromeClient;
import android.webkit.ValueCallback;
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
    static {
        MIME.put("html", "text/html"); MIME.put("css", "text/css"); MIME.put("js", "text/javascript");
        MIME.put("mjs", "text/javascript");
        MIME.put("png", "image/png"); MIME.put("webmanifest", "application/manifest+json");
    }
    private static final int PHOTO_REQUEST=817;
    static final int NOTIFICATION_REQUEST=819;
    private String pendingRecord;
    private WebView notebook;
    private FrameLayout holder;
    private ValueCallback<Uri[]> pendingFiles;
    private TakhtiCloudBridge cloud;

    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        notebook = new WebView(this);
        notebook.setBackgroundColor(Color.rgb(246, 243, 234));

        WebSettings w = notebook.getSettings();
        w.setJavaScriptEnabled(true);
        w.setDomStorageEnabled(true);
        w.setAllowFileAccess(false);
        w.setAllowContentAccess(false);
        w.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        w.setBlockNetworkLoads(true);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            cloud=new TakhtiCloudBridge(this);
            WebViewCompat.addWebMessageListener(notebook,"TakhtiNative",Collections.singleton("https://"+HOST),
                (view,message,origin,isMainFrame,reply)->{
                    if(isMainFrame&&isLocal(origin)&&cloud!=null)cloud.receive(message.getData(),reply);
                });
        }
        notebook.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) { return !isLocal(req.getUrl()); }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri uri = req.getUrl();
                if (!isLocal(uri) || !"GET".equals(req.getMethod())) return missing();
                String name = uri.getPath();
                if (name == null || "/".equals(name)) name = "/index.html";
                name = name.substring(1);
                // Serve whatever the build packaged, so a new module can never be
                // blocked by a stale allow-list. Path traversal and unknown types are refused.
                if (name.contains("/") || name.contains("..")) return missing();
                try {
                    String suffix = name.substring(name.lastIndexOf('.') + 1);
                    String mime = MIME.get(suffix);
                    if (mime == null) return missing();
                    Map<String,String> headers = new HashMap<>();
                    headers.put("Content-Security-Policy", "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
                    headers.put("Cache-Control", "no-store");
                    return new WebResourceResponse(mime, mime.startsWith("image/") ? null : "UTF-8", 200, "OK", headers, getAssets().open(name));
                } catch (IOException e) { return missing(); }
            }
        });
        notebook.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pendingFiles != null) pendingFiles.onReceiveValue(null);
                pendingFiles = callback;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("image/*");
                try { startActivityForResult(Intent.createChooser(pick, "Add a photo"), PHOTO_REQUEST); }
                catch (Exception e) { pendingFiles = null; callback.onReceiveValue(null); }
                return true;
            }
        });
        holder = new FrameLayout(this);
        holder.setBackgroundColor(Color.rgb(246, 243, 234));
        holder.addView(notebook, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(holder);
        ViewCompat.setOnApplyWindowInsetsListener(holder, (view, insets) -> {
            androidx.core.graphics.Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return insets;
        });
        ViewCompat.requestApplyInsets(holder);
        notebook.loadUrl(HOME);
        if(cloud!=null)cloud.attachWindow(this);
        openFromIntent(getIntent());
    }
    private void openFromIntent(Intent intent){
        if(intent==null)return;
        String recordId=intent.getStringExtra("recordId");
        if(recordId==null||recordId.isEmpty())return;
        pendingRecord=recordId;
        intent.removeExtra("recordId");
        if(notebook!=null)notebook.postDelayed(this::deliverPendingRecord,1200);
    }
    private void deliverPendingRecord(){
        String recordId=pendingRecord;
        if(recordId==null||notebook==null)return;
        pendingRecord=null;
        String quoted=recordId.replace("\\","\\\\").replace("'","\\'");
        notebook.evaluateJavascript("window.takhtiOpenRecord&&window.takhtiOpenRecord('"+quoted+"')",null);
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        setIntent(intent);
        openFromIntent(intent);
    }
    @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] results){
        super.onRequestPermissionsResult(requestCode,permissions,results);
        if(cloud!=null)cloud.onPermissionResult(requestCode,results);
    }
    private static boolean isLocal(Uri uri) { return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) && (uri.getPort() == -1 || uri.getPort() == 443); }
    private static WebResourceResponse missing() { return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, null); }
    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data) {
        super.onActivityResult(requestCode,resultCode,data);
        if(cloud!=null&&requestCode==TakhtiCloudBridge.CONSENT_REQUEST)cloud.onActivityResult(resultCode,data);
        if(cloud!=null&&requestCode==TakhtiCloudBridge.ATTACH_REQUEST)cloud.onAttachResult(resultCode,data);
        if(requestCode==PHOTO_REQUEST&&pendingFiles!=null){
            Uri[] result=null;
            try{result=WebChromeClient.FileChooserParams.parseResult(resultCode,data);}catch(Exception ignored){}
            pendingFiles.onReceiveValue(result);
            pendingFiles=null;
        }
    }
    @Override public void onBackPressed() {
        if (cloud != null && cloud.hasDialog() && notebook != null) {
            cloud.clearDialog();
            notebook.evaluateJavascript("(function(){const d=[...document.querySelectorAll('dialog[open]')].pop();if(d){d.close();return true;}return false;})()", null);
            return;
        }
        super.onBackPressed();
    }
    @Override public void onDestroy() { if(cloud!=null)cloud.dispose(); if (notebook != null) notebook.destroy(); super.onDestroy(); }
}
