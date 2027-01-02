package com.wat.translator;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

/**
 * 网页里的翻译代码（电脑版扩展的同一份）和 App 原生部分之间的桥。
 * 代替浏览器扩展的 chrome.storage / chrome.runtime。阿里云 Key 只在这里用，不交给网页。
 */
final class Bridge {
    private final Context ctx;
    private final WebView web;
    private final Map<Integer, AliWs> ports = new HashMap<>();

    /** 这些设置以 App 设置页为准，网页改不了 */
    private static final String[] NATIVE_KEYS = { "aliKey", "aliWorkspace", "aliRegion", "mtModel", "smartArabic", "callVoice", "aliVoice", "numberCheck", "callLog", "proxyOn", "deepgramKey" };

    Bridge(Context c, WebView w) {
        ctx = c.getApplicationContext();
        web = w;
    }

    /** 汇率单独排队：第一次要下载 90 天历史价，不能占着翻译的线程 */
    private static final java.util.concurrent.ExecutorService FX = java.util.concurrent.Executors.newFixedThreadPool(2);

    private SharedPreferences page() {
        return ctx.getSharedPreferences("watpage", Context.MODE_PRIVATE);
    }

    private static boolean isNativeKey(String k) {
        for (String n : NATIVE_KEYS) if (n.equals(k)) return true;
        return false;
    }

    /** 给网页看的设置（Key 只告诉“有没有”） */
    static JSONObject nativeSettings(Context c) throws Exception {
        JSONObject o = new JSONObject();
        o.put("aliKey", Prefs.aliKey(c).isEmpty() ? "" : "（已在 App 里设置）");
        o.put("aliWorkspace", Prefs.aliWorkspace(c));
        o.put("aliRegion", Prefs.aliRegion(c));
        o.put("mtModel", Prefs.mtModel(c));
        o.put("smartArabic", Prefs.smartArabic(c));
        // App 里直接打电话时的同传：手机支持打电话才开（打电话前的面板里可以选「直接拨打」）
        o.put("callVoice", MainActivity.callsOk && Prefs.sp(c).getBoolean("inAppInterp", true));
        o.put("aliVoice", Prefs.sp(c).getString("aliVoice", "Tina"));
        o.put("numberCheck", Prefs.numberCheck(c));
        o.put("callLog", Prefs.sp(c).getBoolean("callLog", true));
        o.put("proxyOn", Prefs.sp(c).getBoolean("proxyOn", false) && !NetProxy.host(c).isEmpty()); // 只说开没开，地址不给网页
        o.put("deepgramKey", "");
        return o;
    }

