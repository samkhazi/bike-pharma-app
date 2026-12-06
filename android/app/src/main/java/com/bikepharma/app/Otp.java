package com.bikepharma.app;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Bundle;

import com.google.android.gms.auth.api.phone.SmsRetriever;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Status;

import org.json.JSONObject;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The OTP from the login SMS, read by the phone itself (Google's SMS User Consent: the phone shows the SMS and asks
 * "Allow"; the app never reads other messages and needs no SMS permission).
 */
final class Otp {
    static final int REQ = 12;
    private final MainActivity a;
    private int id;
    private BroadcastReceiver rx;

    Otp(MainActivity a) {
        this.a = a;
    }

    void start(int newId) {
        if (id != 0) answer(false, null);
        id = newId;
        try {
            SmsRetriever.getClient(a).startSmsUserConsent(null)
                    .addOnFailureListener(e -> {
                        if (id == newId) answer(false, null);
                    });
        } catch (Exception e) {
            answer(false, null);
            return;
        }
        listen();
    }

    void stop(int which) {
        if (which == id) {
            id = 0;
            unlisten();
        }
    }

    private void listen() {
        if (rx != null) return;
        rx = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                if (!SmsRetriever.SMS_RETRIEVED_ACTION.equals(i.getAction()) || id == 0) return;
                Bundle x = i.getExtras();
                if (x == null) return;
                Object st = x.get(SmsRetriever.EXTRA_STATUS);
                int code = st instanceof Status ? ((Status) st).getStatusCode() : CommonStatusCodes.ERROR;
                if (code == CommonStatusCodes.SUCCESS) {
                    Intent ask;
                    if (Build.VERSION.SDK_INT >= 33) ask = x.getParcelable(SmsRetriever.EXTRA_CONSENT_INTENT, Intent.class);
                    else ask = x.getParcelable(SmsRetriever.EXTRA_CONSENT_INTENT);
                    if (ask == null) return;
                    try {
                        a.startActivityForResult(ask, REQ);
                    } catch (Exception e) {
                        answer(false, null);
                    }
                } else if (code == CommonStatusCodes.TIMEOUT) {
                    answer(false, null);
                }
            }
        };
        IntentFilter f = new IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION);
        if (Build.VERSION.SDK_INT >= 33) {
            a.registerReceiver(rx, f, SmsRetriever.SEND_PERMISSION, null, Context.RECEIVER_EXPORTED);
        } else {
            a.registerReceiver(rx, f, SmsRetriever.SEND_PERMISSION, null);
        }
    }

    private void unlisten() {
        if (rx == null) return;
        try {
            a.unregisterReceiver(rx);
        } catch (Exception ignored) {
        }
        rx = null;
    }

    /** The customer tapped Allow (or not) on the phone's SMS sheet. */
    void onConsent(int resultCode, Intent data) {
        if (id == 0) return;
        if (resultCode == Activity.RESULT_OK && data != null) {
            String code = code(data.getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE));
            answer(code != null, code);
        } else {
            answer(false, null);
        }
    }

    /** 6 digits: "#123456" (the WebOTP line) first, else the first 6-digit number in the SMS. */
    static String code(String sms) {
        if (sms == null) return null;
        Matcher m = Pattern.compile("#(\\d{6})(?!\\d)").matcher(sms);
        if (m.find()) return m.group(1);
        m = Pattern.compile("(?<!\\d)(\\d{6})(?!\\d)").matcher(sms);
        return m.find() ? m.group(1) : null;
    }

    private void answer(boolean ok, String code) {
        int which = id;
        id = 0;
        unlisten();
        if (which == 0) return;
        try {
            JSONObject o = new JSONObject().put("id", which).put("ok", ok);
            if (ok) o.put("v", new JSONObject().put("code", code));
            else o.put("e", "No OTP read");
            a.toPage(o);
        } catch (Exception ignored) {
        }
    }

    void destroy() {
        id = 0;
        unlisten();
    }
}
