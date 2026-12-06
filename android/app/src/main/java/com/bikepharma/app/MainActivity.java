package com.bikepharma.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.MediaStore;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.Log;
import android.util.SparseArray;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * The Bike Pharma app. The app screens (bikepharma.com/app.html) run inside the app itself, opened from the copy kept
 * on the phone, so the app opens at once (no Chrome, no waiting for the internet). Camera, voice search, the OTP SMS,
 * printing, saving and sharing are done by the phone itself.
 */
public final class MainActivity extends Activity {
    private static final String TAG = "BPApp";
    static final int REQ_FILES = 11;
    private static final int BLACK = 0xFF121212, WHITE = 0xFFFFFFFF, YELLOW = 0xFFFFC20E;
    private static final int MATCH = ViewGroup.LayoutParams.MATCH_PARENT, WRAP = ViewGroup.LayoutParams.WRAP_CONTENT;
    /** the opening screen waits this long for "is there a newer app?" (FRESH_FOR when a newer one is already coming) */
    private static final long HOLD_FOR_CHECK = 1200, FRESH_FOR = 4500;
    /** a turning wheel shows on the opening screen after SPINNER_AFTER; by GIVE_UP the app screen shows whatever happens */
    private static final long SPINNER_AFTER = 2500, GIVE_UP = 10_000;
    /** back after this long away: a newer app copy goes in at once; the server is asked again after RECHECK */
    private static final long AWAY_RELOAD = 10 * 60_000L, RECHECK = 5 * 60_000L;

    final Saver saver = new Saver(this);
    private Printer printer;
    private Speech speech;
    private Otp otp;
    private AppCopy copy;
    private final Boot boot = new Boot();
    private FontCache fonts;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private String token = "", bridgeJs = "", ua = "";

    private FrameLayout root, cover;
    private LinearLayout column;
    private View topBar, bottomBar, spinner, snackView;
    private WebView web;

    /** ready: the page shows its first screen; drawn: the WebView has really drawn it; released: shown to the user */
    private boolean ready, drawn, released, checking, downloading, pending, touched, justPicked;
    private long startAt, freshUntil, pausedAt, lastCheck;
    /** ms after start: the app screens said ready, were drawn, the update check ended (-1: not yet) */
    private long readyAt = -1, drawnAt = -1, checkedAt = -1;
    private int pageGen, backGen, drawsLeft;
    private Runnable drawWaiter;
    private volatile boolean shownFromNet;
    private int pageTop = BLACK, pageBottom = BLACK, barTop, barBottom;

    private ValueCallback<Uri[]> fileCb;
    private Uri cameraUri;
    private File cameraFile;

    interface Granted {
        void done(boolean ok);
    }

    private static final class Wait {
        final Granted g;
        final boolean anyOk;

        Wait(Granted g, boolean anyOk) {
            this.g = g;
            this.anyOk = anyOk;
        }
    }

    private final SparseArray<Wait> waits = new SparseArray<>();
    private final Set<String> hinted = new HashSet<>();
    private int nextReq = 100;

    private Dialog popup;
    private WebView popWeb;
    private TextView popTitle;

    private final Runnable releaseCheck = this::maybeRelease;
    private final Runnable showSpinner = () -> {
        if (spinner != null) spinner.setVisibility(View.VISIBLE);
    };
    private final Runnable dropSnackLater = this::dropSnack;
    /** the app screen never said it was ready: show what is there */
    private final Runnable giveUp = () -> {
        if (released || web == null) return;
        Log.w(TAG, "the app screen did not say it was ready; showing it anyway");
        if (!ready) onReady();
    };

