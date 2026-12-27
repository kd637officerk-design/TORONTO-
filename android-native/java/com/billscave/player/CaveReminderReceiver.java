package com.billscave.player;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;

public class CaveReminderReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID = "bills_cave_clock_alarms_v2";
    public static final String ACTION_DISMISS_ALARM = "com.billscave.player.DISMISS_ALARM";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_BODY = "body";
    public static final String EXTRA_NOTIF_ID = "notifId";
    public static final String EXTRA_IS_ALARM = "isAlarm";
    public static final int ACTIVE_ALARM_NOTIF_ID = 7700;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;

        if (ACTION_DISMISS_ALARM.equals(intent.getAction())) {
            int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, ACTIVE_ALARM_NOTIF_ID);
            dismissNotification(context, notifId);
            return;
        }

        String title = intent.getStringExtra(EXTRA_TITLE);
        String body = intent.getStringExtra(EXTRA_BODY);
        int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, ACTIVE_ALARM_NOTIF_ID);
        boolean isAlarm = intent.getBooleanExtra(EXTRA_IS_ALARM, true);

        postNotification(
            context,
            isAlarm ? ACTIVE_ALARM_NOTIF_ID : notifId,
            title != null && !title.isEmpty() ? title : "Bill's Cave Alarm",
            body != null && !body.isEmpty() ? body : "Scheduled hour alarm",
            isAlarm
        );
    }

    public static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return;

        Uri alarmSound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (alarmSound == null) {
            alarmSound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        }

        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();

        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "Clock & Hour Alarms",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Ringing clock alarms and hourly chimes from Bill's Cave");
        channel.enableLights(true);
        channel.setLightColor(Color.parseColor("#F59E0B"));
        channel.enableVibration(true);
        channel.setVibrationPattern(new long[]{0L, 600L, 400L, 600L, 400L});
        if (alarmSound != null) {
            channel.setSound(alarmSound, attrs);
        }
        manager.createNotificationChannel(channel);
    }

    public static void dismissNotification(Context context, int notifId) {
        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            manager.cancel(notifId);
            manager.cancel(ACTIVE_ALARM_NOTIF_ID);
        }
    }

    public static void postNotification(
        Context context,
        int notifId,
        String title,
        String body,
        boolean isAlarm
    ) {
        ensureChannel(context);
        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            context,
            notifId,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent dismissIntent = new Intent(context, CaveReminderReceiver.class);
        dismissIntent.setAction(ACTION_DISMISS_ALARM);
        dismissIntent.putExtra(EXTRA_NOTIF_ID, notifId);
        PendingIntent dismissPending = PendingIntent.getBroadcast(
            context,
            notifId + 1000,
            dismissIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Uri alarmSound = RingtoneManager.getDefaultUri(
            isAlarm ? RingtoneManager.TYPE_ALARM : RingtoneManager.TYPE_NOTIFICATION
        );
        if (alarmSound == null) {
            alarmSound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        }

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_cave_play)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(isAlarm ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setColor(Color.parseColor("#F59E0B"))
            .setVibrate(new long[]{0L, 600L, 400L, 600L, 400L})
            .setAutoCancel(true)
            .setContentIntent(contentIntent);

        if (alarmSound != null) {
            builder.setSound(alarmSound);
        }

        if (isAlarm) {
            builder.setFullScreenIntent(contentIntent, true);
            builder.addAction(
                R.drawable.ic_stat_cave_play,
                "Stop Alarm",
                dismissPending
            );
        }

        Notification notification = builder.build();
        if (isAlarm) {
            notification.flags |= Notification.FLAG_INSISTENT;
        }

        try {
            manager.notify(notifId, notification);
        } catch (SecurityException ignored) {
            // Permission may not yet be granted on Android 13+
        }
    }
}
