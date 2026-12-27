package com.billscave.player;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;
import android.util.Base64;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.media.app.NotificationCompat.MediaStyle;

public class CaveMediaService extends Service {
    public static final String CHANNEL_ID = "bills_cave_media_playback";
    public static final int NOTIFICATION_ID = 4201;

    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_ARTIST = "artist";
    public static final String EXTRA_ALBUM = "album";
    public static final String EXTRA_ARTWORK = "artworkDataUrl";
    public static final String EXTRA_DURATION_SEC = "durationSec";
    public static final String EXTRA_POSITION_SEC = "positionSec";
    public static final String EXTRA_IS_PLAYING = "isPlaying";

    public static final String ACTION_UPDATE = "com.billscave.player.MEDIA_UPDATE";
    public static final String ACTION_PLAY_PAUSE = "com.billscave.player.MEDIA_PLAY_PAUSE";
    public static final String ACTION_PREV = "com.billscave.player.MEDIA_PREV";
    public static final String ACTION_NEXT = "com.billscave.player.MEDIA_NEXT";
    public static final String ACTION_REWIND = "com.billscave.player.MEDIA_REWIND";
    public static final String ACTION_FORWARD = "com.billscave.player.MEDIA_FORWARD";
    public static final String ACTION_STOP = "com.billscave.player.MEDIA_STOP";

    private MediaSessionCompat mediaSession;
    private NotificationManager notificationManager;
    private PowerManager.WakeLock wakeLock;
    private boolean noisyReceiverRegistered = false;

    private String currentTitle = "Bill's Cave";
    private String currentArtist = "Local Audio";
    private String currentAlbum = "Bill's Library";
    private String lastArtworkDataUrl = "";
    private Bitmap currentArtwork = null;
    private long durationMs = 0L;
    private long positionMs = 0L;
    private boolean isPlaying = false;

