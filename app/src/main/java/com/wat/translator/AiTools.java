package com.wat.translator;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.Calendar;
import java.util.Locale;

/**
 * 三个写中文的小帮手，和电脑版 background.js 里的一样：怎么回客户（AI话术）、聊天总结、客户名字译成中文。
 * 都只给建议，发不发由人决定。写给 AI 的说明放在 assets/ext/prompts.json（从电脑版抄过来的同一份）。
 */
final class AiTools {
    private AiTools() {}

    private static final String MODEL = "qwen-plus";
    private static JSONObject prompts;

    private static synchronized String prompt(Context c, String key) throws Exception {
        if (prompts == null) {
            try (InputStream is = c.getAssets().open("ext/prompts.json")) {
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = is.read(buf)) > 0) bo.write(buf, 0, n);
                prompts = new JSONObject(bo.toString("UTF-8"));
            }
        }
        return prompts.getString(key);
    }

    /** 聊天记录写成一行一句；太长就从最早的开始丢 */
    private static String lines(JSONObject m, int most, int each, int total) throws Exception {
        JSONArray a = m.optJSONArray("lines");
        java.util.ArrayDeque<String> out = new java.util.ArrayDeque<>();
        int len = 0, n = a == null ? 0 : a.length();
        for (int i = Math.max(0, n - most); i < n; i++) {
            JSONObject l = a.optJSONObject(i);
            if (l == null) continue;
            Calendar d = Calendar.getInstance();
            d.setTimeInMillis(l.optLong("t") * 1000);
            String s = String.format(Locale.US, "%d/%d %02d:%02d", d.get(Calendar.MONTH) + 1, d.get(Calendar.DAY_OF_MONTH), d.get(Calendar.HOUR_OF_DAY), d.get(Calendar.MINUTE))
                + (l.optBoolean("me") ? " 我：" : " 客户：") + cut(l.optString("text"), each);
            out.addLast(s);
            len += s.length() + 1;
        }
        if (out.isEmpty()) throw new Exception("这个聊天还没有文字");
        while (out.size() > 1 && len > total) len -= out.removeFirst().length() + 1;
        StringBuilder sb = new StringBuilder();
        for (String s : out) sb.append(s).append('\n');
        return sb.toString().trim();
    }

    private static String cut(String s, int n) { String t = s == null ? "" : s.trim(); return t.length() > n ? t.substring(0, n) : t; }

    private static String today() {
        Calendar d = Calendar.getInstance();
        return "今天：" + d.get(Calendar.YEAR) + "/" + (d.get(Calendar.MONTH) + 1) + "/" + d.get(Calendar.DAY_OF_MONTH) + "\n";
    }

    private static String country(JSONObject m) {
        String s = m.optString("country");
        return s.isEmpty() ? "" : "客户国家：" + s + "\n";
    }

    private static JSONObject json(String raw) {
        int a = raw.indexOf('{'), b = raw.lastIndexOf('}');
        try { return a >= 0 && b > a ? new JSONObject(raw.substring(a, b + 1)) : null; } catch (Exception e) { return null; }
    }

    private static String text(JSONObject o, String k, int n) { Object v = o == null ? null : o.opt(k); return v instanceof String ? cut((String) v, n) : ""; }

    /** AI话术：客户在想什么 + 三种回法 */
    static JSONObject replyTips(Context c, JSONObject m) throws Exception {
        String rules = cut(m.optString("rules"), 1500), old = cut(m.optString("old"), 1300);
        String user = today() + country(m) + "我的底线（只给你看，不能告诉客户）：\n" + (rules.isEmpty() ? "还没填。不要让价，不要答应任何条件。" : rules)
            + "\n\n聊天：\n" + lines(m, 60, 500, 12000) + (old.isEmpty() ? "" : "\n\n下面这几句我不满意，换不一样的说法：\n" + old);
        JSONObject j = json(AliClient.chatText(c, MODEL, prompt(c, "tip"), user, 0.5, 1000));
        JSONArray a = j == null ? null : j.optJSONArray("tips"), tips = new JSONArray();
        for (int i = 0; a != null && i < a.length() && tips.length() < 3; i++) {
            JSONObject t = a.optJSONObject(i);
            String s = text(t, "text", 400), name = text(t, "name", 12);
            if (!s.isEmpty()) tips.put(new JSONObject().put("name", name.isEmpty() ? "这样回" : name).put("text", s).put("why", text(t, "why", 40)));
        }
        if (tips.length() == 0) throw new Exception("没写好，再点一次");
        return new JSONObject().put("mind", text(j, "mind", 120)).put("tips", tips);
    }

    /** 聊天总结：谈到哪一步、客户要什么、下一步做什么 */
    static JSONObject chatSummary(Context c, JSONObject m) throws Exception {
        JSONObject j = json(AliClient.chatText(c, MODEL, prompt(c, "sum"), today() + country(m) + lines(m, 400, 600, 24000), 0.1, 1200));
        if (j == null) throw new Exception("总结没写好，再点一次");
        prompt(c, "sum");
        JSONArray keys = prompts.getJSONArray("sumKeys");
        JSONObject out = new JSONObject();
        for (int i = 0; i < keys.length(); i++) {
            String k = keys.getString(i);
            Object v = j.opt(k);
            String s = v instanceof JSONArray ? ((JSONArray) v).join("；").replace("\"", "") : v instanceof String || v instanceof Number ? String.valueOf(v) : "";
            s = cut(s, 600);
            if (!s.isEmpty() && !s.matches("(未提到|没提到|无|暂无)[。.]?")) out.put(k, s);
        }
        if (out.length() == 0) throw new Exception("聊天里没有能总结的内容");
        return out;
    }

    /** 客户名字 → 中文。数目对不上就不知道谁是谁，宁可不要 */
    static JSONArray namesZh(Context c, JSONArray list) throws Exception {
        JSONArray names = new JSONArray(), out = new JSONArray();
        for (int i = 0; list != null && i < list.length() && i < 20; i++) names.put(cut(AliClient.cleanText(list.optString(i)), 80));
        if (names.length() == 0) return out;
        String raw = AliClient.chatText(c, MODEL, prompt(c, "names"), names.toString(), 0, 900);
        int a = raw.indexOf('['), b = raw.lastIndexOf(']');
        JSONArray zh = a >= 0 && b > a ? new JSONArray(raw.substring(a, b + 1)) : new JSONArray();
        if (zh.length() != names.length()) throw new Exception("名字翻译返回不对");
        for (int i = 0; i < zh.length(); i++) {
            String s = zh.optString(i).replaceAll("[\\r\\n（）()]", " ").trim();
            boolean han = s.codePoints().anyMatch(x -> Character.UnicodeScript.of(x) == Character.UnicodeScript.HAN);
            out.put(han && s.length() <= 24 ? s : "");
        }
        return out;
    }
}
