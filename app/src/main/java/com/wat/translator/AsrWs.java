package com.wat.translator;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

/**
 * 阿里云实时语音识别（qwen3-asr-flash-realtime，约 1.2 元/小时）：
 * 一路连接听全部声音，服务端自动断句，每句告诉我们是什么语言。
 */
final class AsrWs {
    interface Listener {
        void onLive();
        void onSpeechStart();
        /** 句子进行中：text = 已确定的部分 + 草稿 */
        void onPartial(String text, String lang);
        void onFinal(String text, String lang);
        void onError(String msg);
        void onClosed();
    }

    private static final OkHttpClient HTTP = new OkHttpClient.Builder()
        .pingInterval(20, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build();

    private final Handler h = new Handler(Looper.getMainLooper());
    private final Listener l;
    private WebSocket sock;
    private boolean live, closed, finishing;

    private final Context ctx;
    private boolean opened;
    private int gen; // 换地址以后，旧连接的回调不再理会
    private Runnable openTimer;

    AsrWs(Context c, Listener l) {
        this.ctx = c.getApplicationContext();
        this.l = l;
        String model = Prefs.sp(c).getString("asrModel", "qwen3-asr-flash-realtime");
        connect(AliNet.hosts(ctx), "/api-ws/v1/realtime?model=" + model, 0);
    }

    /** 连第 i 个地址；连不上就换下一个 */
    private void connect(String[] hosts, String query, int i) {
        final int g = ++gen;
        final boolean more = i + 1 < hosts.length;
        final Runnable next = () -> {
            if (openTimer != null) h.removeCallbacks(openTimer);
            connect(hosts, query, i + 1);
        };
        Request req = new Request.Builder().url("wss://" + hosts[i] + query).header("Authorization", "Bearer " + Prefs.aliKey(ctx)).build();
        openTimer = () -> {
            if (g != gen || opened || closed) return;
            if (sock != null) sock.cancel();
            if (more) next.run();
            else {
                l.onError("连不上阿里云语音识别（超时）");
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
                });
            }
            @Override public void onMessage(WebSocket ws, String text) { h.post(() -> { if (g == gen) onEvent(text); }); }
            @Override public void onClosing(WebSocket ws, int code, String reason) { ws.close(1000, null); }
            @Override public void onClosed(WebSocket ws, int code, String reason) {
                h.post(() -> {
                    if (g != gen) return;
                    if (!closed && !finishing) {
                        if (!opened && more) { next.run(); return; }
                        l.onError("语音识别连接断了（" + code + "）");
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
                        l.onError(code == 401 || code == 403 ? "阿里云 Key 无效或语音识别没开通（" + code + "）" : "连不上阿里云语音识别（" + (code == 0 ? "网络" : String.valueOf(code)) + "）");
                    }
                    close();
                });
            }
        });
    }

    private void send(JSONObject o) {
        try {
            o.put("event_id", "event_" + System.currentTimeMillis() + "_" + (int) (Math.random() * 1e6));
            if (sock != null) sock.send(o.toString());
        } catch (Exception ignored) {}
    }

    boolean live() { return live && !closed; }

    void audio(String b64) {
        if (!live || closed) return;
        try { send(new JSONObject().put("type", "input_audio_buffer.append").put("audio", b64)); } catch (Exception ignored) {}
    }

    void finish() {
        if (closed) return;
        finishing = true;
        if (live) {
            try { send(new JSONObject().put("type", "session.finish")); } catch (Exception ignored) {}
            h.postDelayed(this::close, 1500);
        } else close();
    }

    private void close() {
        if (closed) return;
        closed = true;
        if (openTimer != null) h.removeCallbacks(openTimer);
        try { if (sock != null) sock.close(1000, "bye"); } catch (Exception ignored) {}
        l.onClosed();
    }

    private void onEvent(String text) {
        if (closed) return;
        JSONObject ev;
        try { ev = new JSONObject(text); } catch (Exception e) { return; }
        String t = ev.optString("type");
        try {
            switch (t) {
                case "session.created":
                    // 不指定语言 = 自动判断；服务端断句（静音 0.5 秒算一句结束）
                    send(new JSONObject().put("type", "session.update").put("session", new JSONObject()
                        .put("input_audio_format", "pcm")
                        .put("sample_rate", 16000)
                        .put("turn_detection", new JSONObject().put("type", "server_vad").put("threshold", 0.0).put("silence_duration_ms", 500))));
                    break;
                case "session.updated":
                    if (!live) { live = true; l.onLive(); }
                    break;
                case "input_audio_buffer.speech_started":
                    l.onSpeechStart();
                    break;
                case "conversation.item.input_audio_transcription.text":
                    l.onPartial(ev.optString("text", "") + ev.optString("stash", ""), ev.optString("language", ""));
                    break;
                case "conversation.item.input_audio_transcription.completed":
                    l.onFinal(ev.optString("transcript", ""), ev.optString("language", ""));
                    break;
                case "error": {
                    JSONObject er = ev.optJSONObject("error");
                    l.onError(er == null ? "语音识别出错" : (er.optString("code", "") + " " + er.optString("message", "")).trim());
                    break;
                }
                case "session.finished":
                    close();
                    break;
            }
        } catch (Exception ignored) {}
    }
}
