package com.bikepharma.app;

import android.content.Context;
import android.net.Uri;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The app screens (bikepharma.com/app.html) kept on the phone, so the app opens at once without the internet.
 * The copy built into the app is used until a newer one has come from bikepharma.com; every check asks the server
 * only "has it changed?" (ETag), so an unchanged copy costs almost nothing.
 */
final class AppCopy {
    static final String SITE = "https://bikepharma.com";
    static final String PAGE = SITE + "/app.html";
    static final int SAME = 0, NEW = 1, FAIL = 2;
    private static final String TAG = "BPApp";
    private static final int MIN_SIZE = 200_000, MAX_SIZE = 40_000_000;

    /** One copy of the app screens. */
    static final class Copy {
        final byte[] html;
        final String etag;
        final boolean fromNet;

        Copy(byte[] html, String etag, boolean fromNet) {
            this.html = html;
            this.etag = etag == null ? "" : etag;
            this.fromNet = fromNet;
        }
    }

    interface Done {
        void result(int what);
    }

    private final Context ctx;
    private final File dir, cur, prev, meta;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private volatile boolean busy;

    AppCopy(Context c) {
        ctx = c.getApplicationContext();
        dir = new File(ctx.getFilesDir(), "app");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        cur = new File(dir, "app.html");
        prev = new File(dir, "prev.html");
        meta = new File(dir, "app.json");
        // a new app version from Play brings its own newer copy: an older downloaded one is dropped
        JSONObject m = readMeta();
        if (m.optInt("apk", -1) != BuildConfig.VERSION_CODE) {
            //noinspection ResultOfMethodCallIgnored
            cur.delete();
            //noinspection ResultOfMethodCallIgnored
            prev.delete();
            try {
                JSONObject n = new JSONObject();
                n.put("apk", BuildConfig.VERSION_CODE);
                writeMeta(n);
            } catch (Exception ignored) {
            }
        }
    }

    static boolean isSite(Uri u) {
        if (u == null || u.getHost() == null) return false;
        String h = u.getHost().toLowerCase();
        return h.equals("bikepharma.com") || h.equals("www.bikepharma.com");
    }

    static boolean isSite(String url) {
        try {
            return isSite(Uri.parse(url));
        } catch (Exception e) {
            return false;
        }
    }

    /** bikepharma.com/app.html: shown from the phone's copy. */
    static boolean isAppPage(Uri u) {
        return u != null && "https".equalsIgnoreCase(u.getScheme()) && isSite(u) && "/app.html".equals(u.getPath());
    }

    /** The newest good copy: the one downloaded last, else the one built into the app. */
    synchronized Copy load() {
        if (cur.length() > MIN_SIZE) {
            try {
                byte[] b = readFile(cur);
                if (good(b)) return new Copy(b, readMeta().optString("etag"), true);
            } catch (IOException e) {
                Log.w(TAG, "app copy unreadable", e);
            }
        }
        return seed();
    }

    private Copy seed() {
        try {
            byte[] b = readAll(ctx.getAssets().open("app/app.html"));
            String etag = "";
            try {
                etag = new JSONObject(new String(readAll(ctx.getAssets().open("app/app.json")), StandardCharsets.UTF_8)).optString("etag");
            } catch (Exception ignored) {
            }
            return new Copy(b, etag, false);
        } catch (IOException e) {
            throw new IllegalStateException("app.html is missing from the app", e);
        }
    }

    /** The ETag of the newest copy on the phone ("" when the server never said one). */
    synchronized String newestTag() {
        if (cur.length() > MIN_SIZE) return readMeta().optString("etag");
        try {
            return new JSONObject(new String(readAll(ctx.getAssets().open("app/app.json")), StandardCharsets.UTF_8)).optString("etag");
        } catch (Exception e) {
            return "";
        }
    }

