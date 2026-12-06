package com.bikepharma.app;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.speech.SpeechRecognizer;
import android.webkit.JavascriptInterface;

import org.json.JSONObject;

/**
 * window.__bpa: the one door from the app screens to the phone (see assets/bridge.js). Every call carries the token the
 * app made at start, which only the app page itself was given.
 */
final class Bridge {
    private final MainActivity a;
    private final String token;

    Bridge(MainActivity a, String token) {
        this.a = a;
        this.token = token;
    }

    @JavascriptInterface
    public String call(String t, String method, String json) {
        if (t == null || !token.equals(t) || method == null) return "";
        JSONObject o;
        try {
            o = new JSONObject(json == null || json.isEmpty() ? "{}" : json);
        } catch (Exception e) {
            o = new JSONObject();
        }
        switch (method) {
            // answered at once, on this thread
            case "speechAvail":
                return SpeechRecognizer.isRecognitionAvailable(a) ? "1" : "";
            case "saveStart":
                return a.saver.start(o.optInt("id"), o.optString("name"), o.optString("type")) ? "1" : "";
            case "saveChunk":
                return a.saver.chunk(o.optInt("id"), o.optString("b64")) ? "1" : "";
            case "paste":
                try {
                    ClipboardManager cm = (ClipboardManager) a.getSystemService(Context.CLIPBOARD_SERVICE);
                    ClipData d = cm == null ? null : cm.getPrimaryClip();
                    if (d == null || d.getItemCount() == 0) return "";
                    CharSequence s = d.getItemAt(0).coerceToText(a);
                    return s == null ? "" : s.toString();
                } catch (Exception e) {
                    return "";
                }
            default:
                final JSONObject f = o;
                a.runOnUiThread(() -> a.onBridge(method, f));
                return "1";
        }
    }
}
