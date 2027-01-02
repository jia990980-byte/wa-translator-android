package com.wat.translator;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

/**
 * 一路通话同传连接（和电脑版扩展的 offscreen.js 做的事一样）：
 * 网页发来 start / audio / stop，这里连阿里云 qwen3.8-livetranslate-flash-realtime，
 * 把阶段、译音、字幕、错误发回网页。Key 只在这里用。
 */
final class AliWs {
    interface Sink {
        void send(JSONObject msg);
        void closed();
    }

    private static final OkHttpClient HTTP = new OkHttpClient.Builder()
        .pingInterval(20, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build();

    private final Context ctx;
    private final Sink sink;
    private final Handler h = new Handler(Looper.getMainLooper());
    private WebSocket sock;
    private boolean closed, live, opened, finishing;
    private final List<String[]> attempts = new ArrayList<>(); // {写法, 是否克隆}
    private int attempt = -1;
    private String lang = "en", voice = "Tina";
    private boolean textOnly;
    private Runnable cfgTimer, openTimer;

    AliWs(Context c, Sink s) {
        ctx = c;
        sink = s;
    }

    private void toPage(JSONObject o) {
        if (!closed || o.optString("t").equals("closed")) sink.send(o);
    }

    private void toPage(String t, String key, Object val) {
        try {
            JSONObject o = new JSONObject().put("t", t);
            if (key != null) o.put(key, val);
            toPage(o);
        } catch (Exception ignored) {}
    }

    private void sendWs(JSONObject o) {
        try {
            if (sock != null) {
                o.put("event_id", "event_" + System.currentTimeMillis() + "_" + (int) (Math.random() * 1e6));
                sock.send(o.toString());
            }
        } catch (Exception ignored) {}
    }

    void onPageMessage(JSONObject m) {
        String t = m.optString("t");
        if ("start".equals(t)) start(m);
        else if ("audio".equals(t)) {
            if (live) {
                try { sendWs(new JSONObject().put("type", "input_audio_buffer.append").put("audio", m.optString("b64"))); } catch (Exception ignored) {}
            }
        } else if ("stop".equals(t)) {
            finishing = true;
            if (live) {
                try { sendWs(new JSONObject().put("type", "session.finish")); } catch (Exception ignored) {}
                h.postDelayed(this::close, m.optInt("wait", 4000)); // 只翻一段的，等它翻完
            } else close();
        }
    }

    /** 网页那边关掉了（离开页面、挂断） */
    void pageGone() {
        if (closed) return;
        finishing = true;
        if (live) {
            try { sendWs(new JSONObject().put("type", "session.finish")); } catch (Exception ignored) {}
            h.postDelayed(this::close, 1500);
        } else close();
    }

    private void close() {
        if (closed) return;
        closed = true;
        if (cfgTimer != null) h.removeCallbacks(cfgTimer);
        if (openTimer != null) h.removeCallbacks(openTimer);
        try { if (sock != null) sock.close(1000, "bye"); } catch (Exception ignored) {}
        sink.closed();
    }

    private void start(JSONObject m) {
        if (!Prefs.configured(ctx)) { toPage("error", "error", "请先在 App 设置里填写阿里云 Key 和业务空间 ID"); return; }
        lang = m.optString("lang", "en");
        voice = m.optString("voice", "Tina");
        textOnly = m.optBoolean("textOnly", false);
        String style = m.optString("style", "nested");
        String[] styles = "flat".equals(style) ? new String[] { "flat", "nested" } : new String[] { "nested", "flat" };
        // {写法, 是否克隆, 是否只要文字}；只要文字不被接受时，退回文字+语音（语音丢掉不放）
        if (textOnly) for (String s : styles) attempts.add(new String[] { s, "0", "1" });
        if ("clone".equals(voice) && !textOnly) for (String s : styles) attempts.add(new String[] { s, "1", "0" });
        for (String s : styles) attempts.add(new String[] { s, "0", "0" });

        String model = Prefs.sp(ctx).getString("aliModel", "qwen3.8-livetranslate-flash-realtime");
        if (!model.matches("qwen[a-z0-9.\\-]*livetranslate[a-z0-9.\\-]*")) model = "qwen3.8-livetranslate-flash-realtime";
        toPage("stage", "text", "连接阿里云");
        connect(AliNet.hosts(ctx), "/api-ws/v1/realtime?model=" + model, 0);
    }

    private int gen; // 换地址以后，旧连接的回调不再理会

    /** 连第 i 个地址；连不上就换下一个 */
    private void connect(String[] hosts, String query, int i) {
        final int g = ++gen;
        final boolean more = i + 1 < hosts.length;
        final Runnable next = () -> {
            if (openTimer != null) h.removeCallbacks(openTimer);
            toPage("stage", "text", "换备用地址连接阿里云");
            connect(hosts, query, i + 1);
        };
        Request req = new Request.Builder().url("wss://" + hosts[i] + query).header("Authorization", "Bearer " + Prefs.aliKey(ctx)).build();
        openTimer = () -> {
            if (g != gen || opened || closed) return;
            if (more) {
                if (sock != null) sock.cancel();
                next.run();
            } else {
                toPage("error", "error", "阿里云没有接受新连接（网络慢，或同时连接数已满，稍后会自动重试）");
                close();
            }
        };
        h.postDelayed(openTimer, more ? 7000 : 12000);
        sock = HTTP.newWebSocket(req, new WebSocketListener() {
            @Override public void onOpen(WebSocket ws, Response r) {
                h.post(() -> {
                    if (g != gen || closed) return;
                    opened = true;
                    h.removeCallbacks(openTimer);
                    AliNet.good(ctx, hosts[i]);
                    toPage("stage", "text", "已连上，等 session.created");
                });
            }
            @Override public void onMessage(WebSocket ws, String text) {
                h.post(() -> { if (g == gen) onAliEvent(text); });
            }
            @Override public void onClosing(WebSocket ws, int code, String reason) {
                ws.close(1000, null);
            }
            @Override public void onClosed(WebSocket ws, int code, String reason) {
                h.post(() -> {
                    if (g != gen) return;
                    if (!closed && !finishing) {
                        if (!opened && more) { next.run(); return; }
                        toPage("error", "error", opened ? "和阿里云的连接断了（" + code + (reason == null || reason.isEmpty() ? "" : " " + reason) + "）" : "阿里云拒绝连接（" + code + "），请检查 Key 和业务空间 ID");
                    }
                    close();
                });
            }
            @Override public void onFailure(WebSocket ws, Throwable t, Response r) {
                h.post(() -> {
                    if (g != gen) return;
                    if (!closed && !finishing) {
                        if (!opened && more) { next.run(); return; }
                        int code = r == null ? 0 : r.code();
                        toPage("error", "error", code == 401 || code == 403 ? "阿里云不让连（" + code + "）：看看账户有没有欠费、Key 对不对、同传模型开通没有" : (opened ? "和阿里云的连接断了" : "连不上阿里云（" + (code == 0 ? "网络" : String.valueOf(code)) + "）"));
                    }
                    close();
                });
            }
        });
    }

    private JSONObject sessionBody(String style, boolean clone, boolean textOnly) throws Exception {
        String v = clone ? "default" : ("clone".equals(voice) || voice.isEmpty() ? "Tina" : voice);
        JSONObject s = new JSONObject();
        s.put("output_modalities", textOnly ? new org.json.JSONArray().put("text") : new org.json.JSONArray().put("text").put("audio"));
        s.put("translation", new JSONObject().put("language", lang));
        if ("flat".equals(style)) s.put("voice", v);
        else s.put("audio", new JSONObject()
            .put("input", new JSONObject().put("format", new JSONObject().put("type", "pcm").put("sample_rate", 16000)))
            .put("output", new JSONObject().put("voice", v)));
        if (clone) {
            s.put("enable_voice_clone", true);
            s.put("voice_clone_options", new JSONObject().put("frequency", "once"));
        }
        return s;
    }

    private boolean nextConfig() {
        if (cfgTimer != null) h.removeCallbacks(cfgTimer);
        attempt++;
        if (attempt >= attempts.size()) return false;
        String[] a = attempts.get(attempt);
        if (attempt > 0 && "1".equals(attempts.get(0)[1]) && "0".equals(a[1]) && !"1".equals(attempts.get(0)[2])) toPage("note", "text", "原声克隆不可用，改用默认音色 Tina");
        try { sendWs(new JSONObject().put("type", "session.update").put("session", sessionBody(a[0], "1".equals(a[1]), a.length > 2 && "1".equals(a[2])))); } catch (Exception ignored) {}
        toPage("stage", "text", "已发送配置（写法 " + (attempt + 1) + "/" + attempts.size() + "），等 session.updated");
        cfgTimer = () -> {
            if (!live && !closed && !nextConfig()) { toPage("error", "error", "阿里云不接受配置"); close(); }
        };
        h.postDelayed(cfgTimer, 6000);
        return true;
    }

    private void onAliEvent(String text) {
        if (closed) return;
        JSONObject ev;
        try { ev = new JSONObject(text); } catch (Exception e) { return; }
        String t = ev.optString("type");
        try {
            if ("response.audio.delta".equals(t)) {
                toPage(new JSONObject().put("t", "audio").put("b64", ev.optString("delta")));
                return;
            }
            if ("response.audio.done".equals(t) || "response.done".equals(t)) toPage(new JSONObject().put("t", "adone")); // 这一句的声音到齐了
            if ("session.created".equals(t)) {
                if (attempt < 0) nextConfig();
            } else if ("session.updated".equals(t)) {
                if (!live) {
                    live = true;
                    if (cfgTimer != null) h.removeCallbacks(cfgTimer);
                    String[] a = attempts.get(Math.max(0, attempt));
                    toPage(new JSONObject().put("t", "live").put("style", a[0]));
                }
            } else if ("error".equals(t)) {
                JSONObject er = ev.optJSONObject("error");
                String msg = er == null ? "阿里云返回错误" : (er.optString("code", "") + "：" + er.optString("message", "")).replaceAll("^：|：$", "");
                if (!live && attempt >= 0 && nextConfig()) return;
                String why = AliClient.why(0, er);
                // 已经在同传了：小错误不断开，真断了连接会自己关；到时长、额度这类才断（和电脑版一样）
                if (live && why.isEmpty() && !msg.matches("(?is).*(internal|expired|timeout|quota|limit|arrear|denied|unauthor).*")) return;
                toPage("error", "error", why.isEmpty() ? msg : why);
                return;
            } else if ("session.finished".equals(t)) {
                close();
                return;
            }
            if (t.contains("transcription") || t.contains("transcript") || t.startsWith("response.text") || t.endsWith("item.created")) {
                toPage(new JSONObject().put("t", "ev").put("ev", ev));
            }
        } catch (Exception ignored) {}
    }
}