    @JavascriptInterface
    public String version() {
        try { return ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).versionName; } catch (Exception e) { return "?"; }
    }

    /** 收起安卓键盘（网页里取消光标后，系统键盘不会自己收起） */
    @JavascriptInterface
    public void hideKeyboard() {
        web.post(() -> {
            try {
                android.view.inputmethod.InputMethodManager imm = (android.view.inputmethod.InputMethodManager) ctx.getSystemService(Context.INPUT_METHOD_SERVICE);
                if (imm != null) imm.hideSoftInputFromWindow(web.getWindowToken(), 0);
            } catch (Exception ignore) {}
        });
    }

    /** 复制文字到剪贴板（登录页「复制关联码」用） */
    @JavascriptInterface
    public void copyText(String text) {
        try {
            android.content.ClipboardManager cm = (android.content.ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(android.content.ClipData.newPlainText("关联码", text == null ? "" : text));
        } catch (Exception ignore) {}
    }

    @JavascriptInterface
    public void openSettings() {
        android.content.Intent i = new android.content.Intent(ctx, SettingsActivity.class);
        i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(i);
    }

    // ---------------- 新消息通知（WhatsApp 网页版发的浏览器通知 → 手机通知栏，带中文翻译） ----------------
    @JavascriptInterface
    public boolean notifyEnabled() { return Prefs.sp(ctx).getBoolean("bgNotify", true); }

    @JavascriptInterface
    public void notify(int id, String title, String body, String tag) { MsgNotify.incoming(ctx, "web", id, null, title, body, banner); }

    /** 从网页的聊天数据里看到的新消息 */
    @JavascriptInterface
    public void newMessage(String chatId, String title, String body) { MsgNotify.incoming(ctx, "scan", 0, chatId, title, body, banner); }

    @JavascriptInterface
    public void chatRead(String title) { MsgNotify.read(ctx, title); }

    @JavascriptInterface
    public boolean appHidden() { return !MainActivity.visible; }

    /** 网页还活着、和 WhatsApp 的连接状态 */
    @JavascriptInterface
    public void beat(String socketState) { BgHealth.beat(socketState); LockTest.beat(ctx, socketState); }

    private final MsgNotify.Banner banner = (title, text, chatId) -> webPost("window.__watBanner && window.__watBanner("
        + JSONObject.quote(title) + "," + JSONObject.quote(text) + "," + JSONObject.quote(chatId) + ")");

    @JavascriptInterface
    public void cancelNotif(int id) { MsgNotify.cancel(ctx, id); }

    @JavascriptInterface
    public void linking(final boolean on) { web.post(() -> KeepAlive.linking(ctx, on)); }

    /** 关联结束：好了或没成，人在别的 App 里时发一条提醒 */
    @JavascriptInterface
    public void linkDone(boolean ok) {
        if (MainActivity.visible) return;
        MsgNotify.incoming(ctx, "link", 0, null, ok ? "登录好了" : "没连上", ok ? "聊天已经同步好，点这里打开" : "点这里回来再试一次，输完码后要留在 WhatsApp", banner);
    }

    /** 登录坏了时：清掉 App 里的 WhatsApp 登录，重新关联 */
    @JavascriptInterface
    public void resetLogin() { web.post(() -> { if (web.getContext() instanceof MainActivity) ((MainActivity) web.getContext()).resetLogin(); }); }

    @JavascriptInterface
    public void openCalls() {
        android.content.Intent i = new android.content.Intent(ctx, CallsActivity.class);
        i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(i);
    }

    /** 备份客户资料：存进手机「下载/WA备份」，再打开分享（可以发给微信、电脑） */
    @JavascriptInterface
    public void saveBackup(final String name, final String text) {
        AliClient.POOL.execute(() -> {
            String file = (name == null ? "" : name).replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
            if (!file.endsWith(".json") || file.startsWith(".") || file.length() > 80) file = "WA客户资料.json";
            try {
                byte[] data = String.valueOf(text).getBytes("UTF-8");
                if (data.length > 5_000_000) throw new Exception("too big");
                if (android.os.Build.VERSION.SDK_INT >= 29) {
                    android.content.ContentValues v = new android.content.ContentValues();
                    v.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, file);
                    v.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, "application/json");
                    v.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/WA备份");
                    final android.net.Uri uri = ctx.getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) throw new Exception("insert");
                    try (java.io.OutputStream os = ctx.getContentResolver().openOutputStream(uri)) { os.write(data); }
                    web.post(() -> {
                        android.widget.Toast.makeText(ctx, "已存到手机的「下载/WA备份」", android.widget.Toast.LENGTH_LONG).show();
                        try {
                            android.content.Intent i = new android.content.Intent(android.content.Intent.ACTION_SEND).setType("application/json")
                                .putExtra(android.content.Intent.EXTRA_STREAM, uri).addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            ctx.startActivity(android.content.Intent.createChooser(i, "把备份发到别处").addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK));
                        } catch (Exception ignored) {}
                    });
                } else {
                    java.io.File f = new java.io.File(ctx.getExternalFilesDir(null), file);
                    try (java.io.OutputStream os = new java.io.FileOutputStream(f)) { os.write(data); }
                    web.post(() -> android.widget.Toast.makeText(ctx, "已存到 " + f.getAbsolutePath(), android.widget.Toast.LENGTH_LONG).show());
                }
            } catch (Exception e) {
                web.post(() -> android.widget.Toast.makeText(ctx, "备份没存成功，手机存储空间够吗？", android.widget.Toast.LENGTH_LONG).show());
            }
        });
    }

    @JavascriptInterface
    public String storageGet() {
        try {
            JSONObject all = new JSONObject();
            for (Map.Entry<String, ?> e : page().getAll().entrySet()) {
                Object v = e.getValue();
                if (v instanceof String) {
                    try { all.put(e.getKey(), new JSONTokener((String) v).nextValue()); } catch (Exception ex) { all.put(e.getKey(), v); }
                }
            }
            JSONObject nat = nativeSettings(ctx);
            Iterator<String> it = nat.keys();
            while (it.hasNext()) { String k = it.next(); all.put(k, nat.get(k)); }
            return all.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    @JavascriptInterface
    public void storageSet(String json) {
        try {
            JSONObject o = new JSONObject(json);
            SharedPreferences.Editor ed = page().edit();
            Iterator<String> it = o.keys();
            while (it.hasNext()) {
                String k = it.next();
                if (isNativeKey(k)) continue;
                Object v = o.get(k);
                ed.putString(k, v == JSONObject.NULL ? "null" : (v instanceof String ? JSONObject.quote((String) v) : v.toString()));
            }
            ed.apply();
        } catch (Exception ignored) {}
    }

    /** 网页发来的请求：翻译、判断语言、语音识别、通话总结 */
    @JavascriptInterface
    public void send(final int id, final String json) {
        (json.contains("\"type\":\"rates") ? FX : AliClient.POOL).execute(() -> {
            JSONObject r = new JSONObject();
            try {
                JSONObject m = new JSONObject(json);
                String type = m.optString("type");
                switch (type) {
                    case "translate": {
                        String text = m.optString("text"), target = m.optString("target", "zh-CN");
                        String out = AliClient.translateSync(ctx, text, target, m.optJSONObject("context"));
                        r.put("ok", true).put("translated", out).put("detected", AliClient.scriptLang(text));
                        break;
                    }
                    case "detect":
                        r.put("ok", true).put("lang", AliClient.detectSync(ctx, m.optString("text")));
                        break;
                    case "ali-asr": {
                        byte[] audio = Base64.decode(m.optString("b64"), Base64.DEFAULT);
                        String[] res = AliClient.asrSync(ctx, audio, m.optString("mime", "audio/ogg"));
                        r.put("ok", true).put("text", res[0]).put("lang", res[1]);
                        break;
                    }
                    case "ali-say":
                        r = say(m);
                        break;
                    case "ali-ws-prep":
                        if (!Prefs.configured(ctx)) throw new Exception("请先在 App 设置里填写阿里云 Key 和业务空间 ID");
                        r.put("ok", true);
                        break;
                    case "reply-tips":
                        r.put("ok", true).put("tips", AiTools.replyTips(ctx, m));
                        break;
                    case "chat-summary":
                        r.put("ok", true).put("summary", AiTools.chatSummary(ctx, m));
                        break;
                    case "names":
                        r.put("ok", true).put("list", AiTools.namesZh(ctx, m.optJSONArray("list")));
                        break;
                    case "call-summary":
                        r.put("ok", true).put("summary", summarizeCall(m.optString("id")));
                        break;
                    case "rates": {
                        JSONObject rt = Rates.get(ctx);
                        r.put("ok", true).put("rates", rt.getJSONObject("rates")).put("unix", rt.optLong("unix"));
                        if (rt.has("bank")) r.put("bank", rt.getJSONObject("bank"));
                        break;
                    }
                    case "rates-low":
                        r = Rates.low(ctx);
                        break;
                    case "dg-file":
                        throw new Exception("手机版不用 Deepgram");
                    default:
                        throw new Exception("手机版不支持：" + type);
                }
            } catch (Exception e) {
                try { r = new JSONObject().put("ok", false).put("error", e.getMessage() == null ? e.toString() : e.getMessage()); } catch (Exception ignored) {}
            }
            final String out = r.toString();
            AliClient.MAIN.post(() -> js("window.__watReply && window.__watReply(" + id + "," + JSONObject.quote(out) + ")"));
        });
    }

    /** 打电话时同传没翻出来的一句，换一条路：听写 → 翻译 → 念出来（和电脑版 background.js 的 aliSay 一样） */
    private JSONObject say(JSONObject m) throws Exception {
        boolean mine = "mine".equals(m.optString("kind"));
        String to = mine ? m.optString("lang", "en") : "zh", voice = m.optString("voice");
        String src = AliClient.asrSync(ctx, Base64.decode(m.optString("b64"), Base64.DEFAULT), "audio/wav", mine ? "zh" : "", 8000)[0].trim();
        JSONObject r = new JSONObject().put("ok", true);
        if (!src.matches("(?s).*[\\p{L}\\p{N}].*") || src.matches("[嗯啊呃哦喔唔哎诶欸哼\\p{P}\\s]+")) return r.put("src", "").put("trans", "");
        if (!mine && AliClient.allChinese(src)) return r.put("src", src).put("trans", src).put("same", true);
        String trans = AliClient.translateSync(ctx, src, "zh".equals(to) ? "zh-CN" : to);
        r.put("src", src).put("trans", trans);
        String type = AliTts.langType(to);
        if (type == null) return r;
        try {
            AliTts.Pcm p = AliTts.synth(ctx, trans.length() > 580 ? trans.substring(0, 580) : trans, type, voice.matches("Ethan|Andre|Aiden|Harvey"));
            r.put("b64", Base64.encodeToString(p.data, Base64.NO_WRAP)).put("rate", p.rate);
        } catch (Exception e) {
            String why = String.valueOf(e.getMessage());
            r.put("error", why).put("voiceOff", why.matches("(?s).*（40[134]）.*"));
        }
        return r;
    }

    // ---------------- 单证后台、提醒设置 ----------------

    @JavascriptInterface
    public void openDocs() {
        android.content.Intent i = new android.content.Intent(ctx, DocsActivity.class);
        i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(i);
    }

    /** 网页只需要知道“填过没有”，网址本身不交给网页 */
    @JavascriptInterface
    public String docsUrl() { return DocsActivity.url(ctx).isEmpty() ? "" : "1"; }

    /** 新消息提醒现在行不行：ok 正常；off 自己关了；perm 没允许通知；bat 没允许后台运行；bg 手机会在后台把 App 停掉 */
    @JavascriptInterface
    public String notifyState() { return NotifyState.of(ctx); }

    /** 手机最上面（时间、电量）和最下面那两条的颜色 */
    @JavascriptInterface
    public void barColor(final String top, final String bottom, final boolean dark) {
        web.post(() -> {
            if (!(web.getContext() instanceof android.app.Activity)) return;
            try {
                android.view.Window w = ((android.app.Activity) web.getContext()).getWindow();
                w.setStatusBarColor(android.graphics.Color.parseColor(top));
                w.setNavigationBarColor(android.graphics.Color.parseColor(bottom));
                int f = android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                w.getDecorView().setSystemUiVisibility(dark ? 0 : f);
            } catch (Exception ignored) {}
        });
    }

    /** 刚才在后台被手机暂停了几分钟（只说一次） */
    @JavascriptInterface
    public int justPaused() { return BgHealth.justPaused(ctx); }

    /** 打开设置里的某一页：ali 阿里云账号，call 通话同传，proxy 静态 IP，notify 提醒 */
    @JavascriptInterface
    public void openPage(String name) {
        android.content.Intent i = new android.content.Intent(ctx, SettingsActivity.class).putExtra("only", name);
        i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(i);
    }

    @JavascriptInterface
    public void openNotifySettings() {
        android.content.Intent i = new android.content.Intent(ctx, SettingsActivity.class).putExtra("only", "notify");
        i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(i);
    }

    // ---------------- 通话同传的连接（网页 ↔ App ↔ 阿里云） ----------------

    @JavascriptInterface
    public void portOpen(final int pid, String name) {
        AliClient.MAIN.post(() -> {
            if (!"ali-ws".equals(name)) { js("window.__watPortClosed && window.__watPortClosed(" + pid + ")"); return; }
            AliWs ws = new AliWs(ctx, new AliWs.Sink() {
                @Override public void send(JSONObject msg) {
                    String s = msg.toString();
                    AliClient.MAIN.post(() -> js("window.__watPortMsg && window.__watPortMsg(" + pid + "," + JSONObject.quote(s) + ")"));
                }
                @Override public void closed() {
                    AliClient.MAIN.post(() -> { ports.remove(pid); js("window.__watPortClosed && window.__watPortClosed(" + pid + ")"); });
                }
            });
            ports.put(pid, ws);
        });
    }

    @JavascriptInterface
    public void portPost(final int pid, final String json) {
        AliClient.MAIN.post(() -> {
            AliWs ws = ports.get(pid);
            if (ws == null) return;
            try { ws.onPageMessage(new JSONObject(json)); } catch (Exception ignored) {}
        });
    }

    @JavascriptInterface
    public void portClose(final int pid) {
        AliClient.MAIN.post(() -> {
            AliWs ws = ports.remove(pid);
            if (ws != null) ws.pageGone();
        });
    }

    void closeAll() {
        for (AliWs ws : ports.values()) ws.pageGone();
        ports.clear();
    }

    /** App 设置页改了设置后，通知网页 */
    void notifySettingsChanged() {
        try {
            JSONObject nat = nativeSettings(ctx);
            JSONObject ch = new JSONObject();
            Iterator<String> it = nat.keys();
            while (it.hasNext()) { String k = it.next(); ch.put(k, new JSONObject().put("newValue", nat.get(k))); }
            js("window.__watStorageChanged && window.__watStorageChanged(" + JSONObject.quote(ch.toString()) + ")");
        } catch (Exception ignored) {}
    }

    private void webPost(String code) {
        web.post(() -> js(code));
    }

    private void js(String code) {
        try { web.evaluateJavascript(code, null); } catch (Exception ignored) {}
    }

    // ---------------- 通话总结（和电脑版一样：qwen-plus 写中文要点） ----------------

    private JSONObject summarizeCall(String id) throws Exception { return summarizeCall(ctx, id); }

    @JavascriptInterface
    public void copy(String text) {
        web.post(() -> {
            try {
                android.content.ClipboardManager cm = (android.content.ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
                cm.setPrimaryClip(android.content.ClipData.newPlainText("WA翻译助手", text));
            } catch (Exception ignored) {}
        });
    }

    /** 通话总结（通话同传挂断后在后台也会调用） */
    static JSONObject summarizeCall(Context ctx, String id) throws Exception {
        SharedPreferences pg = ctx.getSharedPreferences("watpage", Context.MODE_PRIVATE);
        String raw = pg.getString("callLogs", "[]");
        JSONArray list = new JSONArray(raw);
        JSONObject rec = null;
        int idx = -1;
        for (int i = 0; i < list.length(); i++) {
            JSONObject x = list.optJSONObject(i);
            if (x != null && id.equals(x.optString("id"))) { rec = x; idx = i; break; }
        }
        if (rec == null) throw new Exception("找不到这次通话记录");
        StringBuilder sb = new StringBuilder();
        JSONArray lines = rec.optJSONArray("lines");
        if (lines != null) {
            for (int i = 0; i < lines.length(); i++) {
                JSONObject l = lines.optJSONObject(i);
                if (l == null || (l.optString("src") + l.optString("trans")).isEmpty()) continue;
                if ("mine".equals(l.optString("kind"))) sb.append("我（中文）：").append(l.optString("src")).append("\n  →译给客户：").append(l.optString("trans")).append("\n");
                else sb.append("客户：").append(l.optString("src")).append("\n  →中文：").append(l.optString("trans")).append("\n");
            }
        }
        String transcript = sb.length() > 24000 ? sb.substring(sb.length() - 24000) : sb.toString();
        String sys = "你是外贸业务助理。下面是一次 WhatsApp 语音通话的双语记录：“我”是中国卖家，“客户”是外国买家；语音识别可能有错字，请按意思理解。只输出一个 JSON 对象，不要别的文字，字段都用简体中文：{\"need\":\"客户要什么（产品、规格、颜色、款式等）\",\"qty\":\"数量\",\"price\":\"谈到的价格（双方的报价都写上，带币种）\",\"todo\":\"我接下来要做的事\",\"other\":\"其他重要信息（交期、付款、运输等）\"}。没提到的写“未提到”。";
        String out = AliClient.chatText(ctx, "qwen-plus", sys, (rec.optString("country").isEmpty() ? "" : "客户国家：" + rec.optString("country") + "\n") + transcript);
        JSONObject summary;
        try { summary = new JSONObject(out.replaceAll("^```(?:json)?\\s*|\\s*```$", "")); }
        catch (Exception e) { summary = new JSONObject().put("other", out); }
        rec.put("summary", summary).put("summaryAt", System.currentTimeMillis()).put("summaryError", "");
        // 总结期间可能又存了新记录：重新读一遍再写回
        JSONArray now = new JSONArray(pg.getString("callLogs", "[]"));
        for (int i = 0; i < now.length(); i++) {
            JSONObject x = now.optJSONObject(i);
            if (x != null && id.equals(x.optString("id"))) { now.put(i, rec); break; }
        }
        pg.edit().putString("callLogs", now.toString()).apply();
        return summary;
    }

    /** 小工具：解析 JSON 值 */
    private static final class JSONTokener extends org.json.JSONTokener {
        JSONTokener(String s) { super(s); }
    }
}
