package com.wat.translator;

import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;

/** 锁屏测试：记下测试时发生了什么，解锁后直接说清楚卡在哪一步 */
final class LockTest {
    private LockTest() {}

    private static final long DELAY = 30_000;
    private static final long READY = DELAY + 6_000; // 过了这么久结果才算数
    private static final String ONE = "锁屏测试 ①", TWO = "锁屏测试 ②";
    private static final Handler handler = new Handler(Looper.getMainLooper());

    private static SharedPreferences sp(Context c) { return c.getSharedPreferences("locktest", Context.MODE_PRIVATE); }

    static void start(Context c) {
        final Context app = c.getApplicationContext();
        handler.removeCallbacksAndMessages(null);
        MsgNotify.read(app, ONE);
        MsgNotify.read(app, TWO);
        sp(app).edit().clear().putLong("start", System.currentTimeMillis()).apply();
        // ① 由 App 本身发：不用网络，说明手机没把 App 关掉、通知能上锁屏
        handler.postDelayed(() -> {
            KeyguardManager km = (KeyguardManager) app.getSystemService(Context.KEYGUARD_SERVICE);
            sp(app).edit().putLong("one", System.currentTimeMillis()).putBoolean("locked", km.isKeyguardLocked()).apply();
            MsgNotify.incoming(app, "test", 0, null, ONE, "App 在后台还活着", null);
            handler.postDelayed(() -> sp(app).edit().putBoolean("shown", MsgNotify.isShowing(app, ONE)).apply(), 1500);
        }, DELAY);
    }

    /** ② 由网页的定时报到触发：说明网页在后台还在跑、和 WhatsApp 连着没有 */
    static synchronized void beat(Context c, String socket) {
        SharedPreferences p = sp(c);
        long start = p.getLong("start", 0), now = System.currentTimeMillis();
        if (start == 0 || p.contains("two") || now < start + DELAY || now - start > 30 * 60_000) return;
        p.edit().putLong("two", now).putString("socket", socket == null ? "" : socket).apply();
        MsgNotify.incoming(c, "test", 0, null, TWO, page((now - start - DELAY) / 1000, socket), null);
    }

    private static String page(long late, String socket) {
        if (late > 25) return "网页在后台被手机暂停了，晚了 " + late + " 秒才醒";
        if ("CONNECTED".equals(socket)) return "网页在后台正常，和 WhatsApp 连着";
        if (socket != null && (socket.startsWith("UNPAIRED") || "PAIRING".equals(socket))) return "网页还没有登录 WhatsApp";
        return "网页在跑，但和 WhatsApp 断开了（检查 VPN）";
    }

    /** 还要等多少毫秒出结果；没测过或已经弹过返回 -1 */
    static long waitMs(Context c) {
        SharedPreferences p = sp(c);
        long start = p.getLong("start", 0), now = System.currentTimeMillis();
        if (start == 0 || p.getBoolean("seen", false) || now - start > 30 * 60_000) return -1;
        return Math.max(0, start + READY - now);
    }

    static void seen(Context c) { sp(c).edit().putBoolean("seen", true).apply(); }

    private static void line(StringBuilder b, boolean ok, String what) {
        b.append(ok ? "✅ " : "❌ ").append(what).append('\n');
    }

    /** 测试结果（结论 + 每一项）；没测过或还没到时间返回 null */
    static String report(Context c) {
        SharedPreferences p = sp(c);
        long start = p.getLong("start", 0);
        if (start == 0 || System.currentTimeMillis() - start < READY) return null;

        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        boolean allowed = Build.VERSION.SDK_INT < 24 || nm.areNotificationsEnabled();
        boolean off = false, banner = true, secret = false;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = nm.getNotificationChannel(MsgNotify.CH);
            if (ch != null) {
                off = ch.getImportance() == NotificationManager.IMPORTANCE_NONE;
                banner = ch.getImportance() >= NotificationManager.IMPORTANCE_HIGH;
                secret = ch.getLockscreenVisibility() == Notification.VISIBILITY_SECRET;
            }
        }
        try { secret |= Settings.Secure.getInt(c.getContentResolver(), "lock_screen_show_notifications", 1) == 0; } catch (Exception ignored) {}
        boolean dnd = false;
        try { dnd = nm.getCurrentInterruptionFilter() > NotificationManager.INTERRUPTION_FILTER_ALL; } catch (Exception ignored) {}
        boolean free = pm.isIgnoringBatteryOptimizations(c.getPackageName());

        long one = p.getLong("one", 0), two = p.getLong("two", 0);
        long late1 = (one - start - DELAY) / 1000, late2 = (two - start - DELAY) / 1000;
        boolean shown = p.getBoolean("shown", true);
        String socket = p.getString("socket", "");
        boolean pageOk = two > 0 && late2 <= 25 && "CONNECTED".equals(socket);

        String verdict;
        if (!allowed) verdict = "手机没有允许本软件发通知。点“打开通知设置”打开。";
        else if (off) verdict = "“客户新消息”这类通知被关掉了。点“打开通知设置”打开。";
        else if (secret) verdict = "手机设置成了锁屏不显示通知。点“打开通知设置”改成显示。";
        else if (dnd) verdict = "手机开着勿扰模式，关掉再测。";
        else if (one == 0) verdict = "锁屏后软件被手机暂停或关掉了，提醒根本没发出来。去做第 3 步「" + Brand.mine().title + "」。";
        else if (late1 > 20) verdict = "锁屏后手机让软件睡着了，提醒晚了 " + late1 + " 秒才发。把 3 步都做完再试。";
        else if (!shown) verdict = "提醒发出去了，但被手机拦掉了。点“打开通知设置”，把通知全部打开。";
        else if (two == 0) verdict = "提醒能发，但网页在后台停了，新消息进不来。去做第 3 步「" + Brand.mine().title + "」。";
        else if (late2 > 25) verdict = "提醒能发，但网页在后台被暂停了（晚了 " + late2 + " 秒）。把 3 步都做完再试。";
        else if (!pageOk) verdict = "提醒能发，问题在网络：" + page(late2, socket) + "。";
        else verdict = "提醒已经正常发出，就在通知栏里。如果锁屏上没看到，是手机没让它显示在锁屏上：点“打开通知设置”，打开“锁屏通知”和“横幅”；再到手机设置 → 通知和状态栏，打开“通知亮屏提示”。";

        StringBuilder b = new StringBuilder("结论：").append(verdict).append("\n\n");
        line(b, allowed && !off, "允许发通知");
        line(b, banner, "新消息带横幅和声音");
        line(b, !secret, "锁屏允许显示通知");
        line(b, !dnd, "没开勿扰模式");
        line(b, free, "允许后台运行");
        line(b, one > 0 && late1 <= 20 && shown, one == 0 ? "测试提醒 ①：没发出来" : "测试提醒 ①：锁屏后 " + (one - start) / 1000 + " 秒发出" + (shown ? "" : "，被拦掉了") + (p.getBoolean("locked", true) ? "" : "（那时屏幕还没锁）"));
        line(b, pageOk, two == 0 ? "测试提醒 ②：网页没有反应" : "测试提醒 ②：" + page(late2, socket));
        b.append("手机：").append(Build.BRAND).append(' ').append(Build.MODEL).append("，Android ").append(Build.VERSION.RELEASE);
        return b.toString();
    }
}
