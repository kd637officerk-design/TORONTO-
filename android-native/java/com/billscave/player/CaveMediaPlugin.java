package com.billscave.player;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.content.ContextCompat;
import org.json.JSONArray;
import org.json.JSONObject;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "CaveMediaControls",
    permissions = {
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class CaveMediaPlugin extends Plugin {
    private static CaveMediaPlugin activeInstance;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.handleOnDestroy();
    }

    public static void dispatchMediaAction(String action, double seekSeconds) {
        CaveMediaPlugin instance = activeInstance;
        if (instance == null) return;

        JSObject payload = new JSObject();
        payload.put("action", action);
        if ("seek".equals(action)) {
            payload.put("seekSeconds", seekSeconds);
        }
        instance.notifyListeners("mediaAction", payload);
    }

    @PluginMethod
    public void ensurePermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            JSObject result = new JSObject();
            result.put("granted", true);
            call.resolve(result);
            return;
        }

        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            JSObject result = new JSObject();
            result.put("granted", true);
            call.resolve(result);
            return;
        }

        requestPermissionForAlias("notifications", call, "notificationsPermissionCallback");
    }

    @PermissionCallback
    private void notificationsPermissionCallback(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", getPermissionState("notifications") == PermissionState.GRANTED);
        call.resolve(result);
    }

    @PluginMethod
    public void updateState(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }

        String title = call.getString("title", "Bill's Cave");
        String artist = call.getString("artist", "Local Audio");
        String album = call.getString("album", "Bill's Library");
        String artworkDataUrl = call.getString("artworkDataUrl", "");
        int durationSec = call.getInt("durationSec", 0);
        double positionSec = call.getDouble("positionSec", 0.0);
        boolean isPlaying = call.getBoolean("isPlaying", false);

        Intent intent = new Intent(context, CaveMediaService.class);
        intent.setAction(CaveMediaService.ACTION_UPDATE);
        intent.putExtra(CaveMediaService.EXTRA_TITLE, title);
        intent.putExtra(CaveMediaService.EXTRA_ARTIST, artist);
        intent.putExtra(CaveMediaService.EXTRA_ALBUM, album);
        intent.putExtra(CaveMediaService.EXTRA_ARTWORK, artworkDataUrl);
        intent.putExtra(CaveMediaService.EXTRA_DURATION_SEC, durationSec);
        intent.putExtra(CaveMediaService.EXTRA_POSITION_SEC, positionSec);
        intent.putExtra(CaveMediaService.EXTRA_IS_PLAYING, isPlaying);

        try {
            if (isPlaying) {
                ContextCompat.startForegroundService(context, intent);
            } else {
                context.startService(intent);
            }
        } catch (Exception ignored) {
            // Avoid ForegroundServiceStartNotAllowedException if app is backgrounded while paused
        }

        call.resolve();
    }

    @PluginMethod
    public void stopNotification(PluginCall call) {
        Context context = getContext();
        if (context != null) {
            try {
                context.stopService(new Intent(context, CaveMediaService.class));
            } catch (Exception ignored) {
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void showClockReminder(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }
        String id = call.getString("id", "clock-alarm");
        String title = call.getString("title", "Bill's Cave Alarm");
        String body = call.getString("body", "Scheduled hour alarm");
        boolean isAlarm = call.getBoolean("isAlarm", true);
        int notifId = isAlarm
            ? CaveReminderReceiver.ACTIVE_ALARM_NOTIF_ID
            : 7500 + Math.abs(id.hashCode() % 180);
        CaveReminderReceiver.postNotification(context, notifId, title, body, isAlarm);
        call.resolve();
    }

    @PluginMethod
    public void dismissClockAlarm(PluginCall call) {
        Context context = getContext();
        if (context != null) {
            CaveReminderReceiver.dismissNotification(
                context,
                CaveReminderReceiver.ACTIVE_ALARM_NOTIF_ID
            );
        }
        call.resolve();
    }

    @PluginMethod
    public void syncClockAlarms(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            call.resolve();
            return;
        }

        // Cancel existing slots 7100..7250 cleanly
        for (int code = 7100; code <= 7250; code++) {
            if (code > 7100 && code < 7200) continue;
            Intent cancelIntent = new Intent(context, CaveReminderReceiver.class);
            PendingIntent pi = PendingIntent.getBroadcast(
                context,
                code,
                cancelIntent,
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
            );
            if (pi != null) {
                alarmManager.cancel(pi);
                pi.cancel();
            }
        }

        String alarmsJson = call.getString("alarmsJson", "[]");
        try {
            JSONArray list = new JSONArray(alarmsJson);
            for (int i = 0; i < list.length(); i++) {
                JSONObject item = list.optJSONObject(i);
                if (item == null) continue;
                int requestCode = item.optInt("requestCode", 7200 + i);
                long triggerAtMs = item.optLong("triggerAtMs", 0L);
                if (triggerAtMs <= System.currentTimeMillis()) continue;

                boolean isAlarm = requestCode >= 7200;
                String title = item.optString("title", "Bill's Cave Alarm");
                String body = item.optString("body", "Scheduled hour alarm");

                Intent alarmIntent = new Intent(context, CaveReminderReceiver.class);
                alarmIntent.putExtra(CaveReminderReceiver.EXTRA_TITLE, title);
                alarmIntent.putExtra(CaveReminderReceiver.EXTRA_BODY, body);
                alarmIntent.putExtra(CaveReminderReceiver.EXTRA_NOTIF_ID, requestCode);
                alarmIntent.putExtra(CaveReminderReceiver.EXTRA_IS_ALARM, isAlarm);

                PendingIntent pi = PendingIntent.getBroadcast(
                    context,
                    requestCode,
                    alarmIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );

                boolean scheduledExact = false;
                if (isAlarm && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    boolean canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                        || alarmManager.canScheduleExactAlarms();
                    if (canExact) {
                        try {
                            Intent showIntent = new Intent(context, MainActivity.class);
                            PendingIntent showPending = PendingIntent.getActivity(
                                context,
                                requestCode + 500,
                                showIntent,
                                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                            );
                            alarmManager.setAlarmClock(
                                new AlarmManager.AlarmClockInfo(triggerAtMs, showPending),
                                pi
                            );
                            scheduledExact = true;
                        } catch (SecurityException ignored) {
                        }
                    }
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    if (alarmManager.canScheduleExactAlarms()) {
                        try {
                            alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                            scheduledExact = true;
                        } catch (SecurityException ignored) {
                        }
                    }
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                    scheduledExact = true;
                }

                if (!scheduledExact) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                    } else {
                        alarmManager.set(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                    }
                }
            }
        } catch (Exception ignored) {
        }

        call.resolve();
    }
}

