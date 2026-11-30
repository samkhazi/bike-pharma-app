package com.bikesurgeon.attendance;

import com.google.androidbrowserhelper.locationdelegation.LocationDelegationExtraCommandHandler;

public class DelegationService extends
        com.google.androidbrowserhelper.trusted.DelegationService {
    @Override
    public void onCreate() {
        super.onCreate();

        // the attendance pages ask for the location: Chrome hands that ask to this app (Android's own prompt)
        registerExtraCommandHandler(new LocationDelegationExtraCommandHandler());
    }
}
