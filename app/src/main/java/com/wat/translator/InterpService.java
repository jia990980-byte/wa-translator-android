package com.wat.translator;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioTrack;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Base64;

import org.json.JSONObject;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * 官方 WhatsApp 通话的同传（前台录音服务），直接对话，不用按按钮。省钱的做法：
 *  1. 实时语音识别（约 1.2 元/小时）听全部声音，自动断句，每句认出是中文还是外语
 *  2. 外语（客户）→ 文字翻译成中文，显示在悬浮窗（可选念出来）
 *  3. 中文（你）→ 文字翻译成客户的语言 → 语音合成念给客户听（约 0.8 元/万字）
 *     语音合成不会的语言（阿拉伯语等）：只把你这句的声音送去同传模型翻译+念（只按你说话的时间计费）
 *  通话期间 WhatsApp 一直静音（客户听不到你的中文原声），只有念译文时才打开。
 */
public class InterpService extends Service {
    static final String CH = "interp";
    static volatile InterpService instance;

    interface Ui {
        void onSub(String who, String part, String text, boolean fin);
        void onState(String text, boolean error);
        void onSpeaking(boolean speaking);
    }
    static volatile Ui ui;

    private final Handler h = new Handler(Looper.getMainLooper());
    private final ExecutorService speaker = Executors.newSingleThreadExecutor();
    private final AtomicInteger speakJobs = new AtomicInteger();
    private AudioRecord rec;
    private volatile boolean running;
    private volatile boolean playing;
    private volatile long lastPlayEnd;
    private AudioTrack track;
    private int trackRate;
    private String lang = "en";

    private AsrWs asr;
    private boolean asrLive;

    // 这一句话
    private Boolean uttChinese;
    private final ArrayDeque<String> preroll = new ArrayDeque<>();   // 开口前 0.4 秒
    private final List<String> uttAudio = new ArrayList<>();          // 这句的声音（给同传模型用）
    private boolean inUtt, ltStreaming;

    // 语音合成不会的语言：同传模型（只送你说话的声音）
    private AliWs lt;
    private boolean ltLive;
    private final List<String> ltQueue = new ArrayList<>();
    private final StringBuilder ltTrans = new StringBuilder();

    // 这通电话的双语记录（挂断后存进「通话记录」，再让 AI 总结）
    private final org.json.JSONArray lines = new org.json.JSONArray();
    private long callStart;
    private JSONObject lastCust, lastMine;

    private JSONObject addLine(String kind, String src) {
        try {
            JSONObject l = new JSONObject().put("t", System.currentTimeMillis()).put("kind", kind).put("src", src).put("trans", "");
            lines.put(l);
            if ("mine".equals(kind)) lastMine = l; else lastCust = l;
            return l;
        } catch (Exception e) { return null; }
    }

    private static void setTrans(JSONObject l, String t) {
        if (l == null || t == null) return;
        try { l.put("trans", t); } catch (Exception ignored) {}
    }

    private void saveRecord() {
        if (lines.length() == 0) return;
        final Context c = getApplicationContext();
        try {
            String digits = InterpA11y.callerDigits;
            String cc = Langs.countryCode(digits == null ? "" : digits);
            String country = cc.isEmpty() ? "" : Langs.COUNTRY_NAME.containsKey(cc) ? Langs.COUNTRY_NAME.get(cc) : "";
            final String id = "c" + callStart;
            JSONObject rec = new JSONObject()
                .put("id", id)
                .put("name", InterpA11y.callerName == null ? "" : InterpA11y.callerName)
                .put("pn", digits == null ? "" : digits)
                .put("country", country)
                .put("start", callStart)
                .put("end", System.currentTimeMillis())
                .put("lines", lines);
            android.content.SharedPreferences pg = c.getSharedPreferences("watpage", MODE_PRIVATE);
            org.json.JSONArray old = new org.json.JSONArray(pg.getString("callLogs", "[]"));
            org.json.JSONArray now = new org.json.JSONArray().put(rec);
            for (int i = 0; i < old.length() && now.length() < 100; i++) now.put(old.get(i));
            pg.edit().putString("callLogs", now.toString()).apply();
            if (!Prefs.sp(c).getBoolean("callLog", true)) return;
            AliClient.POOL.execute(() -> {
                String msg;
                try {
                    JSONObject sum = Bridge.summarizeCall(c, id);
                    String need = sum.optString("need", ""), qty = sum.optString("qty", ""), price = sum.optString("price", ""), todo = sum.optString("todo", "");
                    msg = (need.isEmpty() ? "" : "客户要：" + need + "\n") + (qty.isEmpty() ? "" : "数量：" + qty + "\n") + (price.isEmpty() ? "" : "价格：" + price + "\n") + (todo.isEmpty() ? "" : "要做的：" + todo);
                } catch (Exception e) {
                    msg = "总结没生成（" + e.getMessage() + "），可以在通话记录里点「重新总结」";
                }
                notifySummary(c, msg.trim());
            });
        } catch (Exception ignored) {}
    }

