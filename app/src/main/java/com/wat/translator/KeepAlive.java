package com.wat.translator;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

/**
 * 常驻后台：App 退到后台时手机系统容易把它关掉，客户发消息就收不到提醒。
 * 开一个前台服务（通知栏里有一条安静的常驻通知），让 WhatsApp 网页一直连着。
 */
public class KeepAlive extends Service {
    static final String CH = "keep2";
    private static final int ID_ON = 8, ID_LOST = 7, ID_OFF = 9;
    private static boolean on;

    private PowerManager.WakeLock wake;
    private WifiManager.WifiLock wifi;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            Silence.play(KeepAlive.this, !MainActivity.visible);
            BgHealth.tick(KeepAlive.this);
            watch();
            handler.postDelayed(this, 30_000);
        }
    };

    private String trouble = "";
    private long alertAt;

    /** 掉线了马上说：弹一条提醒，常驻通知也改成「已断开」；恢复后自己撤掉 */
    private void watch() {
        String t = BgHealth.trouble();
        if (t.equals(trouble)) return;
        trouble = t;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        try {
            nm.notify(ID_ON, ongoing());
            if (t.isEmpty()) { nm.cancel(ID_OFF); return; }
            long now = android.os.SystemClock.elapsedRealtime();
            // 正看着 App 时页面上已有断开提示；网络时好时坏时 10 分钟内只弹一次
            if (MainActivity.visible || (alertAt > 0 && now - alertAt < 600_000)) return;
            alertAt = now;
            MsgNotify.channel(this);
            Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, MsgNotify.CH) : new Notification.Builder(this);
            b.setSmallIcon(R.drawable.ic_stat).setColor(0xFFD93025)
                .setContentTitle("收不到客户消息了")
                .setContentText(why(t))
                .setStyle(new Notification.BigTextStyle().bigText(why(t)))
                .setAutoCancel(true)
                .setContentIntent(open());
            nm.notify(ID_OFF, b.build());
        } catch (Exception ignored) {}
    }

    private String why(String t) {
        if ("out".equals(t)) return "WhatsApp 登录掉了，点这里重新登录";
        if ("page".equals(t)) return "App 在后台被手机暂停了，点这里打开";
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            Network n = cm.getActiveNetwork();
            NetworkCapabilities nc = n == null ? null : cm.getNetworkCapabilities(n);
            if (nc == null) return "手机没有网络";
            if (nc.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return "VPN 开着，但连不上 WhatsApp，换个节点试试";
            return "没有检测到 VPN，请打开 VPN";
        } catch (Exception e) {
            return "和 WhatsApp 断开了，检查 VPN";
        }
    }

    private PendingIntent open() {
        return PendingIntent.getActivity(this, 2, new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE);
    }

    /** 常驻通知。系统要求常驻后台必须挂一条：锁屏上不显示、不带时间、不出声 */
    private Notification ongoing() {
        boolean ok = trouble.isEmpty();
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CH) : new Notification.Builder(this);
        return b.setSmallIcon(R.drawable.ic_stat)
            .setColor(ok ? 0xFF2B6CF0 : 0xFFD93025)
            .setContentTitle(linkOnly ? "正在关联 WhatsApp" : ok ? "后台接收消息中" : "已断开，收不到消息")
            .setContentText(linkOnly ? "关联好之前，别划掉这个 App" : ok ? "客户发来消息会另外提醒" : why(trouble))
            .setVisibility(Notification.VISIBILITY_SECRET)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .setContentIntent(open())
            .build();
    }

    /** 锁屏后手机会让处理器睡觉，和 WhatsApp 的连接就断了：默认让它保持清醒（设置里可以关） */
    private void hold(boolean want) {
        try {
            if (want) {
                if (wake == null) {
                    wake = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "wat:keep");
                    wake.setReferenceCounted(false);
                }
                if (!wake.isHeld()) wake.acquire();
                if (wifi == null) {
                    wifi = ((WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "wat:keep");
                    wifi.setReferenceCounted(false);
                }
                if (!wifi.isHeld()) wifi.acquire();
            } else {
                if (wake != null && wake.isHeld()) wake.release();
                if (wifi != null && wifi.isHeld()) wifi.release();
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(tick);
        Silence.play(this, false);
        WakeUp.plan(this, false);
        try { ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).cancel(ID_OFF); } catch (Exception ignored) {}
        hold(false);
        BgHealth.stopped(this);
        super.onDestroy();
    }

    static void start(Context c) {
        if (!Prefs.sp(c).getBoolean("bgNotify", true)) { stop(c); return; }
        try {
            Intent i = new Intent(c, KeepAlive.class);
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (Exception ignored) {} // 后台时不让启动：下次打开 App 再启动
    }

    private static boolean linkOnly;
    /** 关联时人要切到 WhatsApp 去输码、等同步，这几分钟 App 在后台不能被停掉（还没填阿里云、没开提醒时也一样） */
    static void linking(Context c, boolean want) {
        if (want) {
            MsgNotify.read(c, "没连上");
            BgHealth.relogin(); // 别弹「登录掉了」把人从 WhatsApp 叫回来
            if (on) return;
            linkOnly = true;
            try {
                Intent i = new Intent(c, KeepAlive.class);
                if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
            } catch (Exception e) { linkOnly = false; }
        } else if (linkOnly) {
            linkOnly = false;
            if (!Prefs.configured(c) || !Prefs.sp(c).getBoolean("bgNotify", true)) stop(c);
        }
    }

    static boolean running() { return on; }

    /** 切到后台、回到前台：马上换，不等 30 秒 */
    static void seen(Context c, boolean visible) { if (on) Silence.play(c.getApplicationContext(), !visible); }

    static void stop(Context c) { on = false; c.stopService(new Intent(c, KeepAlive.class)); }

    /** 主界面被划掉或被系统关掉：网页没了，收不到消息了。停掉常驻通知，并提醒用户重新打开 */
    static void lost(Context c) {
        if (!on) return;
        stop(c);
        tell(c, "App 被关掉了");
    }

    static void tell(Context c, String what) {
        MsgNotify.channel(c);
        PendingIntent pi = PendingIntent.getActivity(c, 4, new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, MsgNotify.CH) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_stat).setColor(0xFF2B6CF0)
            .setContentTitle("现在收不到客户消息")
            .setContentText(what + "，点这里打开，继续接收")
            .setAutoCancel(true)
            .setContentIntent(pi);
        try { ((NotificationManager) c.getSystemService(NOTIFICATION_SERVICE)).notify(ID_LOST, b.build()); } catch (Exception ignored) {}
    }

    @Override
    public void onTaskRemoved(Intent root) {
        lost(getApplicationContext());
        super.onTaskRemoved(root);
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent i, int flags, int startId) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CH) == null) {
            NotificationChannel ch = new NotificationChannel(CH, "后台接收消息", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            ch.setLockscreenVisibility(Notification.VISIBILITY_SECRET);
            nm.createNotificationChannel(ch);
            try { nm.deleteNotificationChannel("keep"); } catch (Exception ignored) {} // 旧版本的分类
        }
        Notification n = ongoing();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID_ON, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC | ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(ID_ON, n);
            on = true;
            nm.cancel(ID_LOST);
            hold(Prefs.sp(this).getBoolean("wakeLock", true));
            BgHealth.started(this);
            handler.removeCallbacks(tick);
            handler.post(tick);
            WakeUp.plan(this, true);
        } catch (Exception e) {
            stopSelf();
        }
        // 进程被杀后不要自己复活：那时网页不在，挂着「正在接收」是假的
        return START_NOT_STICKY;
    }
}
