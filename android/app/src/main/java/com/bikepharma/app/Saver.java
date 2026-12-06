package com.bikepharma.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.MimeTypeMap;
import android.webkit.URLUtil;

import androidx.core.content.FileProvider;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Bills, lists and other files from the app screens: into Downloads/Bike Pharma (Android 10+), else the share sheet. */
final class Saver {
    private final MainActivity a;
    private final Map<Integer, Part> parts = new HashMap<>();
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    private static final class Part {
        File file;
        String name, type;
        OutputStream out;
    }

    Saver(MainActivity a) {
        this.a = a;
    }

    // ---- a file the page sends in pieces (bridge.js save())

    synchronized boolean start(int id, String name, String type) {
        try {
            Part p = new Part();
            p.type = cleanType(type, name);
            p.name = cleanName(name, p.type);
            File dir = new File(a.getCacheDir(), "shared");
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
            p.file = new File(dir, id + "-" + p.name);
            p.out = new FileOutputStream(p.file);
            parts.put(id, p);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    synchronized boolean chunk(int id, String b64) {
        Part p = parts.get(id);
        if (p == null) return false;
        try {
            p.out.write(Base64.decode(b64, Base64.DEFAULT));
            return true;
        } catch (Exception e) {
            close(id);
            return false;
        }
    }

    /** On the main thread: the whole file is here. */
    void end(int id) {
        Part p;
        synchronized (this) {
            p = parts.remove(id);
        }
        if (p == null) return;
        try {
            p.out.close();
        } catch (Exception e) {
            a.toast("Could not save the file. Please try again.");
            return;
        }
        deliver(p.file, p.name, p.type);
    }

    private synchronized void close(int id) {
        Part p = parts.remove(id);
        if (p != null) {
            try {
                p.out.close();
            } catch (Exception ignored) {
            }
            //noinspection ResultOfMethodCallIgnored
            p.file.delete();
        }
    }

    // ---- a download link from bikepharma.com (the server sends the file)

    void download(String url, String userAgent, String disposition, String mime) {
        final String type = cleanType(mime, URLUtil.guessFileName(url, disposition, mime));
        final String name = cleanName(URLUtil.guessFileName(url, disposition, mime), type);
        final String cookie = CookieManager.getInstance().getCookie(url);
        a.toast("Downloading " + name + "…");
        io.execute(() -> {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(10000);
                c.setReadTimeout(60000);
                c.setRequestProperty("User-Agent", userAgent);
                if (cookie != null) c.setRequestProperty("Cookie", cookie);
                if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
                File dir = new File(a.getCacheDir(), "shared");
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
                File f = new File(dir, System.currentTimeMillis() + "-" + name);
                try (InputStream in = c.getInputStream(); OutputStream o = new FileOutputStream(f)) {
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
                }
                a.runOnUiThread(() -> deliver(f, name, type));
            } catch (Exception e) {
                a.runOnUiThread(() -> a.toast("Could not download the file. Please try again."));
            } finally {
                if (c != null) c.disconnect();
            }
        });
    }

    // ---- where the file goes

    private void deliver(File f, String name, String type) {
        if (Build.VERSION.SDK_INT >= 29) {
            Uri u = toDownloads(f, name, type);
            if (u != null) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
                a.snack("Saved in Downloads: " + name, "Open", () -> open(u, type));
                return;
            }
        }
        share(f, type);
    }

    private Uri toDownloads(File f, String name, String type) {
        ContentResolver cr = a.getContentResolver();
        Uri u = null;
        try {
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, type);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Bike Pharma");
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            u = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (u == null) return null;
            try (InputStream in = new FileInputStream(f); OutputStream o = cr.openOutputStream(u)) {
                if (o == null) throw new Exception("no output");
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
            }
            v.clear();
            v.put(MediaStore.MediaColumns.IS_PENDING, 0);
            cr.update(u, v, null, null);
            return u;
        } catch (Exception e) {
            if (u != null) {
                try {
                    cr.delete(u, null, null);
                } catch (Exception ignored) {
                }
            }
            return null;
        }
    }

    private void open(Uri u, String type) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(u, type);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            a.startActivity(i);
        } catch (Exception e) {
            a.toast("No app on this phone opens this file. It is in Downloads.");
        }
    }

    /** Android 9 and older: Save to Drive, send on WhatsApp, etc. from the share sheet. */
    void share(File f, String type) {
        try {
            Uri u = FileProvider.getUriForFile(a, a.getPackageName() + ".files", f);
            Intent i = new Intent(Intent.ACTION_SEND);
            i.setType(type);
            i.putExtra(Intent.EXTRA_STREAM, u);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            a.startActivity(Intent.createChooser(i, f.getName().replaceFirst("^\\d+-", "")));
        } catch (Exception e) {
            a.toast("Could not save the file. Please try again.");
        }
    }

    private static String cleanType(String type, String name) {
        String t = type == null ? "" : type.split(";")[0].trim().toLowerCase();
        if (t.isEmpty() || t.equals("application/octet-stream")) {
            String ext = MimeTypeMap.getFileExtensionFromUrl(name == null ? "" : name.replace(' ', '_'));
            String g = ext == null ? null : MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext.toLowerCase());
            if (g != null) t = g;
        }
        return t.isEmpty() ? "application/octet-stream" : t;
    }

    private static String cleanName(String name, String type) {
        String n = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|\\n\\r\\t]", "-").trim();
        if (n.isEmpty()) n = "Bike Pharma file";
        if (!n.contains(".")) {
            String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(type);
            if (ext != null) n = n + "." + ext;
        }
        return n.length() > 120 ? n.substring(n.length() - 120) : n;
    }
}