    private static void notifySummary(Context c, String text) {
        NotificationManager nm = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
        MsgNotify.channel(c);
        PendingIntent pi = PendingIntent.getActivity(c, 3, new Intent(c, CallsActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, MsgNotify.CH) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_stat).setColor(0xFF2B6CF0)
            .setContentTitle("通话总结已生成")
            .setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text))
            .setAutoCancel(true)
            .setContentIntent(pi);
        try { nm.notify(9, b.build()); } catch (Exception ignored) {}
    }

    static boolean running() { return instance != null && instance.running; }

    static void start(Context c, String lang) {
        Intent i = new Intent(c, InterpService.class).putExtra("lang", lang);
        if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
    }

    static void stop(Context c) { c.stopService(new Intent(c, InterpService.class)); }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent i, int flags, int startId) {
        startFg();
        if (i != null && "stop".equals(i.getAction())) { stopSelf(); return START_NOT_STICKY; }
        String l = i == null ? null : i.getStringExtra("lang");
        if (l != null && !l.isEmpty()) setLang(l);
        if (!running) begin();
        return START_NOT_STICKY;
    }

    private void startFg() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CH) == null) {
            NotificationChannel ch = new NotificationChannel(CH, "通话同传", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        PendingIntent pi = PendingIntent.getService(this, 1, new Intent(this, InterpService.class).setAction("stop"), PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CH) : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_stat).setColor(0xFF2B6CF0)
            .setContentTitle("通话同传进行中")
            .setContentText("挂断电话会自动停止")
            .setOngoing(true)
            .addAction(new Notification.Action.Builder(null, "停止同传", pi).build());
        Notification n = b.build();
        if (Build.VERSION.SDK_INT >= 30) startForeground(7, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        else startForeground(7, n);
    }

    void setLang(String l) {
        String base = (l.contains("-") ? l.substring(0, l.indexOf('-')) : l).toLowerCase();
        // 每次都记下来：上一通是阿拉伯语、这一通选英语时，以前会漏记，客户听到的还是阿拉伯语
        Prefs.sp(this).edit().putString("interpLang", base).apply();
        if (base.equals(lang)) return;
        lang = base;
        closeLt();
    }

    String lang() { return lang; }

    void setSpeakCust(boolean on) {
        Prefs.sp(this).edit().putBoolean("interpSpeakCust", on).apply();
    }

    private void state(String t, boolean err) {
        Ui u = ui;
        if (u != null) h.post(() -> u.onState(t, err));
    }

    private void sub(String who, String part, String text, boolean fin) {
        Ui u = ui;
        if (u != null) h.post(() -> u.onSub(who, part, text, fin));
    }

    private void begin() {
        instance = this;
        if (!Prefs.configured(this)) { state("请先在 App 的「翻译设置」里填写阿里云 Key", true); stopSelf(); return; }
        lang = Prefs.sp(this).getString("interpLang", lang);
        int sr = 16000;
        int min = AudioRecord.getMinBufferSize(sr, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        try {
            // VOICE_RECOGNITION：不做通话那种降噪，免提时更容易收到客户的声音
            rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, sr, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, sr / 5 * 2));
            rec.startRecording();
        } catch (Exception e) {
            state("打不开麦克风：" + e.getMessage(), true);
            stopSelf();
            return;
        }
        running = true;
        callStart = System.currentTimeMillis();
        openAsr();
        new Thread(this::readLoop, "interp-mic").start();
        state("连接阿里云…", false);
        waMute(true);
    }

    // ---------- 语音识别 ----------
    private void openAsr() {
        final AsrWs[] me = new AsrWs[1];
        me[0] = new AsrWs(this, new AsrWs.Listener() {
            @Override public void onLive() { if (asr == me[0]) { asrLive = true; state("直接说话就行：客户的话翻成中文，你的中文翻给客户", false); } }
            @Override public void onSpeechStart() { if (asr == me[0]) speechStart(); }
            @Override public void onPartial(String text, String l) { if (asr == me[0]) partial(text, l); }
            @Override public void onFinal(String text, String l) { if (asr == me[0]) fin(text, l); }
            @Override public void onError(String msg) { if (asr == me[0]) state(msg, true); }
            @Override public void onClosed() {
                if (asr != me[0]) return;
                asr = null; asrLive = false;
                // 断了：还在通话就自动重连
                h.postDelayed(() -> { if (running && asr == null) openAsr(); }, 1500);
            }
        });
        asr = me[0];
    }

    private static boolean isChinese(String text, String l) {
        if (l != null && !l.isEmpty()) return l.toLowerCase().startsWith("zh") || l.equalsIgnoreCase("yue");
        String t = text == null ? "" : text.replaceAll("[\\s\\p{P}\\d]", "");
        if (t.isEmpty()) return false;
        int cjk = 0;
        for (int i = 0; i < t.length(); i++) if (Character.UnicodeScript.of(t.codePointAt(i)) == Character.UnicodeScript.HAN) cjk++;
        return cjk * 2 >= t.length();
    }

    private boolean needLt() { return AliTts.langType(lang) == null; }

    private void speechStart() {
        inUtt = true;
        uttChinese = null;
        ltStreaming = false;
        uttAudio.clear();
        uttAudio.addAll(preroll);
    }

    private void partial(String text, String l) {
        if (text == null || text.trim().isEmpty()) return;
        if (uttChinese == null && (l != null && !l.isEmpty() || text.replaceAll("\\s", "").length() >= 2)) uttChinese = isChinese(text, l);
        if (uttChinese == null) return;
        sub(uttChinese ? "mine" : "cust", "src", text, false);
        // 你说的中文、客户的语言语音合成不会：边说边把声音送去同传模型
        if (uttChinese && needLt() && !ltStreaming) {
            ltStreaming = true;
            for (String a : uttAudio) ltSend(a);
        }
    }

    private void fin(String text, String l) {
        inUtt = false;
        boolean zh = uttChinese != null ? uttChinese : isChinese(text, l);
        uttChinese = null;
        String t = text == null ? "" : text.trim();
        boolean stream = ltStreaming;
        ltStreaming = false;
        List<String> audio = new ArrayList<>(uttAudio);
        uttAudio.clear();
        if (t.replaceAll("[\\s\\p{P}]", "").isEmpty()) return;
        String who = zh ? "mine" : "cust";
        sub(who, "src", t, true);
        final JSONObject line = addLine(who, t);
        if (!zh) {
            // 客户的话 → 中文
            AliClient.translate(this, t, "zh-CN", (r, err) -> {
                sub("cust", "trans", r != null ? r : "（翻译失败：" + err + "）", true);
                setTrans(line, r);
                if (r != null && Prefs.sp(this).getBoolean("interpSpeakCust", false)) speak(r, "Chinese", false);
            });
        } else if (!needLt()) {
            // 你的中文 → 客户的语言 → 念给客户听
            final String target = lang;
            AliClient.translate(this, t, target, (r, err) -> {
                sub("mine", "trans", r != null ? r : "（翻译失败：" + err + "）", true);
                setTrans(line, r);
                if (r != null) speak(r, AliTts.langType(target), true);
            });
        } else {
            // 阿拉伯语等：这句的声音送同传模型（没边说边送的话现在补送），再补一点静音让它断句
            if (!stream) for (String a : audio) ltSend(a);
            byte[] zero = new byte[3200];
            String z = Base64.encodeToString(zero, Base64.NO_WRAP);
            for (int i = 0; i < 8; i++) ltSend(z);
        }
    }

    // ---------- 同传模型（只在语音合成不会客户语言时用） ----------
    private void ltSend(String b64) {
        if (lt == null) openLt();
        if (ltLive) { try { lt.onPageMessage(new JSONObject().put("t", "audio").put("b64", b64)); } catch (Exception ignored) {} }
        else if (ltQueue.size() < 400) ltQueue.add(b64);
    }

    private void openLt() {
        String voice = Prefs.sp(this).getString("aliVoice", "Tina");
        if ("clone".equals(voice)) voice = "Tina";
        final AliWs[] me = new AliWs[1];
        me[0] = new AliWs(this, new AliWs.Sink() {
            @Override public void send(JSONObject m) { if (lt == me[0]) onLt(m); }
            @Override public void closed() { if (lt == me[0]) { lt = null; ltLive = false; ltQueue.clear(); } }
        });
        lt = me[0];
        ltLive = false;
        try { me[0].onPageMessage(new JSONObject().put("t", "start").put("lang", lang).put("voice", voice)); } catch (Exception ignored) {}
    }

    private void closeLt() {
        AliWs w = lt;
        lt = null; ltLive = false; ltQueue.clear();
        if (w != null) w.pageGone();
    }

    private void onLt(JSONObject m) {
        String t = m.optString("t");
        if ("live".equals(t)) {
            ltLive = true;
            List<String> q = new ArrayList<>(ltQueue);
            ltQueue.clear();
            for (String a : q) ltSend(a);
        } else if ("error".equals(t)) {
            state(m.optString("error"), true);
        } else if ("audio".equals(t)) {
            byte[] d = Base64.decode(m.optString("b64"), Base64.DEFAULT);
            speakPcm(d, 24000, true);
        } else if ("ev".equals(t)) {
            JSONObject ev = m.optJSONObject("ev");
            if (ev == null) return;
            String et = ev.optString("type");
            if (et.equals("response.audio_transcript.delta") || et.equals("response.text.delta")) {
                ltTrans.append(ev.optString("delta"));
                sub("mine", "trans", ltTrans.toString(), false);
            } else if (et.equals("response.audio_transcript.done") || et.equals("response.text.done")) {
                String s = ev.optString("transcript", ev.optString("text", ltTrans.toString()));
                ltTrans.setLength(0);
                sub("mine", "trans", s, true);
                if (lastMine != null && lastMine.optString("trans").isEmpty()) setTrans(lastMine, s);
            }
        }
    }

    // ---------- 麦克风 ----------
    private void readLoop() {
        android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_URGENT_AUDIO);
        short[] pcm = new short[1600]; // 100ms
        byte[] bytes = new byte[3200];
        while (running) {
            int n = rec.read(pcm, 0, pcm.length);
            if (n <= 0) continue;
            // 正在念译文时麦克风会收到念声，别当成有人在说话
            if (playing || System.currentTimeMillis() - lastPlayEnd < 350) continue;
            for (int i = 0; i < n; i++) { bytes[i * 2] = (byte) pcm[i]; bytes[i * 2 + 1] = (byte) (pcm[i] >> 8); }
            final String b64 = Base64.encodeToString(bytes, 0, n * 2, Base64.NO_WRAP);
            h.post(() -> {
                if (asr != null && asrLive) asr.audio(b64);
                preroll.addLast(b64);
                while (preroll.size() > 4) preroll.removeFirst();
                if (inUtt && uttAudio.size() < 300) uttAudio.add(b64);
                if (ltStreaming) ltSend(b64);
            });
        }
    }

    // ---------- 念出来 ----------
    /** 合成一句再念（按顺序一句一句念） */
    private void speak(String text, String langType, boolean toCustomer) {
        if (langType == null) return;
        boolean male = "Ethan".equals(Prefs.sp(this).getString("aliVoice", "Tina"));
        speakJobs.incrementAndGet();
        speaker.execute(() -> {
            try {
                AliTts.Pcm p = AliTts.synth(this, text, langType, male);
                playBlocking(p.data, p.rate, toCustomer);
            } catch (Exception e) {
                state(e.getMessage(), true);
            } finally { jobDone(); }
        });
    }

    private void speakPcm(byte[] d, int rate, boolean toCustomer) {
        speakJobs.incrementAndGet();
        speaker.execute(() -> {
            try { playBlocking(d, rate, toCustomer); } finally { jobDone(); }
        });
    }

    private void jobDone() {
        if (speakJobs.decrementAndGet() == 0) {
            h.postDelayed(() -> {
                if (speakJobs.get() > 0) return;
                playing = false;
                lastPlayEnd = System.currentTimeMillis();
                waMute(true);
                Ui u = ui;
                if (u != null) u.onSpeaking(false);
            }, 450);
        }
    }

    private void playBlocking(byte[] d, int rate, boolean toCustomer) {
        if (!running || d == null || d.length == 0) return;
        playing = true;
        if (toCustomer) waMute(false); // 念给客户听：这几秒打开 WhatsApp 的麦克风
        Ui u = ui;
        if (u != null) h.post(() -> u.onSpeaking(true));
        if (toCustomer) { try { Thread.sleep(250); } catch (InterruptedException ignored) {} }
        if (track == null || trackRate != rate) {
            if (track != null) { try { track.release(); } catch (Exception ignored) {} }
            int min = AudioTrack.getMinBufferSize(rate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
            track = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                .setAudioFormat(new AudioFormat.Builder().setSampleRate(rate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
                .setBufferSizeInBytes(Math.max(min, rate))
                .setTransferMode(AudioTrack.MODE_STREAM)
                .build();
            trackRate = rate;
            track.play();
        }
        long t0 = System.currentTimeMillis();
        track.write(d, 0, d.length);
        // 等这段基本放完（留 150ms 在缓冲里，下一段接得上）
        long left = t0 + d.length * 1000L / (rate * 2L) - 150 - System.currentTimeMillis();
        if (left > 0) { try { Thread.sleep(left); } catch (InterruptedException ignored) {} }
    }

    /** 让无障碍服务去点 WhatsApp 的静音（悬浮窗上可以关掉这个功能） */
    private void waMute(boolean on) {
        if (!Prefs.sp(this).getBoolean("interpMute", true)) return;
        InterpA11y a = InterpA11y.instance;
        if (a != null) a.muteWa(on);
    }

    @Override
    public void onDestroy() {
        boolean wasRunning = running;
        running = false;
        if (wasRunning) saveRecord();
        instance = null;
        try { if (rec != null) { rec.stop(); rec.release(); } } catch (Exception ignored) {}
        AsrWs a0 = asr;
        asr = null;
        if (a0 != null) a0.finish();
        closeLt();
        speaker.shutdownNow();
        try { if (track != null) { track.stop(); track.release(); } } catch (Exception ignored) {}
        h.removeCallbacksAndMessages(null);
        InterpA11y a = InterpA11y.instance;
        if (a != null) a.muteWa(false);
        Ui u = ui;
        if (u != null) u.onState("已停止", false);
        super.onDestroy();
    }

    static boolean speakerOn(Context c) {
        AudioManager am = (AudioManager) c.getSystemService(AUDIO_SERVICE);
        if (am == null) return false;
        if (Build.VERSION.SDK_INT >= 31) {
            android.media.AudioDeviceInfo d = am.getCommunicationDevice();
            return d != null && d.getType() == android.media.AudioDeviceInfo.TYPE_BUILTIN_SPEAKER;
        }
        return am.isSpeakerphoneOn();
    }

    static boolean inCall(Context c) {
        AudioManager am = (AudioManager) c.getSystemService(AUDIO_SERVICE);
        int m = am == null ? 0 : am.getMode();
        return m == AudioManager.MODE_IN_COMMUNICATION || m == AudioManager.MODE_IN_CALL;
    }
}
