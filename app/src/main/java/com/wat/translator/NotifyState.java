package com.wat.translator;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Build;
import android.os.PowerManager;

/** 新消息提醒要过的几关，一关一关看 */
final class NotifyState {
    private NotifyState() {}

    static boolean allowed(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled()) return false;
        MsgNotify.channel(c);
        if (Build.VERSION.SDK_INT < 26) return true;
        NotificationChannel ch = nm.getNotificationChannel(MsgNotify.CH);
        return ch == null || ch.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    static boolean battery(Context c) {
        return ((PowerManager) c.getSystemService(Context.POWER_SERVICE)).isIgnoringBatteryOptimizations(c.getPackageName());
    }

    /** 手机自己那个「后台管理」改过没有：手机不告诉我们，只能看点进去过没有、之后还有没有被停掉过 */
    static boolean brand(Context c) {
        long at = Prefs.sp(c).getLong("brandAt", 0);
        return at > 0 && !BgHealth.stoppedByPhone(c, at);
    }

    static String of(Context c) {
        if (!Prefs.sp(c).getBoolean("bgNotify", true)) return "off";
        if (!allowed(c)) return "perm";
        if (!battery(c)) return "bat";
        if (!brand(c)) return "bg";
        return "ok";
    }
}
