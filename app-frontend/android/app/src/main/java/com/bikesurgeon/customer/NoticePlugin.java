package com.bikesurgeon.customer;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * A notification on the phone from the app itself ("Booking confirmed", "Booking cancelled"): no account or server needed.
 * Android 13 and newer need the customer's permission to show notifications: the app asks every time it opens while they are
 * off (notice-ask.tsx) with Android's own "Allow notifications?" box (Android shows it twice at most), then with its own sheet
 * whose Turn on opens the phone's notification settings for the app.
 */
@CapacitorPlugin(name = "Notice", permissions = { @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notices") })
public class NoticePlugin extends Plugin {

    private static final String CHANNEL = "bookings";

    @PluginMethod
    public void show(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notices") != PermissionState.GRANTED) {
            requestPermissionForAlias("notices", call, "afterPermission");
            return;
        }
        post(call);
    }

    /** Whether the phone shows the app's notifications, and whether Android can still show its own "Allow notifications?" box. */
    @PluginMethod
    public void state(PluginCall call) {
        call.resolve(status());
    }

    /** Android's own "Allow notifications?" box, while Android still shows it (Android 13 and newer); else only the state. */
    @PluginMethod
    public void ask(PluginCall call) {
        if (canAsk()) {
            requestPermissionForAlias("notices", call, "afterAsk");
            return;
        }
        call.resolve(status());
    }

    @PermissionCallback
    private void afterAsk(PluginCall call) {
        call.resolve(status());
    }

    /** The phone's notification settings for this app: for when Android no longer shows its box, or they were switched off there. */
    @PluginMethod
    public void openSettings(PluginCall call) {
        String app = getContext().getPackageName();
        Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", app, null));
        boolean opened = false;
        if (Build.VERSION.SDK_INT >= 26) {
            opened = start(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, app));
        }
        if (!opened) opened = start(details);
        JSObject out = new JSObject();
        out.put("opened", opened);
        call.resolve(out);
    }

    private boolean start(Intent intent) {
        try {
            Activity activity = getActivity();
            if (activity != null) {
                activity.startActivity(intent);
            } else {
                getContext().startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            }
            return true;
        } catch (ActivityNotFoundException | SecurityException e) {
            return false;
        }
    }

    /** Android 13 and newer, not allowed yet, and Android still shows its box (it stops after the second "Don't allow"). */
    private boolean canAsk() {
        if (Build.VERSION.SDK_INT < 33) return false;
        PermissionState state = getPermissionState("notices");
        return state == PermissionState.PROMPT || state == PermissionState.PROMPT_WITH_RATIONALE;
    }

    /** On: notifications allowed for the app and its "Bookings" channel not switched off in the settings. */
    private boolean noticesOn() {
        Context context = getContext();
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            NotificationChannel channel = manager == null ? null : manager.getNotificationChannel(CHANNEL);
            return channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
        }
        return true;
    }

    private JSObject status() {
        JSObject out = new JSObject();
        out.put("on", noticesOn());
        out.put("canAsk", canAsk());
        return out;
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        if (getPermissionState("notices") == PermissionState.GRANTED) {
            post(call);
        } else {
            call.resolve(result(false));
        }
    }

    @SuppressLint("MissingPermission") // checked in show() before this runs (Android 13+)
    private void post(PluginCall call) {
        Context context = getContext();
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null && manager.getNotificationChannel(CHANNEL) == null) {
                NotificationChannel channel = new NotificationChannel(CHANNEL, "Bookings", NotificationManager.IMPORTANCE_HIGH);
                channel.setDescription("Your service bookings: confirmed, cancelled");
                manager.createNotificationChannel(channel);
            }
        }
        Intent open = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        PendingIntent tap = open == null ? null : PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        String title = call.getString("title", "Bike Surgeon");
        String body = call.getString("body", "");
        NotificationCompat.Builder note = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notice)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true);
        if (tap != null) note.setContentIntent(tap);
        try {
            NotificationManagerCompat.from(context).notify((int) (System.currentTimeMillis() % 100000000L), note.build());
            call.resolve(result(true));
        } catch (SecurityException e) {
            call.resolve(result(false));
        }
    }

    private JSObject result(boolean shown) {
        JSObject out = new JSObject();
        out.put("shown", shown);
        return out;
    }
}
