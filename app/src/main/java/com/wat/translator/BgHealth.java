package com.wat.translator;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * 后台检查：记下 App 什么时候被手机暂停、关掉，或者和 WhatsApp 断开。
 * 锁屏收不到消息时，设置页里能看到是哪一种。只记时间，不记任何聊天内容。
 */
final class BgHealth {
    private BgHealth() {}

    private static final long DAY = 24 * 3600_000L;
    private static volatile long pageAt;
    private static volatile String socket = "";
    private static long tickAt, offlineAt;
    private static boolean pageStale;
    private static boolean wasOn; // 这次打开后连上过：没连上过就不提醒（比如还没登录）

    /** 现在收不收得到消息：""=正常，net=和 WhatsApp 断开超过 2 分钟，page=网页停了，out=登录掉了 */
    static synchronized String trouble() {
        long now = SystemClock.elapsedRealtime();
        if ("CONNECTED".equals(socket)) wasOn = true;
        if (!wasOn) return "";
        if (pageStale) return "page";
        if (socket.startsWith("UNPAIRED")) return "out";
        return offlineAt > 0 && now - offlineAt >= 120_000 ? "net" : "";
    }

    private static SharedPreferences sp(Context c) { return c.getSharedPreferences("bghealth", Context.MODE_PRIVATE); }

    /** 重新登录、正在关联：这时没连上是正常的，连上一次以后才重新开始盯 */
    static synchronized void relogin() {
        wasOn = false;
        socket = "";
        offlineAt = 0;
    }

    /** 网页每隔十几秒报一次 */
    static void beat(String state) {
        socket = state == null ? "" : state;
        pageAt = SystemClock.elapsedRealtime();
    }

    /** 常驻服务启动：上次没正常结束，说明 App 是被手机关掉的 */
    static synchronized void started(Context c) {
        SharedPreferences p = sp(c);
        if (tickAt == 0 && p.getBoolean("running", false)) {
            long last = p.getLong("alive", 0), now = System.currentTimeMillis();
            // 手机重启过、App 刚更新过不算
            boolean reboot = now - SystemClock.elapsedRealtime() > last, updated = false;
            try { updated = c.getPackageManager().getPackageInfo(c.getPackageName(), 0).lastUpdateTime > last; } catch (Exception ignored) {}
            if (last > 0 && now - last > 90_000 && !reboot && !updated) add(c, "killed", (now - last) / 1000);
        }
        p.edit().putBoolean("running", true).putLong("alive", System.currentTimeMillis()).apply();
    }

    /** App 不在了，又不是自己关的：是被手机关掉，或者手机重启过。只报一次 */
    static synchronized boolean gone(Context c, boolean boot) {
        SharedPreferences p = sp(c);
        if (!p.getBoolean("running", false)) return false;
        p.edit().putBoolean("running", false).apply();
        if (!boot) add(c, "killed", Math.max(1, (System.currentTimeMillis() - p.getLong("alive", 0)) / 1000));
        return true;
    }

