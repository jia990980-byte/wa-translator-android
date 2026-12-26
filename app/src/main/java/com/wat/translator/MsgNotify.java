package com.wat.translator;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 新消息提醒：客户名 + 中文翻译（原文放在展开里）。
 * App 开着时：响一声、震一下，网页顶上弹一条横幅，通知栏里静静放一条；
 * App 在后台时：手机顶部弹出通知。
 */
final class MsgNotify {
    private MsgNotify() {}

    static final String CH = "msgs", CH_QUIET = "msgs_fg";
    private static final int BASE = 1000;

    /** 网页顶上的横幅 */
    interface Banner { void show(String title, String text, String chatId); }

    private static final class Last {
        long at;
        String src, body, chatId;
        int webId;
    }

    private static final Map<String, Last> last = new HashMap<>();      // 客户名 → 最近一条
    private static final Map<Integer, String> webIds = new HashMap<>(); // 网页通知号 → 客户名

    static void channel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm.getNotificationChannel(CH) == null) {
            NotificationChannel ch = new NotificationChannel(CH, "客户新消息", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("客户发来的新消息，带中文翻译");
            ch.enableVibration(true);
            nm.createNotificationChannel(ch);
        }
        if (nm.getNotificationChannel(CH_QUIET) == null) {
            NotificationChannel ch = new NotificationChannel(CH_QUIET, "新消息（App 打开时）", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("App 开着时放进通知栏，不弹出");
            nm.createNotificationChannel(ch);
        }
    }

    private static int idFor(String title) { return BASE + (title.hashCode() & 0x7fffff); }

    /**
     * 两个来源会报同一条消息（网页自己的通知 web、读聊天数据 scan），几秒内只提醒一次。
     */
    static synchronized void incoming(Context c, String src, int webId, String chatId, String title, String body, Banner banner) {
        if (!Prefs.sp(c).getBoolean("bgNotify", true)) return;
        final String t = title == null || title.isEmpty() ? "WhatsApp" : title;
        final String b = body == null ? "" : body;
        if (webId > 0) webIds.put(webId, t);
        long now = SystemClock.elapsedRealtime();
        Last prev = last.get(t);
        if (prev != null && now - prev.at < 5000 && (!prev.src.equals(src) || prev.body.equals(b))) {
            if (webId > 0) prev.webId = webId;
            if (chatId != null) prev.chatId = chatId;
            return;
        }
        final Last cur = new Last();
        cur.at = now;
        cur.src = src;
        cur.body = b;
        cur.webId = webId > 0 ? webId : (prev != null ? prev.webId : 0);
        cur.chatId = chatId != null ? chatId : (prev != null ? prev.chatId : "");
        last.put(t, cur);
        final boolean fg = MainActivity.foreground && banner != null;
        // 先马上提醒原文，翻译回来再更新（不让提醒等网络）
        post(c, t, b, null, cur, fg, true);
        if (fg) {
            ring(c);
            banner.show(t, b, cur.chatId);
        }
        if (b.isEmpty() || !Prefs.configured(c) || !needsTranslate(b)) return;
        // 群聊的「名字: 内容」只翻内容
        int colon = b.indexOf(": ");
        final String who = colon > 0 && colon < 40 ? b.substring(0, colon + 2) : "";
        final String text = who.isEmpty() ? b : b.substring(who.length());
        AliClient.translate(c, text, "zh-CN", heardBefore(t, text), (r, err) -> {
            if (r == null || r.trim().isEmpty()) return;
            synchronized (MsgNotify.class) {
                if (last.get(t) != cur) return; // 已经看过了，或者又来了更新的消息
                post(c, t, b, who + r.trim(), cur, fg, false);
            }
            if (fg && MainActivity.foreground) banner.show(t, who + r.trim(), cur.chatId);
        });
    }

    private static final Map<String, List<String>> heard = new HashMap<>(); // 会话名 → 最近几条客户消息

    /** 阿拉伯语翻译用的前文：这个客户之前提醒过的几条；同时记下这一条 */
    private static synchronized JSONObject heardBefore(String chat, String text) {
        List<String> before = heard.get(chat);
        if (before == null) heard.put(chat, before = new ArrayList<>());
        JSONObject context = new JSONObject();
        try {
            JSONArray lines = new JSONArray();
            for (String line : before) lines.put(new JSONObject().put("me", false).put("text", line));
            context.put("lines", lines);
        } catch (JSONException ignored) {}
        before.add(text.length() > 200 ? text.substring(0, 200) : text);
        if (before.size() > 6) before.remove(0);
        return context;
    }

    /** 已经是中文、或只是表情/图片提示的就不翻 */
    private static boolean needsTranslate(String s) {
        String t = s.replaceAll("[\\s\\p{P}\\p{S}\\d]", "");
        if (t.length() < 2) return false;
        int han = 0;
        for (int i = 0; i < t.length(); i++) if (Character.UnicodeScript.of(t.codePointAt(i)) == Character.UnicodeScript.HAN) han++;
        return han * 2 < t.length();
    }

    private static long rangAt;

    private static void ring(Context c) {
        // 一下子补回来好几条时，只响一次
        long now = SystemClock.elapsedRealtime();
        if (now - rangAt < 3000) return;
        rangAt = now;
        try {
            AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
            int mode = am.getRingerMode();
            if (mode == AudioManager.RINGER_MODE_NORMAL) {
                Ringtone r = RingtoneManager.getRingtone(c, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION));
                if (r != null) r.play();
            }
            if (mode == AudioManager.RINGER_MODE_SILENT) return;
            Vibrator v = (Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null) return;
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(180, VibrationEffect.DEFAULT_AMPLITUDE));
            else v.vibrate(180);
        } catch (Exception ignored) {}
    }

    private static void post(Context c, String title, String orig, String zh, Last m, boolean fg, boolean alert) {
        channel(c);
        int id = idFor(title);
        Intent open = new Intent(c, MainActivity.class)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("watNotif", m.webId)
            .putExtra("watChat", m.chatId)
            .putExtra("watTitle", title);
        PendingIntent pi = PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        String shown = zh != null ? zh : orig;
        String big = zh != null ? zh + "\n\n原文：" + orig : orig;
        Notification.Builder nb = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, fg ? CH_QUIET : CH) : new Notification.Builder(c);
        nb.setSmallIcon(R.drawable.ic_stat)
            .setColor(0xFF2B6CF0)
            .setContentTitle(title)
            .setContentText(shown)
            .setStyle(new Notification.BigTextStyle().bigText(big))
            .setAutoCancel(true)
            .setOnlyAlertOnce(!alert)
            .setCategory(Notification.CATEGORY_MESSAGE)
            .setContentIntent(pi);
        if (Build.VERSION.SDK_INT < 26 && !fg) nb.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        try {
            ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).notify(id, nb.build());
        } catch (Exception ignored) {} // 没有通知权限
    }

    // ---------- 锁屏测试：点完锁屏，40 秒后应该有两条 ① ②，少哪条就知道卡在哪 ----------
    private static final long TEST_DELAY = 30_000;

    static void lockTest(Context c) {
        final Context app = c.getApplicationContext();
        read(app, "锁屏测试 ①");
        read(app, "锁屏测试 ②");
        Prefs.sp(app).edit().putLong("lockTestAt", System.currentTimeMillis() + TEST_DELAY).apply();
        // ① 由 App 本身发：说明手机没把 App 关掉、通知能上锁屏
        new Handler(Looper.getMainLooper()).postDelayed(
            () -> incoming(app, "test", 0, null, "锁屏测试 ①", "App 在后台还活着", null), TEST_DELAY);
    }

    /** ② 由网页的定时报到触发：说明网页在后台还在跑、和 WhatsApp 连着没有 */
    static void lockTestBeat(Context c, String socket) {
        long at = Prefs.sp(c).getLong("lockTestAt", 0), now = System.currentTimeMillis();
        if (at == 0 || now < at) return;
        Prefs.sp(c).edit().remove("lockTestAt").apply();
        if (now - at > 30 * 60_000) return;
        String body;
        if (now - at > 25_000) body = "网页在后台被手机暂停了，晚了 " + (now - at) / 1000 + " 秒才醒";
        else if ("CONNECTED".equals(socket)) body = "网页在后台正常，和 WhatsApp 连着";
        else body = "网页在跑，但和 WhatsApp 断开了（检查 VPN）";
        incoming(c, "test", 0, null, "锁屏测试 ②", body, null);
    }

    /** 那个聊天已经看过了：撤掉提醒 */
    static synchronized void read(Context c, String title) {
        if (title == null) return;
        last.remove(title);
        try { ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(idFor(title)); } catch (Exception ignored) {}
    }

    static synchronized void cancel(Context c, int webId) {
        String title = webIds.remove(webId);
        if (title != null) read(c, title);
    }
}
