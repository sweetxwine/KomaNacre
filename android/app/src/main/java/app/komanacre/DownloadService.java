package app.komanacre;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/** Keeps the app running, and says so in a notification, while chapters are downloaded in the background. */
public final class DownloadService extends Service {
    private static final int ID = 1;
    private PowerManager.WakeLock lock;
    private static boolean running;

    static void channels(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel("downloads", "Downloads in progress", NotificationManager.IMPORTANCE_LOW));
        manager.createNotificationChannel(new NotificationChannel("news", "Finished downloads and new chapters", NotificationManager.IMPORTANCE_DEFAULT));
    }
    static Notification.Builder note(Context context, String channel, String text) {
        PendingIntent open = PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(context, channel).setSmallIcon(R.drawable.ic_note).setContentTitle("KomaNacre").setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text)).setContentIntent(open);
    }
    static void show(Context context, boolean active, String text) {
        try {
            if (!active) context.stopService(new Intent(context, DownloadService.class));
            else if (running) context.getSystemService(NotificationManager.class).notify(ID, progress(context, text));
            else context.startForegroundService(new Intent(context, DownloadService.class).putExtra("text", text));
        } catch (IllegalStateException | SecurityException ignored) {
            // Android does not let an app start this from the background. Downloads still run while it is open.
        }
    }
    private static Notification progress(Context context, String text) { return note(context, "downloads", text).setOngoing(true).setOnlyAlertOnce(true).build(); }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String text = intent == null ? "" : intent.getStringExtra("text");
        Notification notification = progress(this, text);
        if (Build.VERSION.SDK_INT >= 29) startForeground(ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC); else startForeground(ID, notification);
        running = true;
        if (lock == null) {
            lock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "KomaNacre:downloads");
            lock.acquire(6 * 3600000L);
        }
        return START_NOT_STICKY;
    }
    @Override public void onTimeout(int startId, int type) { stopSelf(); }
    @Override public void onDestroy() {
        running = false;
        if (lock != null && lock.isHeld()) lock.release();
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