    private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction()) && isPlaying) {
                CaveMediaPlugin.dispatchMediaAction("pause", 0);
            }
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        notificationManager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        createNotificationChannel();

        mediaSession = new MediaSessionCompat(this, "BillsCaveMediaSession");
        mediaSession.setCallback(new MediaSessionCompat.Callback() {
            @Override
            public void onPlay() {
                CaveMediaPlugin.dispatchMediaAction("play", 0);
            }

            @Override
            public void onPause() {
                CaveMediaPlugin.dispatchMediaAction("pause", 0);
            }

            @Override
            public void onStop() {
                CaveMediaPlugin.dispatchMediaAction("stop", 0);
                stopAndRemove();
            }

            @Override
            public void onSkipToNext() {
                CaveMediaPlugin.dispatchMediaAction("next", 0);
            }

            @Override
            public void onSkipToPrevious() {
                CaveMediaPlugin.dispatchMediaAction("prev", 0);
            }

            @Override
            public void onRewind() {
                CaveMediaPlugin.dispatchMediaAction("rewind", 0);
            }

            @Override
            public void onFastForward() {
                CaveMediaPlugin.dispatchMediaAction("forward", 0);
            }

            @Override
            public void onSeekTo(long posMs) {
                CaveMediaPlugin.dispatchMediaAction("seek", posMs / 1000.0);
            }
        });
        mediaSession.setActive(true);

        IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(noisyReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(noisyReceiver, filter);
        }
        noisyReceiverRegistered = true;

        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "BillsCave::MediaPlayback");
            wakeLock.setReferenceCounted(false);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;

        if (ACTION_PLAY_PAUSE.equals(action)) {
            CaveMediaPlugin.dispatchMediaAction(isPlaying ? "pause" : "play", 0);
            return START_NOT_STICKY;
        } else if (ACTION_PREV.equals(action)) {
            CaveMediaPlugin.dispatchMediaAction("prev", 0);
            return START_NOT_STICKY;
        } else if (ACTION_NEXT.equals(action)) {
            CaveMediaPlugin.dispatchMediaAction("next", 0);
            return START_NOT_STICKY;
        } else if (ACTION_REWIND.equals(action)) {
            CaveMediaPlugin.dispatchMediaAction("rewind", 0);
            return START_NOT_STICKY;
        } else if (ACTION_FORWARD.equals(action)) {
            CaveMediaPlugin.dispatchMediaAction("forward", 0);
            return START_NOT_STICKY;
        } else if (ACTION_STOP.equals(action)) {
            CaveMediaPlugin.dispatchMediaAction("stop", 0);
            Notification placeholder = buildNotification();
            startForegroundCompat(placeholder);
            stopAndRemove();
            return START_NOT_STICKY;
        }

        if (intent != null && intent.hasExtra(EXTRA_TITLE)) {
            String nextTitle = intent.getStringExtra(EXTRA_TITLE);
            String nextArtist = intent.getStringExtra(EXTRA_ARTIST);
            String nextAlbum = intent.getStringExtra(EXTRA_ALBUM);
            String nextArtUrl = intent.getStringExtra(EXTRA_ARTWORK);
            int nextDurSec = intent.getIntExtra(EXTRA_DURATION_SEC, 0);
            double nextPosSec = intent.getDoubleExtra(EXTRA_POSITION_SEC, 0);
            boolean nextPlaying = intent.getBooleanExtra(EXTRA_IS_PLAYING, false);

            if (nextTitle != null && !nextTitle.isEmpty()) currentTitle = nextTitle;
            if (nextArtist != null && !nextArtist.isEmpty()) currentArtist = nextArtist;
            if (nextAlbum != null && !nextAlbum.isEmpty()) currentAlbum = nextAlbum;
            durationMs = Math.max(0L, nextDurSec * 1000L);
            positionMs = Math.max(0L, Math.round(nextPosSec * 1000.0));
            isPlaying = nextPlaying;

            if (nextArtUrl != null && !nextArtUrl.equals(lastArtworkDataUrl)) {
                lastArtworkDataUrl = nextArtUrl;
                currentArtwork = decodeDataUrlBitmap(nextArtUrl);
            }
        }

        updateMediaSessionState();
        Notification notification = buildNotification();
        startForegroundCompat(notification);

        if (isPlaying) {
            acquireWakeLock();
        } else {
            releaseWakeLock();
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_DETACH);
            if (notificationManager != null) {
                notificationManager.notify(NOTIFICATION_ID, notification);
            }
        }

        return START_NOT_STICKY;
    }

    private void startForegroundCompat(Notification notification) {
        int fgType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
            ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            : 0;
        ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, fgType);
    }

    private void stopAndRemove() {
        releaseWakeLock();
        isPlaying = false;
        updateMediaSessionState();
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        if (notificationManager != null) {
            notificationManager.cancel(NOTIFICATION_ID);
        }
        stopSelf();
    }

    private void updateMediaSessionState() {
        if (mediaSession == null) return;

        MediaMetadataCompat.Builder meta = new MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, currentTitle)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, currentArtist)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, currentAlbum)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, durationMs);

        if (currentArtwork != null) {
            meta.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, currentArtwork);
            meta.putBitmap(MediaMetadataCompat.METADATA_KEY_DISPLAY_ICON, currentArtwork);
        }

        mediaSession.setMetadata(meta.build());

        long actions = PlaybackStateCompat.ACTION_PLAY
            | PlaybackStateCompat.ACTION_PAUSE
            | PlaybackStateCompat.ACTION_PLAY_PAUSE
            | PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS
            | PlaybackStateCompat.ACTION_SKIP_TO_NEXT
            | PlaybackStateCompat.ACTION_REWIND
            | PlaybackStateCompat.ACTION_FAST_FORWARD
            | PlaybackStateCompat.ACTION_STOP
            | PlaybackStateCompat.ACTION_SEEK_TO;

        int state = isPlaying ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED;
        float speed = isPlaying ? 1.0f : 0.0f;

        PlaybackStateCompat playbackState = new PlaybackStateCompat.Builder()
            .setActions(actions)
            .setState(state, positionMs, speed, SystemClock.elapsedRealtime())
            .build();
        mediaSession.setPlaybackState(playbackState);
    }

    private Notification buildNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        PendingIntent prevIntent = serviceActionIntent(ACTION_PREV, 1);
        PendingIntent rewIntent = serviceActionIntent(ACTION_REWIND, 2);
        PendingIntent playPauseIntent = serviceActionIntent(ACTION_PLAY_PAUSE, 3);
        PendingIntent fwdIntent = serviceActionIntent(ACTION_FORWARD, 4);
        PendingIntent nextIntent = serviceActionIntent(ACTION_NEXT, 5);
        PendingIntent stopIntent = serviceActionIntent(ACTION_STOP, 6);

        int playPauseIcon = isPlaying
            ? android.R.drawable.ic_media_pause
            : android.R.drawable.ic_media_play;
        String playPauseLabel = isPlaying ? "Pause" : "Play";

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_cave_play)
            .setContentTitle(currentTitle)
            .setContentText(currentArtist)
            .setSubText(currentAlbum)
            .setContentIntent(contentIntent)
            .setDeleteIntent(stopIntent)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setOngoing(isPlaying)
            .addAction(android.R.drawable.ic_media_previous, "Previous", prevIntent)
            .addAction(android.R.drawable.ic_media_rew, "-15s", rewIntent)
            .addAction(playPauseIcon, playPauseLabel, playPauseIntent)
            .addAction(android.R.drawable.ic_media_ff, "+15s", fwdIntent)
            .addAction(android.R.drawable.ic_media_next, "Next", nextIntent)
            .setStyle(
                new MediaStyle()
                    .setMediaSession(mediaSession.getSessionToken())
                    .setShowActionsInCompactView(0, 2, 4)
                    .setShowCancelButton(true)
                    .setCancelButtonIntent(stopIntent)
            );

        if (currentArtwork != null) {
            builder.setLargeIcon(currentArtwork);
        }

        return builder.build();
    }

    private PendingIntent serviceActionIntent(String action, int requestCode) {
        Intent intent = new Intent(this, CaveMediaService.class);
        intent.setAction(action);
        return PendingIntent.getService(
            this,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && notificationManager != null) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Media Playback",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Audio and audiobook playback controls");
            channel.setShowBadge(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            notificationManager.createNotificationChannel(channel);
        }
    }

    @Nullable
    private Bitmap decodeDataUrlBitmap(String dataUrl) {
        if (dataUrl == null || dataUrl.isEmpty()) return null;
        try {
            int commaIdx = dataUrl.indexOf(',');
            String base64 = commaIdx >= 0 ? dataUrl.substring(commaIdx + 1) : dataUrl;
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        } catch (Exception ignored) {
            return null;
        }
    }

    private void acquireWakeLock() {
        try {
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(4 * 60 * 60 * 1000L);
            }
        } catch (Exception ignored) {
        }
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onDestroy() {
        releaseWakeLock();
        if (noisyReceiverRegistered) {
            try {
                unregisterReceiver(noisyReceiver);
            } catch (Exception ignored) {
            }
            noisyReceiverRegistered = false;
        }
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
            mediaSession = null;
        }
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