    /** Asks bikepharma.com for a newer copy (in the background) and keeps it when there is one; downloading runs when one is coming. */
    void check(String userAgent, Done done, Runnable downloading) {
        if (busy) {
            done.result(FAIL);
            return;
        }
        busy = true;
        io.execute(() -> {
            int r = FAIL;
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(PAGE).openConnection();
                c.setConnectTimeout(8000);
                c.setReadTimeout(30000);
                c.setUseCaches(false);
                c.setRequestProperty("User-Agent", userAgent);
                c.setRequestProperty("Accept", "text/html");
                c.setRequestProperty("Cache-Control", "no-cache");
                String tag = newestTag();
                if (!tag.isEmpty()) c.setRequestProperty("If-None-Match", tag);
                int code = c.getResponseCode();
                if (code == 304) {
                    r = SAME;
                } else if (code == 200) {
                    if (downloading != null) downloading.run();
                    String type = c.getContentType();
                    byte[] b = readAll(c.getInputStream());
                    String etag = c.getHeaderField("ETag");
                    if (type != null && type.toLowerCase().startsWith("text/html") && good(b)) {
                        if (etag != null && isBad(etag)) {
                            r = SAME;
                        } else {
                            // a deploy that did not change the app screens: remember the server's new tag, no reload
                            boolean same = Arrays.equals(b, load().html);
                            keep(b, etag == null ? "" : etag);
                            r = same ? SAME : NEW;
                        }
                    } else {
                        Log.w(TAG, "the server's app.html did not look right; kept the old copy");
                    }
                }
            } catch (Exception e) {
                Log.i(TAG, "no app check now: " + e);
            } finally {
                if (c != null) c.disconnect();
                busy = false;
            }
            done.result(r);
        });
    }

    /** A downloaded copy that did not open: back to the one before it (or the built-in one), never this one again. */
    synchronized boolean undo() {
        if (cur.length() == 0) return false;
        JSONObject m = readMeta();
        try {
            JSONArray bad = m.optJSONArray("bad");
            if (bad == null) bad = new JSONArray();
            bad.put(m.optString("etag"));
            m.put("bad", bad);
            if (prev.length() > MIN_SIZE && prev.renameTo(cur)) {
                m.put("etag", m.optString("prevEtag"));
            } else {
                //noinspection ResultOfMethodCallIgnored
                cur.delete();
                m.put("etag", "");
            }
            m.put("prevEtag", "");
            writeMeta(m);
        } catch (Exception e) {
            //noinspection ResultOfMethodCallIgnored
            cur.delete();
        }
        return true;
    }

    private synchronized boolean isBad(String etag) {
        JSONArray bad = readMeta().optJSONArray("bad");
        if (bad == null) return false;
        for (int i = 0; i < bad.length(); i++) if (etag.equals(bad.optString(i))) return true;
        return false;
    }

    private synchronized void keep(byte[] b, String etag) throws IOException {
        File tmp = new File(dir, "app.tmp");
        try (FileOutputStream o = new FileOutputStream(tmp)) {
            o.write(b);
            o.getFD().sync();
        }
        JSONObject m = readMeta();
        String old = cur.length() > MIN_SIZE ? m.optString("etag") : "";
        if (cur.length() > MIN_SIZE) {
            //noinspection ResultOfMethodCallIgnored
            prev.delete();
            if (!cur.renameTo(prev)) throw new IOException("could not keep the old copy");
        }
        if (!tmp.renameTo(cur)) throw new IOException("could not keep the new copy");
        try {
            m.put("etag", etag);
            m.put("prevEtag", old);
            m.put("at", System.currentTimeMillis());
            m.put("apk", BuildConfig.VERSION_CODE);
            writeMeta(m);
        } catch (Exception e) {
            throw new IOException(e);
        }
    }

    /** The real app page (not an error page): big and complete. */
    static boolean good(byte[] b) {
        if (b == null || b.length < MIN_SIZE) return false;
        int from = Math.max(0, b.length - 2048);
        String end = new String(b, from, b.length - from, StandardCharsets.ISO_8859_1).toLowerCase();
        return end.contains("</html>");
    }

    /** The page with the app's own helpers (bridge.js) put before the page's first script. */
    static byte[] withScript(byte[] html, String js) {
        byte[] add = ("<script>" + js + "</script>").getBytes(StandardCharsets.UTF_8);
        int limit = Math.min(html.length, 16384);
        int at = indexOfIgnoreCase(html, "<script", limit);
        if (at < 0) {
            at = indexOfIgnoreCase(html, "<head>", limit);
            at = at < 0 ? 0 : at + 6;
        }
        byte[] out = new byte[html.length + add.length];
        System.arraycopy(html, 0, out, 0, at);
        System.arraycopy(add, 0, out, at, add.length);
        System.arraycopy(html, at, out, at + add.length, html.length - at);
        return out;
    }

    private static int indexOfIgnoreCase(byte[] b, String what, int limit) {
        byte[] w = what.toLowerCase().getBytes(StandardCharsets.US_ASCII);
        outer:
        for (int i = 0; i + w.length <= limit; i++) {
            for (int j = 0; j < w.length; j++) {
                int c = b[i + j];
                if (c >= 'A' && c <= 'Z') c += 32;
                if (c != w[j]) continue outer;
            }
            return i;
        }
        return -1;
    }

    private JSONObject readMeta() {
        try {
            return new JSONObject(new String(readFile(meta), StandardCharsets.UTF_8));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private void writeMeta(JSONObject m) throws IOException {
        File tmp = new File(dir, "app.json.tmp");
        try (FileOutputStream o = new FileOutputStream(tmp)) {
            o.write(m.toString().getBytes(StandardCharsets.UTF_8));
            o.getFD().sync();
        }
        if (!tmp.renameTo(meta)) throw new IOException("could not save app.json");
    }

    static byte[] readFile(File f) throws IOException {
        try (InputStream in = new FileInputStream(f)) {
            return readAll(in);
        }
    }

    static byte[] readAll(InputStream in) throws IOException {
        try (InputStream i = in) {
            ByteArrayOutputStream o = new ByteArrayOutputStream(1 << 20);
            byte[] buf = new byte[1 << 16];
            int n;
            while ((n = i.read(buf)) > 0) {
                o.write(buf, 0, n);
                if (o.size() > MAX_SIZE) throw new IOException("too big");
            }
            return o.toByteArray();
        }
    }
}
