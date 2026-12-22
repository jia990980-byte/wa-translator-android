package com.wat.translator;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/** 新消息通知：客户名 + 中文翻译（原文放在展开里） */
final class MsgNotify {
    private MsgNotify() {}

    static final String CH = "msgs";
    private static final int BASE = 1000;

    static void channel(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CH) == null) {
            NotificationChannel ch = new NotificationChannel(CH, "客户新消息", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("客户发来的新消息，带中文翻译");
            ch.enableVibration(true);
            nm.createNotificationChannel(ch);
        }
    }

    static void show(Context c, int id, String title, String body) {
        if (!Prefs.sp(c).getBoolean("bgNotify", true)) return;
        final String t = title == null || title.isEmpty() ? "WhatsApp" : title;
        final String b = body == null ? "" : body;
        // 先马上弹原文，翻译回来再更新（不让通知等网络）
        post(c, id, t, b, null);
        if (b.isEmpty() || !Prefs.configured(c) || !needsTranslate(b)) return;
        // 群聊的「名字: 内容」只翻内容
        int colon = b.indexOf(": ");
        final String who = colon > 0 && colon < 40 ? b.substring(0, colon + 2) : "";
        final String text = who.isEmpty() ? b : b.substring(who.length());
        AliClient.translate(c, text, "zh-CN", (r, err) -> {
            if (r != null && !r.trim().isEmpty()) post(c, id, t, b, who + r.trim());
        });
    }

    /** 已经是中文、或只是表情/图片提示的就不翻 */
    private static boolean needsTranslate(String s) {
        String t = s.replaceAll("[\\s\\p{P}\\p{S}\\d]", "");
        if (t.length() < 2) return false;
        int han = 0;
        for (int i = 0; i < t.length(); i++) if (Character.UnicodeScript.of(t.codePointAt(i)) == Character.UnicodeScript.HAN) han++;
        return han * 2 < t.length();
    }

    private static void post(Context c, int id, String title, String orig, String zh) {
        channel(c);
        Intent open = new Intent(c, MainActivity.class)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("watNotif", id);
        PendingIntent pi = PendingIntent.getActivity(c, BASE + id, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        String shown = zh != null ? zh : orig;
        String big = zh != null ? zh + "\n\n原文：" + orig : orig;
        Notification.Builder nb = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CH) : new Notification.Builder(c);
        nb.setSmallIcon(android.R.drawable.stat_notify_chat)
            .setContentTitle(title)
            .setContentText(shown)
            .setStyle(new Notification.BigTextStyle().bigText(big))
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_MESSAGE)
            .setContentIntent(pi);
        if (Build.VERSION.SDK_INT < 26) nb.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        try {
            ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).notify(BASE + id, nb.build());
        } catch (Exception ignored) {} // 没有通知权限
    }

    static void cancel(Context c, int id) {
        try { ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(BASE + id); } catch (Exception ignored) {}
    }
}
