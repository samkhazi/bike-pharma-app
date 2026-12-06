package com.bikepharma.app;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;

/** Voice search with the phone's own speech recognizer; the app screen hears it as SpeechRecognition events. */
final class Speech implements RecognitionListener {
    private final MainActivity a;
    private SpeechRecognizer sr;
    private int id, max = 1;
    private boolean done;

    Speech(MainActivity a) {
        this.a = a;
    }

    void start(int newId, String lang, boolean interim, int maxAlt) {
        stopNow();
        id = newId;
        done = false;
        max = Math.max(1, Math.min(5, maxAlt));
        final int me = newId;
        a.withPermission(new String[]{Manifest.permission.RECORD_AUDIO}, false, ok -> {
            if (me != id || done) return;
            if (!ok) {
                fail("not-allowed");
                return;
            }
            try {
                sr = SpeechRecognizer.createSpeechRecognizer(a);
                sr.setRecognitionListener(this);
                Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang);
                i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, interim);
                i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, max);
                i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, a.getPackageName());
                sr.startListening(i);
            } catch (Exception e) {
                fail("audio-capture");
            }
        });
    }

    /** Stop listening and give what was heard. */
    void stop(int which) {
        if (which != id || sr == null) return;
        try {
            sr.stopListening();
        } catch (Exception e) {
            fail("aborted");
        }
    }

    /** Stop and give nothing. */
    void abort(int which) {
        if (which != id || done) return;
        fail("aborted");
    }

    void stopNow() {
        if (id != 0 && !done) fail("aborted");
        release();
    }

    private void release() {
        if (sr != null) {
            try {
                sr.cancel();
                sr.destroy();
            } catch (Exception ignored) {
            }
            sr = null;
        }
    }

    private void send(String ev, JSONObject more) {
        try {
            JSONObject o = more == null ? new JSONObject() : more;
            o.put("sp", id);
            o.put("ev", ev);
            a.toPage(o);
        } catch (Exception ignored) {
        }
    }

    private void fail(String error) {
        if (done) return;
        done = true;
        try {
            send("error", new JSONObject().put("error", error));
        } catch (Exception ignored) {
        }
        send("end", null);
        release();
    }

    private void results(Bundle b, boolean fin) {
        ArrayList<String> heard = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (heard == null || heard.isEmpty()) {
            if (fin) fail("no-speech");
            return;
        }
        JSONArray alts = new JSONArray();
        for (int i = 0; i < heard.size() && i < (fin ? max : 1); i++) alts.put(heard.get(i));
        try {
            send("result", new JSONObject().put("alts", alts).put("fin", fin));
        } catch (Exception ignored) {
        }
        if (fin) {
            done = true;
            send("end", null);
            release();
        }
    }

    @Override
    public void onReadyForSpeech(Bundle params) {
        send("start", null);
        send("audiostart", null);
    }

    @Override
    public void onBeginningOfSpeech() {
        send("speechstart", null);
    }

    @Override
    public void onRmsChanged(float rmsdB) {
    }

    @Override
    public void onBufferReceived(byte[] buffer) {
    }

    @Override
    public void onEndOfSpeech() {
        send("speechend", null);
    }

    @Override
    public void onError(int error) {
        String e;
        switch (error) {
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                e = "no-speech";
                break;
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                e = "not-allowed";
                break;
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
            case SpeechRecognizer.ERROR_SERVER:
                e = "network";
                break;
            case SpeechRecognizer.ERROR_AUDIO:
                e = "audio-capture";
                break;
            case SpeechRecognizer.ERROR_CLIENT:
                e = "aborted";
                break;
            case 12: // ERROR_LANGUAGE_NOT_SUPPORTED (Android 12)
            case 13: // ERROR_LANGUAGE_UNAVAILABLE (Android 12)
                e = "language-not-supported";
                break;
            default:
                e = "error";
        }
        fail(e);
    }

    @Override
    public void onResults(Bundle results) {
        results(results, true);
    }

    @Override
    public void onPartialResults(Bundle partialResults) {
        results(partialResults, false);
    }

    @Override
    public void onEvent(int eventType, Bundle params) {
    }
}
