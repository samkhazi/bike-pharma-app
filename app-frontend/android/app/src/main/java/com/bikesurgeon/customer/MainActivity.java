package com.bikesurgeon.customer;

import android.os.Bundle;
import android.webkit.CookieManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // the app's own plugin: notifications on the phone (NoticePlugin.java)
        registerPlugin(NoticePlugin.class);
        super.onCreate(savedInstanceState);
    }

    // 2 Dec (Sam: signed in to the ERP inside the app, closed it from the recent apps, opened it again: the customer app or
    // "Try again"): the phone writes the ERP's sign-in cookie to its storage only now and then, so a quick close lost it.
    // Leaving the app (home button, recent apps) writes it at once; staff.ts also keeps a key of its own for the rest.
    @Override
    public void onPause() {
        super.onPause();
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {
            // no WebView on this phone yet: nothing to write
        }
    }
}
