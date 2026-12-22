package com.wat.translator;

import android.content.Context;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * 阿里云语音合成 qwen3-tts-flash（约 0.8 元/万字）：把一句译文念出来。
 * 它只会这些语言：中、英、法、德、意、葡、西、日、韩、俄。其他语言（阿拉伯语等）用不了。
 */
final class AliTts {
    private AliTts() {}

    /** 语言代码 → 它认识的语言名；不支持返回 null */
    static String langType(String code) {
        String c = code == null ? "" : code.toLowerCase();
        if (c.startsWith("zh")) return "Chinese";
        switch (c.contains("-") ? c.substring(0, c.indexOf('-')) : c) {
            case "en": return "English";
            case "fr": return "French";
            case "de": return "German";
            case "it": return "Italian";
            case "pt": return "Portuguese";
            case "es": return "Spanish";
            case "ja": return "Japanese";
            case "ko": return "Korean";
            case "ru": return "Russian";
        }
        return null;
    }

    /** 结果：16 位单声道 PCM + 采样率 */
    static final class Pcm { byte[] data; int rate = 24000; }

    /** 同步调用（在后台线程里用） */
    static Pcm synth(Context c, String text, String langType, boolean male) throws Exception {
        String region = "ap-southeast-1".equals(Prefs.aliRegion(c)) ? "ap-southeast-1" : "cn-beijing";
        URL url = new URL("https://" + Prefs.aliWorkspace(c) + "." + region + ".maas.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation");
        JSONObject body = new JSONObject()
            .put("model", Prefs.sp(c).getString("ttsModel", "qwen3-tts-flash"))
            .put("input", new JSONObject().put("text", text).put("voice", male ? "Ethan" : "Cherry").put("language_type", langType));
        HttpURLConnection con = (HttpURLConnection) url.openConnection();
        con.setConnectTimeout(10000);
        con.setReadTimeout(20000);
        con.setRequestMethod("POST");
        con.setDoOutput(true);
        con.setRequestProperty("Authorization", "Bearer " + Prefs.aliKey(c));
        con.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        try (OutputStream os = con.getOutputStream()) { os.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
        int code = con.getResponseCode();
        String resp = read(code >= 400 ? con.getErrorStream() : con.getInputStream());
        if (code >= 400) {
            JSONObject e = new JSONObject(resp.isEmpty() ? "{}" : resp);
            throw new Exception("语音合成失败（" + code + "）" + e.optString("message", ""));
        }
        JSONObject audio = new JSONObject(resp).optJSONObject("output").optJSONObject("audio");
        String data = audio == null ? "" : audio.optString("data", "");
        byte[] file;
        if (!data.isEmpty()) file = android.util.Base64.decode(data, android.util.Base64.DEFAULT);
        else {
            String au = audio == null ? "" : audio.optString("url", "");
            if (au.isEmpty()) throw new Exception("语音合成没有返回声音");
            HttpURLConnection dl = (HttpURLConnection) new URL(au).openConnection();
            dl.setConnectTimeout(10000);
            dl.setReadTimeout(20000);
            file = readBytes(dl.getInputStream());
        }
        return wav(file);
    }

    /** 读 WAV：找到 fmt 里的采样率和 data 块 */
    private static Pcm wav(byte[] f) {
        Pcm p = new Pcm();
        if (f.length > 12 && f[0] == 'R' && f[1] == 'I' && f[2] == 'F' && f[3] == 'F') {
            int i = 12;
            while (i + 8 <= f.length) {
                String id = new String(f, i, 4, StandardCharsets.US_ASCII);
                int len = (f[i + 4] & 255) | (f[i + 5] & 255) << 8 | (f[i + 6] & 255) << 16 | (f[i + 7] & 255) << 24;
                if (id.equals("fmt ") && len >= 8) p.rate = (f[i + 12] & 255) | (f[i + 13] & 255) << 8 | (f[i + 14] & 255) << 16;
                if (id.equals("data")) {
                    int n = Math.min(len < 0 ? f.length : len, f.length - i - 8);
                    p.data = new byte[n];
                    System.arraycopy(f, i + 8, p.data, 0, n);
                    return p;
                }
                i += 8 + len + (len & 1);
            }
        }
        p.data = f; // 不是 WAV 就当作裸 PCM
        return p;
    }

    private static String read(InputStream is) throws Exception {
        return is == null ? "" : new String(readBytes(is), StandardCharsets.UTF_8);
    }

    private static byte[] readBytes(InputStream is) throws Exception {
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        byte[] b = new byte[8192];
        int n;
        while ((n = is.read(b)) > 0) bo.write(b, 0, n);
        is.close();
        return bo.toByteArray();
    }
}
