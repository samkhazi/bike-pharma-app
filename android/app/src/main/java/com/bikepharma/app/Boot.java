package com.bikepharma.app;

import android.net.Uri;
import android.os.SystemClock;
import android.util.Log;
import android.webkit.CookieManager;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * The app screens' first question to the server: /api/boot (who is logged in, and the shop's data for them). The app asks
 * it itself the moment the app screens start to load, while the WebView still starts and reads them, and hands the answer
 * over when the app screens ask. So the first screen does not wait for the internet after all that. The same login
 * (cookies) as the app screens; cookies the server sets go into the app screens' cookies first. One answer per load, used
 * once; any later /api/boot goes to the server as usual.
 */
final class Boot {
    private static final String TAG = "BPApp";
    private static final String PATH = "/api/boot", URL_ = AppCopy.SITE + PATH;
    /** an answer older than this is not used (the app screens did not ask it in time) */
    private static final long FRESH = 30_000;
    /** the app screens wait at most this long for an answer still on its way */
    private static final long WAIT = 45_000;

    private static final class Ask {
        final long at = SystemClock.elapsedRealtime();
        boolean done, failed, taken;
        int code;
        byte[] body;
    }

    private final Object lock = new Object();
    private Ask current;

    static boolean isBoot(Uri u) {
        return AppCopy.isSite(u) && PATH.equals(u.getPath()) && u.getQuery() == null;
    }

    /** Asks the server now, for the app screens about to load (main thread, after the WebView is made). */
    void ask(final String ua) {
        final Ask a = new Ask();
        synchronized (lock) {
            current = a;
        }
        final CookieManager cm;
        try {
            cm = CookieManager.getInstance();
        } catch (Throwable t) {
            finish(a, 0, null);
            return;
        }
        Thread t = new Thread(() -> run(a, ua, cm), "bp-boot");
        t.setPriority(Thread.NORM_PRIORITY + 1);
        t.start();
    }

    private void run(Ask a, String ua, CookieManager cm) {
        HttpURLConnection c = null;
        int code = 0;
        byte[] body = null;
        try {
            String cookie = cm.getCookie(URL_);
            c = (HttpURLConnection) new URL(URL_).openConnection();
            c.setConnectTimeout(15_000);
            c.setReadTimeout(30_000);
            c.setUseCaches(false);
            c.setInstanceFollowRedirects(false);
            c.setRequestProperty("User-Agent", ua);
            c.setRequestProperty("Accept", "*/*");
            c.setRequestProperty("Cache-Control", "no-cache");
            if (cookie != null && !cookie.isEmpty()) c.setRequestProperty("Cookie", cookie);
            code = c.getResponseCode();
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            body = read(in);
            // a cookie the server set (it drops a login that is no longer valid) is in place before the app screens go on
            boolean set = false;
            for (Map.Entry<String, List<String>> h : c.getHeaderFields().entrySet()) {
                if (h.getKey() == null || !"Set-Cookie".equalsIgnoreCase(h.getKey()) || h.getValue() == null) continue;
                for (String v : h.getValue()) {
                    cm.setCookie(URL_, v);
                    set = true;
                }
            }
            if (set) cm.flush();
            Log.i(TAG, "first screen's data from the server: " + code + ", " + (body.length / 1024) + " KB in "
                    + (SystemClock.elapsedRealtime() - a.at) + " ms");
        } catch (Exception e) {
            Log.w(TAG, "first screen's data: no answer now (" + e + "); the app screens ask the server themselves");
            code = 0;
            body = null;
        } finally {
            if (c != null) c.disconnect();
        }
        finish(a, code, body);
    }

    private void finish(Ask a, int code, byte[] body) {
        synchronized (lock) {
            a.code = code;
            a.body = body;
            // a redirect cannot be handed over; the app screens then ask the server themselves
            a.failed = body == null || code < 200 || code > 599 || (code >= 300 && code < 400);
            a.done = true;
            lock.notifyAll();
        }
    }

    /**
     * For the app screens' own /api/boot (on a WebView thread): the app's answer when one was asked for this load and is
     * not used yet, else null (the WebView asks the server itself). An answer still on its way comes as it arrives.
     */
    WebResourceResponse take() {
        final Ask a;
        synchronized (lock) {
            a = current;
            if (a == null || a.taken || SystemClock.elapsedRealtime() - a.at > FRESH) return null;
            a.taken = true;
            current = null;
            if (a.done) {
                if (a.failed) return null;
                Log.i(TAG, "first screen's data given from the app's own ask (it was there already)");
                return new WebResourceResponse("application/json", "utf-8", a.code, a.code < 400 ? "OK" : "Error",
                        headers(), new ByteArrayInputStream(a.body));
            }
        }
        Log.i(TAG, "first screen's data: the app screens wait for the app's own ask");
        return new WebResourceResponse("application/json", "utf-8", 200, "OK", headers(), new Later(a));
    }

    private static Map<String, String> headers() {
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-store");
        return h;
    }

    /** The answer as it comes: waits for it, then gives it; no answer = the same error the app screens get with no internet. */
    private final class Later extends InputStream {
        private final Ask a;
        private InputStream in;

        Later(Ask a) {
            this.a = a;
        }

        private InputStream in() throws IOException {
            if (in != null) return in;
            synchronized (lock) {
                long end = SystemClock.elapsedRealtime() + WAIT;
                while (!a.done) {
                    long left = end - SystemClock.elapsedRealtime();
                    if (left <= 0) throw new IOException("no answer from the server");
                    try {
                        lock.wait(left);
                    } catch (InterruptedException e) {
                        throw new InterruptedIOException();
                    }
                }
                if (a.body == null) throw new IOException("no answer from the server");
                in = new ByteArrayInputStream(a.body);
            }
            return in;
        }

        @Override
        public int read() throws IOException {
            return in().read();
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            return in().read(b, off, len);
        }

        @Override
        public int available() {
            // not known until the answer is here: the WebView then reads to the end
            return in == null ? 0 : safeAvailable(in);
        }

        private int safeAvailable(InputStream s) {
            try {
                return s.available();
            } catch (IOException e) {
                return 0;
            }
        }
    }

    private static byte[] read(InputStream in) throws IOException {
        if (in == null) return new byte[0];
        try (InputStream s = in) {
            ByteArrayOutputStream out = new ByteArrayOutputStream(64 * 1024);
            byte[] buf = new byte[16 * 1024];
            int n;
            while ((n = s.read(buf)) != -1) out.write(buf, 0, n);
            return out.toByteArray();
        }
    }
}
