package com.wat.translator;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PowerManager;
import android.os.SystemClock;

/** 每隔几分钟用手机的闹钟叫醒一次：就算 App 被冻住，也能醒过来把消息收下来提醒你；被手机关掉了、手机重启过，也说一声 */
public class WakeUp extends BroadcastReceiver {
    private static final long GAP = 5 * 60_000L;

    private static PendingIntent intent(Context c) {
        return PendingIntent.getBroadcast(c, 21, new Intent(c, WakeUp.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static void plan(Context c, boolean on) {
        try {
            AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
            if (!on) { am.cancel(intent(c)); return; }
            long at = SystemClock.elapsedRealtime() + GAP;
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, intent(c));
            else am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, intent(c));
        } catch (Exception ignored) {}
    }

    @Override
    public void onReceive(Context c, Intent i) {
        boolean boot = i != null && Intent.ACTION_BOOT_COMPLETED.equals(i.getAction());
        if (!KeepAlive.running()) { // App 已经不在了：不是自己关的，就说一声，不然收不到消息还不知道
            if (BgHealth.gone(c, boot)) KeepAlive.tell(c, boot ? "手机重启过" : "App 被手机关掉了");
            return;
        }
        plan(c, true);
        if (MainActivity.visible) return;
        try {
            PowerManager.WakeLock w = ((PowerManager) c.getSystemService(Context.POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "wat:wake");
            w.acquire(30_000); // 够网页重新连上、把消息收完
        } catch (Exception ignored) {}
        Silence.play(c.getApplicationContext(), true);
        MainActivity.poke();
    }
}
