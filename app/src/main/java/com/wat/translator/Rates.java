package com.wat.translator;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * 汇率（以人民币为基准）。来源 open.er-api.com：免费、不用 Key、一天更新一次，
 * 所以最多 12 小时取一次；取不到就先用上次的（界面上会写是哪一天的汇率）。
 */
final class Rates {
    private Rates() {}

    private static final String SOURCE = "https://open.er-api.com/v6/latest/CNY";
    private static final long KEEP = 12 * 3600_000L;

    static synchronized JSONObject get(Context c) throws Exception {
        SharedPreferences sp = Prefs.sp(c);
        JSONObject old = null;
        try { old = new JSONObject(sp.getString("ratesCache", "")); } catch (Exception ignored) {}
        long now = System.currentTimeMillis();
        if (old != null && now >= old.optLong("got") && now - old.optLong("got") < KEEP) return old;
        try {
            JSONObject d = fetch();
            if (!"success".equals(d.optString("result"))) throw new Exception("no result");
            JSONObject r = new JSONObject()
                .put("rates", d.getJSONObject("rates"))
                .put("unix", d.optLong("time_last_update_unix"))
                .put("got", now);
            sp.edit().putString("ratesCache", r.toString()).apply();
            return r;
        } catch (Exception e) {
            if (old != null) return old;
            throw new Exception("拿不到汇率，检查一下网络，或在汇率换算里自己填");
        }
    }

    private static JSONObject fetch() throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(SOURCE).openConnection();
        con.setConnectTimeout(10000);
        con.setReadTimeout(15000);
        try (InputStream is = con.getInputStream()) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) > 0) bo.write(buf, 0, n);
            return new JSONObject(bo.toString("UTF-8"));
        } finally {
            con.disconnect();
        }
    }
}
