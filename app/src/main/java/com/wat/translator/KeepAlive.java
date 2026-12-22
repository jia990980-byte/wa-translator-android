package com.wat.translator;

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

/**
 * 常驻后台：App 退到后台时手机系统容易把它关掉，客户发消息就收不到提醒。
 * 开一个前台服务（通知栏里有一条安静的常驻通知），让 WhatsApp 网页一直连着。
 */
public class KeepAlive extends Service {
    static final String CH = "keep";

    static void start(Context c) {
        if (!Prefs.sp(c).getBoolean("bgNotify", true)) { stop(c); return; }
        try {
            Intent i = new Intent(c, KeepAlive.class);
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (Exception ignored) {} // 后台时不让启动：下次打开 App 再启动
    }

    static void stop(Context c) { c.stopService(new Intent(c, KeepAlive.class)); }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent i, int flags, int startId) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CH) == null) {
            NotificationChannel ch = new NotificationChannel(CH, "后台接收消息", NotificationManager.IMPORTANCE_MIN);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        PendingIntent pi = PendingIntent.getActivity(this, 2, new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CH) : new Notification.Builder(this);
        b.setSmallIcon(android.R.drawable.stat_notify_chat)
            .setContentTitle("WA翻译助手正在后台接收消息")
            .setContentText("客户发来消息会在这里提醒，并翻成中文")
            .setOngoing(true)
            .setContentIntent(pi);
        Notification n = b.build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(8, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            else startForeground(8, n);
        } catch (Exception e) {
            stopSelf();
        }
        return START_STICKY;
    }
}