    /** 最近一天被手机暂停、关掉过没有；since 之前的不算（那以后才去手机里设置的） */
    static synchronized boolean stoppedByPhone(Context c, long since) {
        try {
            JSONArray a = new JSONArray(sp(c).getString("events", "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                long at = o.getLong("at");
                if (at < since || System.currentTimeMillis() - at > DAY) continue;
                if (("paused".equals(o.getString("k")) && o.getLong("s") > 180) || "killed".equals(o.getString("k"))) return true;
            }
        } catch (Exception ignored) {}
        return false;
    }

    /** 刚才被手机暂停了多久（分钟）；没有、或者说过了，就是 0 */
    static synchronized int justPaused(Context c) {
        SharedPreferences p = sp(c);
        try {
            JSONArray a = new JSONArray(p.getString("events", "[]"));
            if (a.length() == 0) return 0;
            JSONObject o = a.getJSONObject(a.length() - 1);
            long at = o.getLong("at"), now = System.currentTimeMillis();
            if (!"paused".equals(o.getString("k")) || o.getLong("s") < 300 || now - at > 120_000 || now - p.getLong("said", 0) < 12 * 3600_000L) return 0;
            p.edit().putLong("said", now).apply();
            return (int) (o.getLong("s") / 60);
        } catch (Exception e) { return 0; }
    }

    /** 正常结束（用户关掉提醒、划掉 App） */
    static synchronized void stopped(Context c) {
        tickAt = offlineAt = 0;
        pageStale = false;
        sp(c).edit().putBoolean("running", false).apply();
    }

    /** 常驻服务每 30 秒走一次；隔了很久才走到，说明整个 App 被暂停过 */
    static synchronized void tick(Context c) {
        long now = SystemClock.elapsedRealtime();
        boolean resumed = tickAt > 0 && now - tickAt > 100_000;
        if (resumed) add(c, "paused", (now - tickAt) / 1000);
        tickAt = now;
        sp(c).edit().putLong("alive", System.currentTimeMillis()).apply();
        if (resumed) { offlineAt = 0; pageStale = false; return; } // 刚醒过来，网页还没来得及报
        if (pageAt > 0 && now - pageAt > 200_000) pageStale = true;
        else if (pageStale) { pageStale = false; add(c, "page", 200); }
        boolean offline = !socket.isEmpty() && !"CONNECTED".equals(socket) && !socket.startsWith("UNPAIRED") && !"PAIRING".equals(socket);
        if (offline) {
            if (offlineAt == 0) offlineAt = now;
        } else {
            if (offlineAt > 0 && now - offlineAt > 100_000) add(c, "net", (now - offlineAt) / 1000);
            offlineAt = 0;
        }
    }

    private static void add(Context c, String kind, long sec) {
        try {
            JSONArray old = new JSONArray(sp(c).getString("events", "[]")), out = new JSONArray();
            for (int i = Math.max(0, old.length() - 39); i < old.length(); i++) out.put(old.get(i));
            out.put(new JSONObject().put("k", kind).put("s", sec).put("at", System.currentTimeMillis()));
            sp(c).edit().putString("events", out.toString()).apply();
        } catch (Exception ignored) {}
    }

    private static String dur(long sec) {
        if (sec < 60) return sec + " 秒";
        if (sec < 3600) return (sec / 60) + " 分钟";
        return (sec / 3600) + " 小时 " + (sec % 3600 / 60) + " 分钟";
    }

    /** 设置页里显示的一段话（最近 24 小时） */
    static String summary(Context c) {
        String[] kinds = { "paused", "killed", "net", "page" };
        String[] names = { "被手机暂停", "被手机关掉", "和 WhatsApp 断开（看看 VPN）", "网页被放慢" };
        int[] n = new int[kinds.length];
        long[] max = new long[kinds.length], at = new long[kinds.length];
        try {
            JSONArray a = new JSONArray(sp(c).getString("events", "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                if (System.currentTimeMillis() - o.getLong("at") > DAY) continue;
                for (int k = 0; k < kinds.length; k++) {
                    if (!kinds[k].equals(o.getString("k"))) continue;
                    n[k]++;
                    max[k] = Math.max(max[k], o.getLong("s"));
                    at[k] = o.getLong("at");
                }
            }
        } catch (Exception ignored) {}
        StringBuilder b = new StringBuilder();
        SimpleDateFormat f = new SimpleDateFormat("HH:mm", Locale.CHINA);
        for (int k = 0; k < kinds.length; k++) {
            if (n[k] == 0) continue;
            b.append("\n· ").append(names[k]).append(' ').append(n[k]).append(" 次，最长 ").append(dur(max[k]))
                .append("（最近一次 ").append(f.format(new Date(at[k]))).append("）");
        }
        if (b.length() == 0) return "后台检查（最近 24 小时）：没有发现被手机暂停或断开";
        return "后台检查（最近 24 小时）：" + b;
    }
}
