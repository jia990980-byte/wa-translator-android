package com.wat.translator;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * 汇率（以人民币为基准）。市场价来自 open.er-api.com（一天更新一次，最多 12 小时取一次）；
 * 中国银行有牌价的换成银行结汇价（30 分钟取一次）。取不到就先用上次的。
 */
final class Rates {
    private Rates() {}

    private static final String SOURCE = "https://open.er-api.com/v6/latest/CNY";
    private static FxHistory history;
    private static long bankTried = 0;

    static synchronized JSONObject get(Context c) throws Exception {
        JSONObject m = null, b = null;
        try { m = market(c); } catch (Exception ignored) {}
        try { b = bank(c); } catch (Exception ignored) {}
        if (m == null && b == null) throw new Exception("拿不到汇率，检查一下网络，或在汇率换算里自己填");
        return BankRate.merge(m == null ? new JSONObject() : m.getJSONObject("rates"), b).put("unix", m == null ? 0 : m.optLong("unix"));
    }

    static JSONObject low(Context c) throws Exception {
        FxHistory h;
        synchronized (FxHistory.class) {
            if (history == null) history = new FxHistory(new File(c.getFilesDir(), "fx.json"), Rates::fetch);
            h = history;
        }
        return h.low(System.currentTimeMillis());
    }

    private static JSONObject saved(SharedPreferences sp, String key) {
        try { return new JSONObject(sp.getString(key, "")); } catch (Exception e) { return null; }
    }

    private static JSONObject market(Context c) throws Exception {
        SharedPreferences sp = Prefs.sp(c);
        JSONObject old = saved(sp, "ratesCache");
        long now = System.currentTimeMillis();
        if (old != null && now >= old.optLong("got") && now - old.optLong("got") < 12 * 3600_000L) return old;
        try {
            JSONObject d = new JSONObject(fetch(SOURCE));
            if (!"success".equals(d.optString("result"))) throw new Exception("no result");
            JSONObject r = new JSONObject().put("rates", d.getJSONObject("rates")).put("unix", d.optLong("time_last_update_unix")).put("got", now);
            sp.edit().putString("ratesCache", r.toString()).apply();
            return r;
        } catch (Exception e) {
            return old;
        }
    }

    private static JSONObject bank(Context c) {
        SharedPreferences sp = Prefs.sp(c);
        JSONObject old = saved(sp, "bankCache");
        long now = System.currentTimeMillis(), age = old == null ? Long.MAX_VALUE : now - old.optLong("got");
        if (age >= 0 && age < 30 * 60_000L) return old;
        JSONObject keep = age >= 0 && age < 3 * 86400_000L ? old : null;
        if (now - bankTried < 60_000L) return keep; // 刚试过没连上，别让人干等
        bankTried = now;
        try {
            JSONObject r = BankRate.parse(fetch(BankRate.URL), now);
            if (r == null) return keep;
            r.put("got", now);
            sp.edit().putString("bankCache", r.toString()).apply();
            return r;
        } catch (Exception e) {
            return keep;
        }
    }

    private static String fetch(String url) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(8000);
        con.setReadTimeout(10000);
        con.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36");
        try (InputStream is = con.getInputStream()) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) > 0) bo.write(buf, 0, n);
            return bo.toString("UTF-8");
        } finally {
            con.disconnect();
        }
    }
}
