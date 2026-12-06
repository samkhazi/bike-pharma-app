package com.bikepharma.app;

import android.content.Context;
import android.util.Log;
import android.webkit.WebResourceResponse;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Map;

/**
 * The app's fonts and icons (Google Fonts) kept on the phone for good: they come with the app (assets/fonts) or are
 * fetched once, so the icons never wait for the internet and work offline.
 */
final class FontCache {
    private static final String TAG = "BPApp";
    private final Context ctx;
    private final File dir;
    private JSONObject seeds;

    FontCache(Context c) {
        ctx = c.getApplicationContext();
        dir = new File(ctx.getFilesDir(), "fonts");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
    }

    static boolean isFontHost(String host) {
        return "fonts.googleapis.com".equals(host) || "fonts.gstatic.com".equals(host);
    }

    /** Called by the WebView on its own thread; null = let the WebView fetch it as usual. */
    WebResourceResponse get(String url, String userAgent) {
        try {
            String key = sha1(url);
            File body = new File(dir, key), type = new File(dir, key + ".type");
            if (!body.exists() || !type.exists()) {
                if (!fromSeed(url, body, type) && !fromNet(url, userAgent, body, type)) return null;
            }
            String mime = new String(AppCopy.readFile(type), StandardCharsets.UTF_8).trim();
            byte[] b = AppCopy.readFile(body);
            Map<String, String> h = new HashMap<>();
            h.put("Access-Control-Allow-Origin", "*");
            h.put("Cache-Control", "public, max-age=31536000");
            boolean text = mime.startsWith("text/");
            return new WebResourceResponse(mime, text ? "utf-8" : null, 200, "OK", h, new ByteArrayInputStream(b));
        } catch (Exception e) {
            Log.i(TAG, "font not kept: " + e);
            return null;
        }
    }

    private synchronized boolean fromSeed(String url, File body, File type) {
        try {
            if (seeds == null) {
                try {
                    seeds = new JSONObject(new String(AppCopy.readAll(ctx.getAssets().open("fonts/index.json")), StandardCharsets.UTF_8));
                } catch (IOException e) {
                    seeds = new JSONObject();
                }
            }
            JSONObject s = seeds.optJSONObject(url);
            if (s == null) return false;
            byte[] b = AppCopy.readAll(ctx.getAssets().open("fonts/" + s.getString("file")));
            write(body, b);
            write(type, s.getString("type").getBytes(StandardCharsets.UTF_8));
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private boolean fromNet(String url, String userAgent, File body, File type) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(8000);
            c.setReadTimeout(20000);
            c.setRequestProperty("User-Agent", userAgent);
            c.setRequestProperty("Accept", url.contains("fonts.googleapis.com") ? "text/css,*/*;q=0.1" : "*/*");
            if (c.getResponseCode() != 200) return false;
            String mime = c.getContentType();
            if (mime == null) return false;
            mime = mime.split(";")[0].trim();
            byte[] b = AppCopy.readAll(c.getInputStream());
            if (b.length == 0) return false;
            synchronized (this) {
                write(body, b);
                write(type, mime.getBytes(StandardCharsets.UTF_8));
            }
            return true;
        } catch (Exception e) {
            return false;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private void write(File f, byte[] b) throws IOException {
        File tmp = new File(f.getPath() + ".tmp");
        try (FileOutputStream o = new FileOutputStream(tmp)) {
            o.write(b);
        }
        if (!tmp.renameTo(f)) throw new IOException("rename");
    }

    private static String sha1(String s) throws Exception {
        byte[] d = MessageDigest.getInstance("SHA-1").digest(s.getBytes(StandardCharsets.UTF_8));
        StringBuilder b = new StringBuilder();
        for (byte x : d) b.append(String.format("%02x", x));
        return b.toString();
    }
}
