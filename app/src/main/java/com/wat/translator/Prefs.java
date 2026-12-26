package com.wat.translator;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

/** 设置（保存在手机上） */
final class Prefs {
    private Prefs() {}

    static SharedPreferences sp(Context c) {
        return c.getApplicationContext().getSharedPreferences("wat", Context.MODE_PRIVATE);
    }

    static String aliKey(Context c) { return sp(c).getString("aliKey", "").trim(); }
    static String aliWorkspace(Context c) { return sp(c).getString("aliWorkspace", "").trim().toLowerCase(); }
    static String aliRegion(Context c) { return sp(c).getString("aliRegion", "cn-beijing"); }
    static String mtModel(Context c) { return sp(c).getString("mtModel", "qwen-mt-flash"); }
    /** 收到的消息翻成什么语言 */
    static String myLang(Context c) { return sp(c).getString("myLang", "zh-CN"); }
    /** 打开聊天后自动翻译客户消息 */
    static boolean autoTranslate(Context c) { return sp(c).getBoolean("autoTranslate", true); }
    /** 发送前检查数字 */
    static boolean smartArabic(Context c) { return sp(c).getBoolean("smartArabic", true); }
    static boolean numberCheck(Context c) { return sp(c).getBoolean("numberCheck", true); }

    static boolean configured(Context c) {
        return !aliKey(c).isEmpty() && aliWorkspace(c).matches("[a-z0-9-]{3,64}");
    }

    /** 每个客户记住的语言（按聊天名称） */
    static String customerLang(Context c, String chatKey) {
        if (chatKey == null || chatKey.isEmpty()) return "";
        try {
            return new JSONObject(sp(c).getString("customerLangs", "{}")).optString(chatKey, "");
        } catch (Exception e) {
            return "";
        }
    }

    static void setCustomerLang(Context c, String chatKey, String lang) {
        if (chatKey == null || chatKey.isEmpty()) return;
        try {
            JSONObject o = new JSONObject(sp(c).getString("customerLangs", "{}"));
            if (lang == null || lang.isEmpty()) o.remove(chatKey); else o.put(chatKey, lang);
            sp(c).edit().putString("customerLangs", o.toString()).apply();
        } catch (Exception ignored) {}
    }

    static int[] bubblePos(Context c) {
        return new int[] { sp(c).getInt("bubbleX", -1), sp(c).getInt("bubbleY", -1) };
    }

    static void setBubblePos(Context c, int x, int y) {
        sp(c).edit().putInt("bubbleX", x).putInt("bubbleY", y).apply();
    }
}
