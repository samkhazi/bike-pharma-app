package com.bikesurgeon.customer;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // the app's own plugin: notifications on the phone (NoticePlugin.java)
        registerPlugin(NoticePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
