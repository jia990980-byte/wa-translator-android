package com.wat.translator;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/**
 * 近 90 天最低价。历史汇率用公开的 fawazahmed0/currency-api（不用 Key，一天一个文件）。
 * 取过的日子存在 fx.json，以后每天只补新的。规则和电脑版 main.js 里的 ratesLow 一样，改的时候两边一起改
 */
final class FxHistory {
    interface Http { String get(String url) throws Exception; }

    private static final int DAYS = 90, BATCH = 10;
    private final File file;
    private final Http http;
    private long next = 0;

    FxHistory(File file, Http http) { this.file = file; this.http = http; }

    private JSONObject day(String d) {
        String[] urls = {
            "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@" + d + "/v1/currencies/cny.min.json",
            "https://" + d + ".currency-api.pages.dev/v1/currencies/cny.min.json" };
        for (String u : urls) {
            try {
                JSONObject j = new JSONObject(http.get(u)).getJSONObject("cny"), out = new JSONObject();
                for (Iterator<String> it = j.keys(); it.hasNext(); ) {
                    String k = it.next();
                    double v = j.optDouble(k, 0);
                    if (k.matches("[a-z]{3}") && v > 0) out.put(k.toUpperCase(Locale.US), v);
                }
                if (out.has("USD")) return out;
            } catch (Exception e) { /* 换备用地址 */ }
        }
        return null;
    }

    /** 返回 {ok, days, low:{USD:{per:1 元最多换到多少, day:"2026-11-02"}}} */
    synchronized JSONObject low(long now) throws Exception {
        JSONObject hist = new JSONObject();
        try { hist = new JSONObject(new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8)); } catch (Exception ignored) {}
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        List<String> days = new ArrayList<>(), missing = new ArrayList<>();
        for (int i = 0; i < DAYS; i++) {
            String d = f.format(new Date(now - i * 86400_000L));
            days.add(d);
            if (!hist.has(d)) missing.add(d);
        }
        if (!missing.isEmpty() && now > next) {
            int added = 0;
            ExecutorService ex = Executors.newFixedThreadPool(BATCH);
            try {
                for (int i = 0; i < missing.size(); i += BATCH) {
                    List<String> part = missing.subList(i, Math.min(i + BATCH, missing.size()));
                    List<Future<JSONObject>> fs = new ArrayList<>();
                    for (String d : part) fs.add(ex.submit(() -> day(d)));
                    int got = 0;
                    for (int n = 0; n < part.size(); n++) {
                        JSONObject r = fs.get(n).get();
                        if (r != null) { hist.put(part.get(n), r); got++; }
                    }
                    added += got;
                    if (got == 0) break; // 连不上就先不往下试
                }
            } finally { ex.shutdownNow(); }
            // 今天的可能还没发布：取到过东西就一小时后再补，什么都没取到 5 分钟后再试
            next = now + (added > 0 ? 3600_000L : 300_000L);
            for (String d : keys(hist)) if (!days.contains(d)) hist.remove(d);
            if (added > 0) try (FileOutputStream o = new FileOutputStream(file)) { o.write(hist.toString().getBytes(StandardCharsets.UTF_8)); } catch (Exception ignored) {}
        }
        Map<String, List<Object[]>> by = new HashMap<>();
        int count = 0;
        for (String d : days) {
            JSONObject r = hist.optJSONObject(d);
            if (r == null) continue;
            count++;
            for (String c : keys(r)) by.computeIfAbsent(c, x -> new ArrayList<>()).add(new Object[] { r.getDouble(c), d });
        }
        JSONObject low = new JSONObject();
        for (Map.Entry<String, List<Object[]>> e : by.entrySet()) {
            double[] v = new double[e.getValue().size()];
            for (int i = 0; i < v.length; i++) v[i] = (double) e.getValue().get(i)[0];
            Arrays.sort(v);
            double mid = v[v.length >> 1];
            Object[] best = null;
            // 个别日子明显离谱的数不算
            for (Object[] x : e.getValue()) if (Math.abs((double) x[0] / mid - 1) < 0.2 && (best == null || (double) x[0] > (double) best[0])) best = x;
            if (best != null) low.put(e.getKey(), new JSONObject().put("per", (double) best[0]).put("day", best[1]));
        }
        return new JSONObject().put("ok", count > 0).put("days", count).put("low", low);
    }

    private static List<String> keys(JSONObject o) {
        List<String> k = new ArrayList<>();
        for (Iterator<String> it = o.keys(); it.hasNext(); ) k.add(it.next());
        return k;
    }
}
