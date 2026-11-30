package com.bikesurgeon.customer;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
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
 * Android 13 and newer ask the customer once for the permission to show notifications.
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