    // ---------------------------------------------------------------- start

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        startAt = SystemClock.elapsedRealtime();
        Log.i(TAG, "app start" + (saved != null ? " (again, after Android closed it)" : ""));
        freshUntil = startAt + FRESH_FOR;
        copy = new AppCopy(this);
        fonts = new FontCache(this);
        printer = new Printer(this);
        speech = new Speech(this);
        otp = new Otp(this);
        token = newToken();
        bridgeJs = readAsset("bridge.js").replace("%TOKEN%", token).replace("%VERSION%", BuildConfig.VERSION_NAME);
        buildViews();
        ui.postDelayed(showSpinner, SPINNER_AFTER);
        ui.postDelayed(giveUp, GIVE_UP);
        try {
            WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
            makeWeb();
        } catch (Throwable t) {
            Log.e(TAG, "no WebView on this phone", t);
            noWebView();
            return;
        }
        loadApp(getIntent());
        checkNow();
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        cleanCache();
    }

    private void buildViews() {
        Window w = getWindow();
        root = new FrameLayout(this);
        column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        topBar = new View(this);
        bottomBar = new View(this);
        column.addView(topBar, new LinearLayout.LayoutParams(MATCH, 0));
        column.addView(bottomBar, new LinearLayout.LayoutParams(MATCH, 0));
        root.addView(column, new FrameLayout.LayoutParams(MATCH, MATCH));
        setContentView(root);
        // the opening screen (black, yellow gear, like the phone's own opening screen) is the app's first picture and
        // stays over the whole window until the app screen under it is really drawn: never a white page in between
        cover = makeCover();
        ((ViewGroup) w.getDecorView()).addView(cover, new FrameLayout.LayoutParams(MATCH, MATCH));
        if (Build.VERSION.SDK_INT >= 30) {
            // the app draws under the phone's top and bottom bars and colours them like the screen under them
            w.setDecorFitsSystemWindows(false);
            w.setStatusBarColor(Color.TRANSPARENT);
            w.setNavigationBarColor(Color.TRANSPARENT);
            w.setStatusBarContrastEnforced(false);
            w.setNavigationBarContrastEnforced(false);
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(lp);
            root.setOnApplyWindowInsetsListener((v, in) -> {
                Insets bars = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                Insets ime = in.getInsets(WindowInsets.Type.ime());
                height(topBar, bars.top);
                height(bottomBar, Math.max(bars.bottom, ime.bottom));
                column.setPadding(bars.left, 0, bars.right, 0);
                return WindowInsets.CONSUMED;
            });
        }
        applyBars(BLACK, BLACK);
    }

    /** Black with the yellow gear, like the phone's opening screen: shown while the app screen (re)loads. */
    private FrameLayout makeCover() {
        FrameLayout c = new FrameLayout(this);
        c.setBackgroundColor(BLACK);
        c.setClickable(true);
        ImageView gear = new ImageView(this);
        gear.setImageResource(R.drawable.splash);
        gear.setScaleType(ImageView.ScaleType.FIT_CENTER);
        int s = dp(Build.VERSION.SDK_INT >= 31 ? 288 : 300);
        c.addView(gear, new FrameLayout.LayoutParams(s, s, Gravity.CENTER));
        ProgressBar p = new ProgressBar(this);
        p.setIndeterminate(true);
        p.setIndeterminateTintList(ColorStateList.valueOf(YELLOW));
        p.setVisibility(View.INVISIBLE);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(dp(32), dp(32), Gravity.CENTER_HORIZONTAL | Gravity.BOTTOM);
        lp.bottomMargin = dp(96);
        c.addView(p, lp);
        spinner = p;
        return c;
    }

    @SuppressLint({"SetJavaScriptEnabled", "ClickableViewAccessibility"})
    private void makeWeb() {
        WebView w = new WebView(this) {
            @Override
            protected void onDraw(Canvas c) {
                super.onDraw(c);
                if (this == web) webDrew();
            }
        };
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setGeolocationEnabled(true);
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setUseWideViewPort(true);
        s.setTextZoom(zoom());
        s.setOffscreenPreRaster(true);
        noForceDark(s);
        if (ua.isEmpty()) ua = s.getUserAgentString() + " BikePharmaApp-Android/" + BuildConfig.VERSION_NAME;
        s.setUserAgentString(ua);
        w.setOverScrollMode(View.OVER_SCROLL_NEVER);
        w.setVerticalScrollBarEnabled(false);
        w.setHorizontalScrollBarEnabled(false);
        w.setBackgroundColor(WHITE);
        w.addJavascriptInterface(new Bridge(this, token), "__bpa");
        w.setWebViewClient(new Client());
        w.setWebChromeClient(new Chrome(false));
        w.setDownloadListener((url, agent, cd, mime, len) -> download(url, cd, mime));
        w.setOnTouchListener((v, e) -> {
            if (e.getActionMasked() == MotionEvent.ACTION_DOWN) touched = true;
            return false;
        });
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(w, true);
        column.addView(w, 1, new LinearLayout.LayoutParams(MATCH, 0, 1f));
        web = w;
    }

    @SuppressWarnings("deprecation")
    private static void noForceDark(WebSettings s) {
        // the app screens have their own dark look; never let Android 10-12 darken them a second time
        if (Build.VERSION.SDK_INT >= 29 && Build.VERSION.SDK_INT < 33) s.setForceDark(WebSettings.FORCE_DARK_OFF);
    }

    private void loadApp(Intent i) {
        Uri u = i == null ? null : i.getData();
        boot.ask(ua);
        web.loadUrl(u != null && isAppLink(u) ? appUrl(u) : AppCopy.PAGE);
    }

    /** A bikepharma.com/app link from outside (refer and earn, WhatsApp). */
    private static boolean isAppLink(Uri u) {
        String p = u.getPath();
        return "https".equalsIgnoreCase(u.getScheme()) && AppCopy.isSite(u) && p != null
                && (p.equals("/app") || p.equals("/app/") || p.equals("/app.html"));
    }

    private static String appUrl(Uri u) {
        String q = u.getEncodedQuery(), f = u.getEncodedFragment();
        return AppCopy.PAGE + (q == null ? "" : "?" + q) + (f == null ? "" : "#" + f);
    }

    private static boolean isAppUrl(String url) {
        try {
            return url != null && AppCopy.isAppPage(Uri.parse(url));
        } catch (Exception e) {
            return false;
        }
    }

    /** The app screens from the phone's copy, with the app's helpers (bridge.js) at the top. */
    private WebResourceResponse appResponse() {
        AppCopy.Copy c = copy.load();
        shownFromNet = c.fromNet;
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-store");
        return new WebResourceResponse("text/html", "utf-8", 200, "OK", h,
                new ByteArrayInputStream(AppCopy.withScript(c.html, bridgeJs)));
    }

    // ---------------------------------------------------------------- opening screen and app updates

    private void onReady() {
        if (ready || web == null) return;
        ready = true;
        if (readyAt < 0) readyAt = SystemClock.elapsedRealtime() - startAt;
        whenDrawn(pageGen, () -> {
            drawn = true;
            if (drawnAt < 0) drawnAt = SystemClock.elapsedRealtime() - startAt;
            maybeRelease();
        });
    }

    /** How long the app screens took, from their own clock (ms since they began to load). */
    private void logReady(JSONObject o) {
        StringBuilder b = new StringBuilder("app screens ready ").append(SystemClock.elapsedRealtime() - startAt)
                .append(" ms after the app screen was made: read in ").append(o.optLong("dom", -1)).append(" ms");
        JSONArray s = o.optJSONArray("boot");
        if (s != null && s.length() >= 3) {
            b.append(", first screen's data ").append(s.optLong(0)).append("-").append(s.optLong(1)).append(" ms (")
                    .append(s.optLong(2)).append(" KB)");
        }
        b.append(", ready at ").append(o.optLong("t", -1)).append(" ms");
        Log.i(TAG, b.toString());
    }

    /**
     * Runs then once the app screen is really drawn under the opening screen (not a white page): the page's state is
     * ready to draw and the WebView has drawn it a few times since. Never waits long.
     */
    private void whenDrawn(final int gen, final Runnable then) {
        final boolean[] done = {false};
        final Runnable go = () -> {
            if (done[0] || gen != pageGen) return;
            done[0] = true;
            drawWaiter = null;
            then.run();
        };
        web.postVisualStateCallback(gen, new WebView.VisualStateCallback() {
            @Override
            public void onComplete(long requestId) {
                ui.post(() -> {
                    if (done[0] || gen != pageGen || web == null) return;
                    drawsLeft = 3;
                    drawWaiter = go;
                    web.postInvalidateOnAnimation();
                });
            }
        });
        ui.postDelayed(go, 1500);
    }

    /** The WebView drew a frame (makeWeb). */
    private void webDrew() {
        if (drawWaiter == null) return;
        if (--drawsLeft > 0) {
            web.postInvalidateOnAnimation();
            return;
        }
        Runnable r = drawWaiter;
        drawWaiter = null;
        ui.post(r);
    }

    /** Fallback when the page never said "ready": look at what it shows. */
    private void checkShown(final int gen, final boolean last) {
        if (gen != pageGen || web == null || ready) return;
        web.evaluateJavascript("(function(){var v=document.getElementById('vp');"
                + "return ((v&&v.textContent)||(document.body&&document.body.innerText)||'').trim().length})()", r -> {
            if (gen != pageGen || ready) return;
            int n = 0;
            try {
                n = Integer.parseInt(r == null ? "0" : r.trim());
            } catch (Exception ignored) {
            }
            if (n >= 20) {
                onReady();
            } else if (last) {
                if (shownFromNet && copy.undo()) {
                    Log.w(TAG, "the new app copy did not open; back to the one before it");
                    reloadApp();
                } else {
                    onReady();
                }
            }
        });
    }

    /** The opening screen goes once the app screen is drawn (the first time also after "is there a newer app?"). */
    private void maybeRelease() {
        if (!ready || !drawn || isFinishing()) return;
        if (!released) {
            long hold = downloading ? FRESH_FOR : HOLD_FOR_CHECK;
            long waited = SystemClock.elapsedRealtime() - startAt;
            if (checking && waited < hold) {
                ui.removeCallbacks(releaseCheck);
                ui.postDelayed(releaseCheck, hold - waited);
                return;
            }
            released = true;
            ui.removeCallbacks(releaseCheck);
            ui.removeCallbacks(giveUp);
            getWindow().setBackgroundDrawable(new ColorDrawable(BLACK));
            long now = SystemClock.elapsedRealtime();
            Log.i(TAG, "app screen shown " + (now - startAt) + " ms after the app screen was made, "
                    + (now - android.os.Process.getStartElapsedRealtime()) + " ms after the app started (ready "
                    + readyAt + ", drawn " + drawnAt + ", update check done " + checkedAt + ")");
            try {
                reportFullyDrawn();
            } catch (RuntimeException ignored) {
            }
        }
        hideCover();
    }

    private void showCover() {
        cover.animate().cancel();
        cover.setAlpha(1f);
        cover.setVisibility(View.VISIBLE);
        spinner.setVisibility(View.INVISIBLE);
        ui.removeCallbacks(showSpinner);
        ui.postDelayed(showSpinner, 800);
        applyBars(BLACK, BLACK);
    }

    private void hideCover() {
        ui.removeCallbacks(showSpinner);
        applyBars(pageTop, pageBottom);
        if (cover.getVisibility() != View.VISIBLE) return;
        cover.animate().alpha(0f).setDuration(160).withEndAction(() -> {
            cover.setVisibility(View.GONE);
            cover.setAlpha(1f);
            spinner.setVisibility(View.INVISIBLE);
            // the bars again from what the app screen shows now (Android may have reset their icon colour meanwhile)
            if (web != null) web.evaluateJavascript("window.__bpBars&&window.__bpBars()", null);
            applyBars(pageTop, pageBottom);
        }).start();
    }

    private void checkNow() {
        if (checking) return;
        lastCheck = SystemClock.elapsedRealtime();
        checking = true;
        downloading = false;
        copy.check(ua, r -> ui.post(() -> onCheck(r)), () -> ui.post(() -> {
            downloading = true;
            maybeRelease();
        }));
    }

    private void onCheck(int r) {
        checking = false;
        downloading = false;
        if (checkedAt < 0) checkedAt = SystemClock.elapsedRealtime() - startAt;
        if (isDestroyed()) return;
        if (r == AppCopy.NEW) {
            // put the newer app in now only while the app is just opening and nobody has touched it yet
            if (SystemClock.elapsedRealtime() < freshUntil && !touched && popup == null) reloadApp();
            else pending = true;
        }
        maybeRelease();
    }

    private void reloadApp() {
        pending = false;
        if (web == null) return;
        ready = drawn = false;
        if (released) showCover();
        else readyAt = drawnAt = -1;
        boot.ask(ua);
        web.reload();
    }

    // ---------------------------------------------------------------- the phone's top and bottom bars

    private void setPageBars(int top, int bottom) {
        pageTop = top;
        pageBottom = bottom;
        if (cover.getVisibility() != View.VISIBLE) applyBars(top, bottom);
    }

    @SuppressWarnings("deprecation")
    private void applyBars(int top, int bottom) {
        if (top != barTop || bottom != barBottom) {
            barTop = top;
            barBottom = bottom;
            topBar.setBackgroundColor(top);
            bottomBar.setBackgroundColor(bottom);
            root.setBackgroundColor(bottom);
            if (BuildConfig.DEBUG) Log.d(TAG, String.format(Locale.ROOT, "bars #%06x #%06x", top & 0xFFFFFF, bottom & 0xFFFFFF));
        }
        // the icon colour is set every time: Android can reset it (for example when its own opening screen goes)
        boolean lightTop = light(top), lightBottom = light(bottom);
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = w.getInsetsController();
            if (c != null) {
                int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                int v = (lightTop ? WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS : 0)
                        | (lightBottom ? WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS : 0);
                c.setSystemBarsAppearance(v, mask);
            }
        } else {
            View d = w.getDecorView();
            int f = d.getSystemUiVisibility();
            w.setStatusBarColor(top);
            f = lightTop ? f | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : f & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) {
                w.setNavigationBarColor(bottom);
                f = lightBottom ? f | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : f & ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            d.setSystemUiVisibility(f);
        }
    }

    private static boolean light(int c) {
        double l = (0.299 * Color.red(c) + 0.587 * Color.green(c) + 0.114 * Color.blue(c)) / 255.0;
        return l > 0.6;
    }

    private static int color(String s, int fallback) {
        try {
            return s == null || s.isEmpty() ? fallback : (Color.parseColor(s) | 0xFF000000);
        } catch (Exception e) {
            return fallback;
        }
    }

    // ---------------------------------------------------------------- messages from the app screens (Bridge)

    void onBridge(String m, JSONObject o) {
        if (isDestroyed()) return;
        switch (m) {
            case "ready":
                if (!ready) logReady(o);
                onReady();
                break;
            case "bars":
                setPageBars(color(o.optString("top"), pageTop), color(o.optString("bottom"), pageBottom));
                break;
            case "print":
                printer.print(o.optString("html"), o.optString("title"));
                break;
            case "saveEnd":
                saver.end(o.optInt("id"));
                break;
            case "share":
                share(o.optString("text"), o.optString("url"), o.optString("title"));
                break;
            case "copy":
                copyText(o.optString("text"));
                break;
            case "vibrate":
                vibrate(o.optLong("ms", 30));
                break;
            case "toast":
                toast(o.optString("text"));
                break;
            case "speechStart":
                speech.start(o.optInt("id"), o.optString("lang", "en-IN"), o.optBoolean("interim"), o.optInt("max", 1));
                break;
            case "speechStop":
                speech.stop(o.optInt("id"));
                break;
            case "speechAbort":
                speech.abort(o.optInt("id"));
                break;
            case "otp":
                otp.start(o.optInt("id"));
                break;
            case "otpStop":
                otp.stop(o.optInt("id"));
                break;
            default:
                break;
        }
    }

    /** An answer to the app screens (bridge.js window.__bpn). */
    void toPage(final JSONObject o) {
        final String js = "window.__bpn&&window.__bpn(" + o + ")";
        if (Looper.myLooper() != Looper.getMainLooper()) {
            runOnUiThread(() -> toPage(o));
            return;
        }
        if (web != null) web.evaluateJavascript(js, null);
    }

    private void share(String text, String url, String title) {
        String body = text == null ? "" : text.trim();
        if (url != null && !url.isEmpty() && !body.contains(url)) body = body.isEmpty() ? url : body + "\n" + url;
        Intent i = new Intent(Intent.ACTION_SEND);
        i.setType("text/plain");
        i.putExtra(Intent.EXTRA_TEXT, body);
        if (title != null && !title.isEmpty()) i.putExtra(Intent.EXTRA_SUBJECT, title);
        try {
            startActivity(Intent.createChooser(i, title == null || title.isEmpty() ? "Share" : title));
        } catch (Exception e) {
            toast("Could not open sharing. Please try again.");
        }
    }

    private void copyText(String t) {
        try {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("Bike Pharma", t == null ? "" : t));
        } catch (Exception ignored) {
        }
    }

    @SuppressWarnings("deprecation")
    private void vibrate(long ms) {
        try {
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            long t = Math.max(1, Math.min(ms, 1000));
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(t, VibrationEffect.DEFAULT_AMPLITUDE));
            else v.vibrate(t);
        } catch (Exception ignored) {
        }
    }

    /** A file the WebView cannot show (a bill PDF, a list): into Downloads. */
    private void download(String url, String cd, String mime) {
        if (url == null || web == null) return;
        if (url.startsWith("blob:") || url.startsWith("data:")) {
            String name = URLUtil.guessFileName(url, cd, mime);
            web.evaluateJavascript("window.__bpSaveUrl&&window.__bpSaveUrl(" + JSONObject.quote(url) + ","
                    + JSONObject.quote(name) + ")", null);
        } else if (url.startsWith("https://")) {
            saver.download(url, ua, cd, mime);
        } else {
            openExternal(url);
        }
    }

    // ---------------------------------------------------------------- links

    private static String scheme(Uri u) {
        String s = u == null ? null : u.getScheme();
        return s == null ? "" : s.toLowerCase(Locale.ROOT);
    }

    private static boolean isPayment(Uri u) {
        String h = u.getHost();
        if (h == null) return false;
        h = h.toLowerCase(Locale.ROOT);
        return h.equals("rzp.io") || h.equals("razorpay.com") || h.endsWith(".razorpay.com") || h.equals("razorpay.me")
                || h.endsWith(".razorpay.me");
    }

    /** Where a link from the app screen goes. true: not into the app screen itself. */
    private boolean route(Uri u, boolean mainFrame) {
        String s = scheme(u);
        if (s.equals("about") || s.equals("blob") || s.equals("data") || s.equals("javascript")) return false;
        boolean http = s.equals("https") || s.equals("http");
        if (!mainFrame) {
            if (http) return false;
            openExternal(u.toString());
            return true;
        }
        if (http && AppCopy.isAppPage(u)) return false;
        if (http && (AppCopy.isSite(u) || isPayment(u))) {
            openPage(u.toString());
            return true;
        }
        openExternal(u.toString());
        return true;
    }

    /** Phone calls, WhatsApp, UPI apps, maps, other websites: the phone's own apps. */
    private void openExternal(String url) {
        if (url == null || url.isEmpty()) return;
        try {
            Intent i;
            if (url.startsWith("intent:")) {
                i = Intent.parseUri(url, Intent.URI_INTENT_SCHEME);
                i.addCategory(Intent.CATEGORY_BROWSABLE);
                i.setComponent(null);
                i.setSelector(null);
                i.setFlags(i.getFlags() & ~(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                        | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION));
                try {
                    startActivity(i);
                } catch (ActivityNotFoundException e) {
                    String fb = i.getStringExtra("browser_fallback_url");
                    if (fb != null && fb.startsWith("https://")) view(fb);
                    else if (i.getPackage() != null) view("market://details?id=" + i.getPackage());
                    else throw e;
                }
                return;
            }
            view(url);
        } catch (Exception e) {
            toast("No app on this phone can open this link.");
        }
    }

    private void view(String url) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        i.addCategory(Intent.CATEGORY_BROWSABLE);
        startActivity(i);
    }

    // ---------------------------------------------------------------- pages of bikepharma.com over the app (privacy, delete account, payments)

    private void openPage(String url) {
        WebView c = child(true);
        c.loadUrl(url);
        showPopup(c);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView child(boolean decided) {
        final WebView c = new WebView(this);
        WebSettings s = c.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false);
        s.setGeolocationEnabled(true);
        s.setTextZoom(zoom());
        s.setUserAgentString(ua);
        noForceDark(s);
        CookieManager.getInstance().setAcceptThirdPartyCookies(c, true);
        c.setWebViewClient(new PopClient(decided));
        c.setWebChromeClient(new Chrome(true));
        c.setDownloadListener((url, agent, cd, mime, len) -> {
            download(url, cd, mime);
            if (c != popWeb) drop(c);
            else if (!c.canGoBack()) closePopup();
        });
        return c;
    }

    private void drop(final WebView c) {
        ui.post(() -> {
            if (c == popWeb) closePopup();
            else c.destroy();
        });
    }

    private void showPopup(final WebView c) {
        if (popWeb == c || isFinishing()) return;
        closePopup();
        final Dialog d = new Dialog(this, android.R.style.Theme_DeviceDefault_Light_NoActionBar) {
            @Override
            @SuppressWarnings("deprecation")
            public void onBackPressed() {
                popBack(c);
            }
        };
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackgroundColor(WHITE);
        LinearLayout head = new LinearLayout(this);
        head.setOrientation(LinearLayout.HORIZONTAL);
        head.setGravity(Gravity.CENTER_VERTICAL);
        head.setPadding(dp(4), 0, dp(16), 0);
        ImageButton x = new ImageButton(this);
        x.setImageResource(R.drawable.ic_close);
        TypedValue tv = new TypedValue();
        if (getTheme().resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, tv, true)) x.setBackgroundResource(tv.resourceId);
        else x.setBackground(null);
        x.setContentDescription("Close");
        x.setOnClickListener(v -> closePopup());
        head.addView(x, new LinearLayout.LayoutParams(dp(48), dp(48)));
        TextView t = new TextView(this);
        t.setSingleLine(true);
        t.setEllipsize(TextUtils.TruncateAt.END);
        t.setTextColor(BLACK);
        t.setTextSize(17);
        t.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        t.setPadding(dp(8), 0, 0, 0);
        t.setText("Bike Pharma");
        head.addView(t, new LinearLayout.LayoutParams(0, WRAP, 1f));
        box.addView(head, new LinearLayout.LayoutParams(MATCH, dp(56)));
        View line = new View(this);
        line.setBackgroundColor(0xFFE8E8E8);
        box.addView(line, new LinearLayout.LayoutParams(MATCH, Math.max(1, dp(1))));
        if (c.getParent() instanceof ViewGroup) ((ViewGroup) c.getParent()).removeView(c);
        box.addView(c, new LinearLayout.LayoutParams(MATCH, 0, 1f));
        d.setContentView(box);
        final Window w = d.getWindow();
        if (w != null) {
            w.setLayout(MATCH, MATCH);
            w.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
            lightBars(w, box);
        }
        d.setOnDismissListener(di -> {
            if (popup == d) {
                popup = null;
                popWeb = null;
                popTitle = null;
            }
            if (c.getParent() instanceof ViewGroup) ((ViewGroup) c.getParent()).removeView(c);
            c.destroy();
        });
        popup = d;
        popWeb = c;
        popTitle = t;
        d.show();
        if (Build.VERSION.SDK_INT >= 30 && w != null) {
            WindowInsetsController ic = w.getInsetsController();
            int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (ic != null) ic.setSystemBarsAppearance(light, light);
        }
        if (Build.VERSION.SDK_INT >= 33) {
            d.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, () -> popBack(c));
        }
    }

    @SuppressWarnings("deprecation")
    private void lightBars(Window w, View box) {
        if (Build.VERSION.SDK_INT >= 30) {
            w.setDecorFitsSystemWindows(false);
            w.setStatusBarColor(Color.TRANSPARENT);
            w.setNavigationBarColor(Color.TRANSPARENT);
            w.setNavigationBarContrastEnforced(false);
            box.setOnApplyWindowInsetsListener((v, in) -> {
                Insets b = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                Insets k = in.getInsets(WindowInsets.Type.ime());
                v.setPadding(b.left, b.top, b.right, Math.max(b.bottom, k.bottom));
                return WindowInsets.CONSUMED;
            });
        } else {
            w.setStatusBarColor(WHITE);
            int f = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) {
                w.setNavigationBarColor(WHITE);
                f |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            w.getDecorView().setSystemUiVisibility(f);
        }
    }

    private void popBack(WebView c) {
        if (c.canGoBack()) c.goBack();
        else closePopup();
    }

    private void closePopup() {
        Dialog d = popup;
        popup = null;
        popWeb = null;
        popTitle = null;
        if (d != null) {
            try {
                d.dismiss();
            } catch (Exception ignored) {
            }
        }
    }

    private static String titleOf(WebView v, String title) {
        if (title != null && !title.trim().isEmpty() && !title.startsWith("http") && !title.startsWith("about:")) return title.trim();
        try {
            String h = Uri.parse(v.getUrl()).getHost();
            return h == null ? "Bike Pharma" : h.replaceFirst("^www\\.", "");
        } catch (Exception e) {
            return "Bike Pharma";
        }
    }

    // ---------------------------------------------------------------- photos and files for the app screens

    private boolean chooseFiles(final ValueCallback<Uri[]> cb, WebChromeClient.FileChooserParams p) {
        if (fileCb != null) fileCb.onReceiveValue(null);
        fileCb = cb;
        final String[] mimes = mimes(p.getAcceptTypes());
        boolean images = false;
        for (String m : mimes) if (m.startsWith("image/") || m.equals("*/*")) images = true;
        final boolean multiple = p.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE;
        final boolean capture = p.isCaptureEnabled();
        if (!images) {
            pickFiles(mimes, multiple, false);
            return true;
        }
        // the phone's camera app may only be opened once Camera is allowed for this app
        withPermission(new String[]{Manifest.permission.CAMERA}, false, ok -> {
            if (fileCb != cb) return;
            if (ok && capture) openCamera(mimes, multiple);
            else pickFiles(mimes, multiple, ok);
        });
        return true;
    }

    private static String[] mimes(String[] accept) {
        Set<String> out = new LinkedHashSet<>();
        if (accept != null) {
            for (String a : accept) {
                if (a == null) continue;
                for (String one : a.split(",")) {
                    String m = one.trim().toLowerCase(Locale.ROOT);
                    if (m.isEmpty()) continue;
                    if (m.startsWith(".")) m = MimeTypeMap.getSingleton().getMimeTypeFromExtension(m.substring(1));
                    if (m != null && m.contains("/")) out.add(m);
                }
            }
        }
        if (out.isEmpty()) out.add("*/*");
        return out.toArray(new String[0]);
    }

    private void pickFiles(String[] mimes, boolean multiple, boolean camera) {
        Intent get = new Intent(Intent.ACTION_GET_CONTENT);
        get.addCategory(Intent.CATEGORY_OPENABLE);
        get.setType(mimes.length == 1 ? mimes[0] : "*/*");
        if (mimes.length > 1) get.putExtra(Intent.EXTRA_MIME_TYPES, mimes);
        if (multiple) get.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        boolean photos = mimes.length == 1 && mimes[0].startsWith("image/");
        Intent ch = Intent.createChooser(get, photos ? "Add a photo" : "Add a file");
        if (camera) {
            Intent cam = cameraIntent();
            if (cam != null) ch.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{cam});
        }
        try {
            startActivityForResult(ch, REQ_FILES);
        } catch (Exception e) {
            filesDone(null);
            toast("No app on this phone can pick files.");
        }
    }

    private void openCamera(String[] mimes, boolean multiple) {
        Intent cam = cameraIntent();
        if (cam == null) {
            pickFiles(mimes, multiple, false);
            return;
        }
        try {
            startActivityForResult(cam, REQ_FILES);
        } catch (Exception e) {
            pickFiles(mimes, multiple, false);
        }
    }

    private Intent cameraIntent() {
        try {
            File dir = new File(getCacheDir(), "camera");
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
            cameraFile = new File(dir, "photo-" + System.currentTimeMillis() + ".jpg");
            cameraUri = FileProvider.getUriForFile(this, getPackageName() + ".files", cameraFile);
            Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            i.putExtra(MediaStore.EXTRA_OUTPUT, cameraUri);
            i.setClipData(ClipData.newRawUri("photo", cameraUri));
            i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            return i;
        } catch (Exception e) {
            cameraFile = null;
            cameraUri = null;
            return null;
        }
    }

    private void filesResult(int code, Intent data) {
        Uri[] out = null;
        if (code == RESULT_OK) {
            ClipData cd = data == null ? null : data.getClipData();
            boolean camEcho = cd != null && cd.getItemCount() == 1 && cameraUri != null && cameraUri.equals(cd.getItemAt(0).getUri());
            if (cd != null && cd.getItemCount() > 0 && !camEcho) {
                List<Uri> l = new ArrayList<>();
                for (int i = 0; i < cd.getItemCount(); i++) {
                    Uri u = cd.getItemAt(i).getUri();
                    if (u != null) l.add(u);
                }
                if (!l.isEmpty()) out = l.toArray(new Uri[0]);
            }
            if (out == null && data != null && data.getData() != null) out = new Uri[]{data.getData()};
            if (out == null && cameraFile != null && cameraFile.length() > 0) out = new Uri[]{cameraUri};
        }
        filesDone(out);
    }

    private void filesDone(Uri[] out) {
        boolean usedCamera = out != null && out.length == 1 && cameraUri != null && cameraUri.equals(out[0]);
        if (!usedCamera && cameraFile != null) {
            //noinspection ResultOfMethodCallIgnored
            cameraFile.delete();
        }
        cameraFile = null;
        cameraUri = null;
        if (fileCb != null) {
            fileCb.onReceiveValue(out);
            fileCb = null;
        }
    }

    // ---------------------------------------------------------------- camera, microphone and location for the app screens

    private void allowMedia(final PermissionRequest r) {
        Uri o = r.getOrigin();
        if (o == null || !AppCopy.isSite(o)) {
            r.deny();
            return;
        }
        final List<String> res = new ArrayList<>(), perms = new ArrayList<>();
        for (String x : r.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(x)) {
                res.add(x);
                perms.add(Manifest.permission.CAMERA);
            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(x)) {
                res.add(x);
                perms.add(Manifest.permission.RECORD_AUDIO);
            }
        }
        if (res.isEmpty()) {
            r.deny();
            return;
        }
        withPermission(perms.toArray(new String[0]), true, ok -> {
            List<String> give = new ArrayList<>();
            for (int i = 0; i < res.size(); i++) if (has(perms.get(i))) give.add(res.get(i));
            if (give.isEmpty()) r.deny();
            else r.grant(give.toArray(new String[0]));
        });
    }

    private boolean has(String p) {
        return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED;
    }

    /** Asks the phone for permissions (once), then g.done(allowed). anyOk: one of them is enough. */
    void withPermission(String[] perms, boolean anyOk, Granted g) {
        List<String> need = new ArrayList<>();
        boolean any = false;
        for (String p : perms) {
            if (has(p)) any = true;
            else need.add(p);
        }
        if (need.isEmpty() || (anyOk && any)) {
            g.done(true);
            return;
        }
        int req = nextReq++;
        if (nextReq > 999) nextReq = 100;
        waits.put(req, new Wait(g, anyOk));
        requestPermissions(need.toArray(new String[0]), req);
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        super.onRequestPermissionsResult(req, perms, res);
        Wait w = waits.get(req);
        if (w == null) return;
        waits.remove(req);
        boolean all = res.length > 0, any = false;
        String refused = null;
        for (int i = 0; i < res.length; i++) {
            if (res[i] == PackageManager.PERMISSION_GRANTED) {
                any = true;
            } else {
                all = false;
                if (refused == null && i < perms.length) refused = perms[i];
            }
        }
        boolean ok = w.anyOk ? any : all;
        if (!ok && refused != null && !shouldShowRequestPermissionRationale(refused)) settingsHint(refused);
        w.g.done(ok);
    }

    /** "Don't allow" for good: say once where to turn it on. */
    private void settingsHint(String p) {
        String what = Manifest.permission.CAMERA.equals(p) ? "Camera"
                : Manifest.permission.RECORD_AUDIO.equals(p) ? "Microphone"
                : p.startsWith("android.permission.ACCESS_") ? "Location" : null;
        if (what == null || !hinted.add(what)) return;
        snack(what + " is off for Bike Pharma. Turn it on in Settings.", "Settings", () -> {
            try {
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)));
            } catch (Exception ignored) {
            }
        });
    }

    // ---------------------------------------------------------------- WebView clients

    private final class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            if (!"GET".equalsIgnoreCase(r.getMethod())) return null;
            Uri u = r.getUrl();
            try {
                if (r.isForMainFrame() && AppCopy.isAppPage(u)) return appResponse();
                if (!r.isForMainFrame() && Boot.isBoot(u)) return boot.take();
                String h = u.getHost();
                if (h != null && FontCache.isFontHost(h)) return fonts.get(u.toString(), ua);
            } catch (Exception e) {
                Log.w(TAG, "could not answer from the phone: " + u, e);
            }
            return null;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return route(r.getUrl(), r.isForMainFrame());
        }

        @Override
        public void onPageStarted(WebView v, String url, Bitmap icon) {
            if (v != web || !isAppUrl(url)) return;
            pageGen++;
            ready = drawn = false;
        }

        @Override
        public void onPageFinished(WebView v, String url) {
            if (v != web || !isAppUrl(url)) return;
            final int gen = pageGen;
            ui.postDelayed(() -> checkShown(gen, false), 1500);
            ui.postDelayed(() -> checkShown(gen, true), 8000);
        }

        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            if (v == web) rebuildWeb();
            else drop(v);
            return true;
        }
    }

    /** A window the app screen opened (window.open, target=_blank), or a site page shown over the app. */
    private final class PopClient extends WebViewClient {
        private boolean decided, pay;

        PopClient(boolean decided) {
            this.decided = decided;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return go(v, r.getUrl(), r.isForMainFrame());
        }

        @Override
        public void onPageStarted(WebView v, String url, Bitmap icon) {
            if (!decided && url != null) go(v, Uri.parse(url), true);
        }

        private boolean go(WebView v, Uri u, boolean main) {
            String s = scheme(u);
            boolean http = s.equals("https") || s.equals("http");
            boolean local = s.equals("about") || s.equals("blob") || s.equals("data") || s.equals("javascript");
            if (!main) {
                if (http || local) return false;
                openExternal(u.toString());
                return true;
            }
            if (!decided) {
                if (s.isEmpty() || s.equals("about")) return false; // window.open('') first: wait for its real page
                decided = true;
                if (http && AppCopy.isAppPage(u)) {
                    drop(v);
                    return true;
                }
                if (s.equals("blob") || s.equals("data") || (http && (AppCopy.isSite(u) || isPayment(u)))) {
                    pay = http && isPayment(u);
                    showPopup(v);
                    return false;
                }
                openExternal(u.toString());
                drop(v);
                return true;
            }
            if (local) return false;
            if (http) {
                if (AppCopy.isAppPage(u)) {
                    // the page sends the customer back to the app (after deleting the account, after paying)
                    closePopup();
                    reloadApp();
                    return true;
                }
                if (isPayment(u)) pay = true;
                if (pay || AppCopy.isSite(u)) return false; // a bank's page during a payment stays here
            }
            openExternal(u.toString());
            return true;
        }

        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            drop(v);
            return true;
        }
    }

    private final class Chrome extends WebChromeClient {
        private final boolean pop;

        Chrome(boolean pop) {
            this.pop = pop;
        }

        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            return chooseFiles(cb, p);
        }

        @Override
        public void onPermissionRequest(PermissionRequest r) {
            allowMedia(r);
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(final String origin, final GeolocationPermissions.Callback cb) {
            if (!AppCopy.isSite(origin)) {
                cb.invoke(origin, false, false);
                return;
            }
            withPermission(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, true,
                    ok -> cb.invoke(origin, ok, false));
        }

        @Override
        public boolean onCreateWindow(WebView v, boolean dialog, boolean gesture, Message msg) {
            if (pop || msg == null || !(msg.obj instanceof WebView.WebViewTransport)) return false;
            WebView c = child(false);
            ((WebView.WebViewTransport) msg.obj).setWebView(c);
            msg.sendToTarget();
            return true;
        }

        @Override
        public void onCloseWindow(WebView v) {
            if (v == popWeb) closePopup();
        }

        @Override
        public void onReceivedTitle(WebView v, String title) {
            if (pop && v == popWeb && popTitle != null) popTitle.setText(titleOf(v, title));
        }

        @Override
        public boolean onJsAlert(WebView v, String url, String msg, JsResult r) {
            return jsDialog(msg, false, null, r);
        }

        @Override
        public boolean onJsConfirm(WebView v, String url, String msg, JsResult r) {
            return jsDialog(msg, true, null, r);
        }

        @Override
        public boolean onJsPrompt(WebView v, String url, String msg, String value, JsPromptResult r) {
            return jsDialog(msg, true, value == null ? "" : value, r);
        }

        @Override
        public boolean onJsBeforeUnload(WebView v, String url, String msg, JsResult r) {
            r.confirm();
            return true;
        }

        @Override
        public Bitmap getDefaultVideoPoster() {
            // the camera scanner's video before the first picture: nothing, not a grey play button
            return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
        }

        @Override
        public boolean onConsoleMessage(ConsoleMessage m) {
            if (BuildConfig.DEBUG) Log.d(TAG, m.messageLevel() + " " + m.message() + " @" + m.sourceId() + ":" + m.lineNumber());
            return true;
        }
    }

    /** alert / confirm / prompt from a page, without the page address on top. */
    private boolean jsDialog(String msg, boolean cancel, String prompt, final JsResult r) {
        if (isFinishing() || isDestroyed()) {
            r.cancel();
            return true;
        }
        AlertDialog.Builder b = new AlertDialog.Builder(this, R.style.Dialog_BikePharma).setMessage(msg);
        final EditText in = prompt == null ? null : new EditText(this);
        if (in != null) {
            in.setText(prompt);
            in.setSingleLine(true);
            FrameLayout box = new FrameLayout(this);
            box.setPadding(dp(20), dp(4), dp(20), 0);
            box.addView(in);
            b.setView(box);
        }
        b.setPositiveButton("OK", (d, w) -> {
            if (in != null && r instanceof JsPromptResult) ((JsPromptResult) r).confirm(in.getText().toString());
            else r.confirm();
        });
        if (cancel) b.setNegativeButton("Cancel", (d, w) -> r.cancel());
        b.setOnCancelListener(d -> r.cancel());
        try {
            b.show();
        } catch (Exception e) {
            r.cancel();
        }
        return true;
    }

    // ---------------------------------------------------------------- the app screen's renderer stopped (low memory)

    private void rebuildWeb() {
        closePopup();
        speech.stopNow();
        otp.destroy();
        filesDone(null);
        if (web != null) {
            final WebView dead = web;
            column.removeView(dead);
            web = null;
            ui.post(dead::destroy);
        }
        ready = drawn = false;
        if (released) showCover();
        try {
            makeWeb();
        } catch (Throwable t) {
            noWebView();
            return;
        }
        boot.ask(ua);
        web.loadUrl(AppCopy.PAGE);
    }

    private void noWebView() {
        released = true;
        ui.removeCallbacks(showSpinner);
        ui.removeCallbacks(giveUp);
        if (cover != null) cover.setVisibility(View.GONE);
        getWindow().setBackgroundDrawable(new ColorDrawable(BLACK));
        root.removeAllViews();
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(dp(32), dp(32), dp(32), dp(32));
        box.setBackgroundColor(BLACK);
        TextView t = new TextView(this);
        t.setText("Bike Pharma needs Android System WebView. Please update it from Play Store, then open the app again.");
        t.setTextColor(WHITE);
        t.setTextSize(16);
        t.setGravity(Gravity.CENTER);
        box.addView(t, new LinearLayout.LayoutParams(MATCH, WRAP));
        TextView b = new TextView(this);
        b.setText("Open Play Store");
        b.setTextColor(YELLOW);
        b.setTextSize(16);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setPadding(dp(16), dp(20), dp(16), dp(12));
        b.setOnClickListener(v -> openExternal("market://details?id=com.google.android.webview"));
        box.addView(b, new LinearLayout.LayoutParams(WRAP, WRAP));
        root.addView(box, new FrameLayout.LayoutParams(MATCH, MATCH));
    }

    // ---------------------------------------------------------------- Back

    private void back() {
        if (web == null || !released || !ready) {
            moveTaskToBack(true);
            return;
        }
        // first a sheet or a zoomed picture on the app screen closes, then the app screen goes one step back
        final int me = ++backGen;
        final boolean[] answered = {false};
        web.evaluateJavascript("window.__bpBack?window.__bpBack():''", r -> {
            if (answered[0] || me != backGen) return;
            answered[0] = true;
            if (r == null || !r.contains("closed")) historyBack();
        });
        ui.postDelayed(() -> {
            if (answered[0] || me != backGen) return;
            answered[0] = true;
            historyBack();
        }, 700);
    }

    private void historyBack() {
        if (web != null && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        back();
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent e) {
        if (!released) return true;
        return super.dispatchTouchEvent(e);
    }

    // ---------------------------------------------------------------- life

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        Uri u = i == null ? null : i.getData();
        if (u != null && isAppLink(u) && web != null) {
            closePopup();
            boot.ask(ua);
            web.loadUrl(appUrl(u));
        }
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (web != null) web.onResume();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (pausedAt == 0 || web == null) return;
        long now = SystemClock.elapsedRealtime();
        long away = now - pausedAt;
        pausedAt = 0;
        if (away >= AWAY_RELOAD) {
            freshUntil = now + FRESH_FOR;
            touched = false;
            // never right after a photo, file or OTP came back to the app screen
            if (pending && popup == null && fileCb == null && !justPicked) reloadApp();
        }
        justPicked = false;
        if (now - lastCheck >= RECHECK) checkNow();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) CookieManager.getInstance().flush();
    }

    @Override
    protected void onStop() {
        super.onStop();
        pausedAt = SystemClock.elapsedRealtime();
        if (speech != null) speech.stopNow();
        if (web != null) web.onPause();
    }

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        if (web != null) web.getSettings().setTextZoom(zoom());
    }

    @Override
    protected void onActivityResult(int req, int code, Intent data) {
        super.onActivityResult(req, code, data);
        justPicked = true;
        if (req == REQ_FILES) filesResult(code, data);
        else if (req == Otp.REQ) otp.onConsent(code, data);
    }

    @Override
    protected void onDestroy() {
        Log.i(TAG, "app screen closed" + (isChangingConfigurations() ? " (to be made again)" : ""));
        ui.removeCallbacksAndMessages(null);
        if (otp != null) otp.destroy();
        if (speech != null) speech.stopNow();
        if (printer != null) printer.destroy();
        closePopup();
        if (fileCb != null) {
            fileCb.onReceiveValue(null);
            fileCb = null;
        }
        if (web != null) {
            column.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    // ---------------------------------------------------------------- small things

    void toast(final String text) {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            runOnUiThread(() -> toast(text));
            return;
        }
        if (text == null || text.isEmpty() || isFinishing()) return;
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    /** A note at the bottom with one button (Open, Settings). */
    void snack(final String text, final String action, final Runnable run) {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            runOnUiThread(() -> snack(text, action, run));
            return;
        }
        if (isFinishing() || root == null) return;
        dropSnack();
        LinearLayout s = new LinearLayout(this);
        s.setOrientation(LinearLayout.HORIZONTAL);
        s.setGravity(Gravity.CENTER_VERTICAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xFF1F1F1F);
        bg.setCornerRadius(dp(12));
        s.setBackground(bg);
        s.setElevation(dp(6));
        s.setPadding(dp(16), dp(6), dp(6), dp(6));
        s.setClickable(true);
        TextView t = new TextView(this);
        t.setText(text);
        t.setTextColor(WHITE);
        t.setTextSize(14);
        t.setMaxLines(3);
        t.setEllipsize(TextUtils.TruncateAt.END);
        t.setPadding(0, dp(8), 0, dp(8));
        s.addView(t, new LinearLayout.LayoutParams(0, WRAP, 1f));
        if (action != null && run != null) {
            TextView b = new TextView(this);
            b.setText(action);
            b.setTextColor(YELLOW);
            b.setTextSize(14);
            b.setTypeface(Typeface.DEFAULT_BOLD);
            b.setPadding(dp(12), dp(10), dp(12), dp(10));
            b.setOnClickListener(v -> {
                dropSnack();
                run.run();
            });
            s.addView(b, new LinearLayout.LayoutParams(WRAP, WRAP));
        }
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(MATCH, WRAP, Gravity.BOTTOM);
        lp.setMargins(dp(12), 0, dp(12), bottomBar.getHeight() + dp(16));
        root.addView(s, lp);
        snackView = s;
        s.setAlpha(0f);
        s.setTranslationY(dp(16));
        s.animate().alpha(1f).translationY(0f).setDuration(180).start();
        ui.postDelayed(dropSnackLater, 6000);
    }

    private void dropSnack() {
        ui.removeCallbacks(dropSnackLater);
        if (snackView != null) {
            root.removeView(snackView);
            snackView = null;
        }
    }

    /** The phone's text size (Settings > Display), kept within what the app screens are made for. */
    private int zoom() {
        float f = getResources().getConfiguration().fontScale;
        return Math.round(Math.max(0.85f, Math.min(1.3f, f)) * 100);
    }

    private int dp(float v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private static void height(View v, int h) {
        ViewGroup.LayoutParams lp = v.getLayoutParams();
        if (lp != null && lp.height != h) {
            lp.height = h;
            v.setLayoutParams(lp);
        }
    }

    private static String newToken() {
        byte[] b = new byte[16];
        new SecureRandom().nextBytes(b);
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format(Locale.ROOT, "%02x", x));
        return s.toString();
    }

    private String readAsset(String name) {
        try {
            return new String(AppCopy.readAll(getAssets().open(name)), StandardCharsets.UTF_8);
        } catch (Exception e) {
            Log.e(TAG, "missing asset " + name, e);
            return "";
        }
    }

    /** Camera photos and shared files older than a day. */
    private void cleanCache() {
        final File cache = getCacheDir();
        new Thread(() -> {
            long old = System.currentTimeMillis() - 24 * 3600_000L;
            for (String d : new String[]{"camera", "shared"}) {
                File[] fs = new File(cache, d).listFiles();
                if (fs == null) continue;
                for (File f : fs) {
                    //noinspection ResultOfMethodCallIgnored
                    if (f.lastModified() < old) f.delete();
                }
            }
        }, "bp-clean").start();
    }
}
