package com.bikesurgeon.attendance;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.util.Log;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Bike Surgeon Attendance (30 Nov, Sam: "proper app, fast open, no login"). The shop screen of
 * panel.bikesurgeon.online/attendance in the app's own window, never a browser. Its page, code and face models are
 * inside the app (assets/web, put there by make-web.sh), so it opens at once; only the staff list, the photos and the
 * marks go to the server. The app's key (web-app/app-mode.js) is a shop screen on the server (update.sh), so nobody
 * logs in to mark. The admin pages (Admin login at the bottom) open from the server inside the app.
 */
public class MainActivity extends Activity {
    static final String TAG = "BSAtt";
    static final String HOST = "panel.bikesurgeon.online";
    static final String HOME = "https://" + HOST + "/attendance/";
    static final int ASK = 1, PICK_FILE = 2;

    private WebView web;
    private boolean asking;
    private PermissionRequest camAsk;
    private GeolocationPermissions.Callback placeAsk;
    private String placeOrigin;
    private ValueCallback<Uri[]> fileAsk;
    /** "common.js" -> "4": the ?v= of each script and style the app's own page names. */
    private final Map<String, String> bundled = new HashMap<>();

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);   // the shop tablet stays awake while the app is open
        web = new WebView(this);
        web.setBackgroundColor(Color.WHITE);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);   // the camera picture plays without a tap
        s.setGeolocationEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " BSAttendanceApp/2");
        CookieManager.getInstance().setAcceptCookie(true);
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Asks());
        web.setDownloadListener((url, ua, disposition, type, length) -> download(url, ua, disposition, type));
        readVersions();
        askOnce(needed());
        web.loadUrl(HOME);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }

    // ---- the files inside the app ----

    private void readVersions() {
        try (InputStream in = getAssets().open("web/index.html")) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) b.write(buf, 0, n);
            Matcher m = Pattern.compile("([A-Za-z0-9_.-]+\\.(?:js|css))\\?v=([A-Za-z0-9_.-]+)").matcher(b.toString("UTF-8"));
            while (m.find()) bundled.put(m.group(1), m.group(2));
        } catch (IOException e) {
            Log.w(TAG, "no page inside the app");
        }
    }

    /** The app's own copy of a file the page asks for, or null (then it comes from the server). */
    static String assetFor(Uri u) {
        String host = u.getHost(), path = u.getPath();
        if (host == null || path == null) return null;
        if (host.equals("cdn.jsdelivr.net") && path.endsWith("/face-api.min.js")) return "face-api.min.js";
        if (!host.equals(HOST) || !"https".equals(u.getScheme())) return null;
        if (path.equals("/attendance/") || path.equals("/attendance/index.html")) return "index.html";
        if (!path.startsWith("/attendance/")) return null;
        String rest = path.substring("/attendance/".length());
        if (rest.contains("..")) return null;
        if (rest.matches("[A-Za-z0-9_.-]+") || rest.matches("(models|wasm)/[A-Za-z0-9_.-]+")) return rest;   // wasm/: the face check's fast way
        return null;   // api/, admin/, me/: from the server
    }

    static String mime(String f) {
        if (f.endsWith(".html")) return "text/html";
        if (f.endsWith(".js")) return "application/javascript";
        if (f.endsWith(".css")) return "text/css";
        if (f.endsWith(".svg")) return "image/svg+xml";
        if (f.endsWith(".png")) return "image/png";
        if (f.endsWith(".json")) return "application/json";
        if (f.endsWith(".wasm")) return "application/wasm";
        return "application/octet-stream";
    }

    static WebResourceResponse reply(int code, String type, InputStream body) {
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-store");
        boolean text = type.startsWith("text/") || type.endsWith("javascript") || type.endsWith("json") || type.endsWith("svg+xml");
        return new WebResourceResponse(type, text ? "utf-8" : null, code, code == 200 ? "OK" : "Not Found", h, body);
    }

    private class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            if (!"GET".equalsIgnoreCase(req.getMethod())) return null;
            String asset = assetFor(req.getUrl());
            if (asset == null) return null;
            // a newer page from the server (staff page) asks for a newer file than the app has: from the server
            String v = req.getUrl().getQueryParameter("v"), have = bundled.get(asset);
            if (v != null && have != null && !v.equals(have)) return null;
            // no service worker in the app: its files are here already
            if (asset.equals("sw.js")) return reply(404, "text/plain", new ByteArrayInputStream(new byte[0]));
            try {
                return reply(200, mime(asset), getAssets().open("web/" + asset));
            } catch (IOException e) {
                return null;   // not in the app: from the server
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            if ("https".equals(u.getScheme()) && HOST.equals(u.getHost())) return false;   // the attendance pages stay in the app
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, u));
            } catch (ActivityNotFoundException e) {
                Toast.makeText(MainActivity.this, "No app on this phone opens that link", Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            Log.i(TAG, "page " + url);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
            if (!req.isForMainFrame()) return;
            Log.w(TAG, "page error " + err.getErrorCode() + " " + req.getUrl());
            view.loadDataWithBaseURL(HOME, OFFLINE, "text/html", "utf-8", null);
        }
    }

    static final String OFFLINE = "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'>"
            + "<body style='margin:0;font-family:system-ui,sans-serif;background:#fff;color:#111;display:flex;align-items:center;"
            + "justify-content:center;min-height:100vh;text-align:center'><div style='padding:24px'>"
            + "<h2 style='margin:0 0 8px'>No internet</h2><p style='color:#555;margin:0 0 20px'>Check the Wi-Fi or mobile data, then try again.</p>"
            + "<a href='/attendance/' style='display:inline-block;padding:12px 22px;border-radius:10px;background:#111;color:#fff;"
            + "text-decoration:none;font-weight:600'>Try again</a></div></body>";

    // ---- camera, location, files, downloads ----

    private boolean has(String p) {
        return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasPlace() {
        return has(Manifest.permission.ACCESS_FINE_LOCATION) || has(Manifest.permission.ACCESS_COARSE_LOCATION);
    }

    private List<String> needed() {
        List<String> need = new ArrayList<>();
        if (!has(Manifest.permission.CAMERA)) need.add(Manifest.permission.CAMERA);
        if (!hasPlace()) {
            need.add(Manifest.permission.ACCESS_FINE_LOCATION);
            need.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        return need;
    }

    /** One Android question at a time; the page's own asks wait for its answer. */
    private void askOnce(List<String> perms) {
        if (asking || perms.isEmpty()) return;
        asking = true;
        requestPermissions(perms.toArray(new String[0]), ASK);
    }

    private void answerWaiting() {
        if (camAsk != null) {
            if (has(Manifest.permission.CAMERA)) camAsk.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else camAsk.deny();
            camAsk = null;
        }
        if (placeAsk != null) {
            placeAsk.invoke(placeOrigin, hasPlace(), false);
            placeAsk = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        asking = false;
        answerWaiting();
    }

    private class Asks extends WebChromeClient {
        @Override
        public void onPermissionRequest(final PermissionRequest req) {
            runOnUiThread(() -> {
                Uri o = req.getOrigin();
                boolean video = false;
                for (String r : req.getResources()) if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) video = true;
                if (o == null || !HOST.equals(o.getHost()) || !video) { req.deny(); return; }
                if (has(Manifest.permission.CAMERA)) { req.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); return; }
                if (camAsk != null) camAsk.deny();
                camAsk = req;
                List<String> p = new ArrayList<>();
                p.add(Manifest.permission.CAMERA);
                askOnce(p);
            });
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
            Uri o = Uri.parse(origin);
            if (!HOST.equals(o.getHost())) { cb.invoke(origin, false, false); return; }
            if (hasPlace()) { cb.invoke(origin, true, false); return; }
            if (placeAsk != null) placeAsk.invoke(placeOrigin, false, false);
            placeAsk = cb;
            placeOrigin = origin;
            List<String> p = new ArrayList<>();
            p.add(Manifest.permission.ACCESS_FINE_LOCATION);
            p.add(Manifest.permission.ACCESS_COARSE_LOCATION);
            askOnce(p);
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
            if (fileAsk != null) fileAsk.onReceiveValue(null);
            fileAsk = cb;
            try {
                startActivityForResult(params.createIntent(), PICK_FILE);
                return true;
            } catch (ActivityNotFoundException e) {
                fileAsk = null;
                return false;
            }
        }

        @Override
        public boolean onConsoleMessage(ConsoleMessage m) {
            Log.i(TAG, "console " + m.messageLevel() + ": " + m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")");
            return true;
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == PICK_FILE && fileAsk != null) {
            fileAsk.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            fileAsk = null;
            return;
        }
        super.onActivityResult(code, result, data);
    }

    /** A report or slip from the admin pages: saved in Downloads with the admin's sign-in. */
    private void download(String url, String ua, String disposition, String type) {
        try {
            DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
            String cookie = CookieManager.getInstance().getCookie(url);
            if (cookie != null) r.addRequestHeader("Cookie", cookie);
            r.addRequestHeader("User-Agent", ua);
            String name = URLUtil.guessFileName(url, disposition, type);
            r.setTitle(name);
            if (type != null && !type.isEmpty()) r.setMimeType(type);
            r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
            ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(r);
            Toast.makeText(this, "Downloading " + name, Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(this, "Could not download", Toast.LENGTH_SHORT).show();
        }
    }
}
