package app.notdown.mobile;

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
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.ResultReceiver;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import java.util.LinkedHashMap;
import java.util.Map;

/** Keeps only an existing WebView sync alive. No restart, alarm, or periodic scheduling. */
public class SyncForegroundService extends Service {
    static final String CHANNEL = "active-sync";
    static final int NOTIFICATION = 4102;
    static SyncForegroundService instance; // Accessed only on the main looper.
    private final Map<String, ResultReceiver> sessions = new LinkedHashMap<>();
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable timeout = () -> stopSessions(true);
    private PowerManager.WakeLock wakeLock;
    private NotificationCompat.Builder progressNotification;
    private final BroadcastReceiver idleChanges = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (!sessions.isEmpty()) publishProgress();
        }
    };

    @Override public void onCreate() {
        super.onCreate(); instance = this;
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, getString(R.string.sync_channel), NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        progressNotification = new NotificationCompat.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_sync_notification)
            .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true).setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS).setVisibility(NotificationCompat.VISIBILITY_PRIVATE);
        ContextCompat.registerReceiver(this, idleChanges, new IntentFilter(PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String token = intent == null ? null : intent.getStringExtra("token");
        ResultReceiver receiver = intent == null ? null : intent.getParcelableExtra("receiver");
        if (token == null || receiver == null) { if (sessions.isEmpty()) stopSelf(); return START_NOT_STICKY; }
        try {
            if (sessions.isEmpty()) {
                progressNotification.setStyle(null).setContentText(getString(R.string.sync_preparing)).setProgress(0, 0, true);
                ServiceCompat.startForeground(this, NOTIFICATION, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
                wakeLock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, getPackageName() + ":active-sync");
                wakeLock.setReferenceCounted(false);
                // Also bounded if the WebView or bridge fails to release its lease.
                wakeLock.acquire(90 * 60 * 1000L);
                handler.postDelayed(timeout, 90 * 60 * 1000L);
            }
            sessions.put(token, receiver);
            receiver.send(0, null);
        } catch (RuntimeException error) {
            receiver.send(1, null);
            if (sessions.isEmpty()) stopSessions(false);
        }
        return START_NOT_STICKY;
    }

    boolean contains(String token) { return sessions.containsKey(token); }
    void update(String token, String phase, int completed, int total, int attachmentsChecked, int attachmentsTotal) {
        if (!contains(token)) return;
        String text;
        switch (phase) {
            case "indexed": text = getString(R.string.sync_indexed, completed, total, attachmentsChecked, attachmentsTotal); break;
            case "uploading": text = getString(R.string.sync_uploading, completed, total); break;
            case "applying": text = getString(R.string.sync_downloaded, completed); break;
            case "scanning": text = getString(R.string.sync_scanning); break;
            case "finalizing": case "complete": text = getString(R.string.sync_finishing); break;
            default: text = getString(R.string.sync_preparing);
        }
        progressNotification.setContentText(text).setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setProgress(Math.max(0, total), Math.max(0, Math.min(completed, total)), total <= 0);
        publishProgress();
    }
    void finish(String token) {
        sessions.remove(token);
        if (sessions.isEmpty()) stopSessions(false);
    }
    private void publishProgress() {
        getSystemService(NotificationManager.class).notify(NOTIFICATION, notification());
    }
    private Notification notification() {
        PowerManager power = getSystemService(PowerManager.class);
        boolean restricted = power.isDeviceIdleMode() && !power.isIgnoringBatteryOptimizations(getPackageName());
        return progressNotification.setContentTitle(getString(restricted ? R.string.sync_idle : R.string.sync_running)).build();
    }
    private void stopSessions(boolean expired) {
        Map<String, ResultReceiver> previous = new LinkedHashMap<>(sessions); sessions.clear();
        handler.removeCallbacks(timeout);
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        wakeLock = null;
        stopForeground(STOP_FOREGROUND_REMOVE);
        if (expired) for (ResultReceiver receiver : previous.values()) receiver.send(2, null);
        stopSelf();
    }
    @Override public void onTimeout(int startId, int foregroundServiceType) { stopSessions(true); }
    @Override public void onDestroy() {
        unregisterReceiver(idleChanges);
        stopSessions(true);
        if (instance == this) instance = null;
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
