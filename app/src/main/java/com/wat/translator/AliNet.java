package com.wat.translator;

import android.content.Context;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;

/**
 * 连阿里云有两个地址：业务空间专属地址和通用地址 dashscope（同一个地区、同一个 Key）。
 * 一个超时、拒绝或服务器出错就换另一个；上次通的那个排在前面。
 */
final class AliNet {
    private AliNet() {}

    private static final String GOOD = "aliGoodHost";
    private static final int CONNECT_MS = 6000;

    static final class Reply {
        final int status;
        final String text;
        Reply(int status, String text) { this.status = status; this.text = text; }
    }

    private static boolean intl(Context c) { return "ap-southeast-1".equals(Prefs.aliRegion(c)); }

    static String workspaceHost(Context c) {
        return Prefs.aliWorkspace(c) + "." + (intl(c) ? "ap-southeast-1" : "cn-beijing") + ".maas.aliyuncs.com";
    }

    static String commonHost(Context c) {
        return intl(c) ? "dashscope-intl.aliyuncs.com" : "dashscope.aliyuncs.com";
    }

    /** 两个地址，上次通的排前面 */
    static String[] hosts(Context c) {
        String own = workspaceHost(c), common = commonHost(c);
        return common.equals(Prefs.sp(c).getString(GOOD, "")) ? new String[] { common, own } : new String[] { own, common };
    }

    static void good(Context c, String host) {
        if (!host.equals(Prefs.sp(c).getString(GOOD, ""))) Prefs.sp(c).edit().putString(GOOD, host).apply();
    }

    /** 向一个地址发一次 */
    static Reply once(Context c, String host, String path, byte[] body, int readMs) throws IOException {
        HttpURLConnection con = (HttpURLConnection) new URL("https://" + host + path).openConnection();
        try {
            con.setConnectTimeout(CONNECT_MS);
            con.setReadTimeout(readMs);
            con.setRequestMethod("POST");
            con.setDoOutput(true);
            con.setRequestProperty("Authorization", "Bearer " + Prefs.aliKey(c));
            con.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            try (OutputStream os = con.getOutputStream()) { os.write(body); }
            int status = con.getResponseCode();
            InputStream is = status >= 400 ? con.getErrorStream() : con.getInputStream();
            return new Reply(status, is == null ? "" : readAll(is));
        } finally {
            con.disconnect();
        }
    }

    /**
     * 两个地址轮着试（第一个 → 另一个 → 歇一下再试第一个）。返回阿里云的回答（可能是报错的状态码），
     * 一次回答都没拿到才抛错。readMs：每次等回答最多多久。
     */
    static Reply post(Context c, String path, byte[] body, int... readMs) throws AliClient.AliError {
        String[] h = hosts(c);
        String[] plan = { h[0], h[1], h[0] };
        Reply last = null;
        boolean timeout = false;
        for (int i = 0; i < plan.length; i++) {
            if (i == 2) {
                if (last != null && wrongKeyOrPlace(last.status)) break;
                try { Thread.sleep(1200); } catch (InterruptedException e) { break; }
            }
            try {
                Reply r = once(c, plan[i], path, body, readMs[Math.min(i, readMs.length - 1)]);
                if (r.status < 400) {
                    good(c, plan[i]);
                    return r;
                }
                last = r;
                if (wrongKeyOrPlace(r.status)) {
                    if (i == 0) continue; // 另一个地址可能认这个 Key
                    return r;
                }
                if (r.status != 429 && r.status < 500) return r;
            } catch (SocketTimeoutException e) {
                timeout = true;
            } catch (IOException ignored) {}
        }
        if (last != null) return last;
        throw new AliClient.AliError(0, "连不上阿里云（" + (timeout ? "超时" : "网络不通") + "，两个地址都试过了）。开着 VPN 的话换成“规则模式”，让阿里云直连");
    }

    private static boolean wrongKeyOrPlace(int status) { return status == 401 || status == 403 || status == 404; }

    private static String readAll(InputStream is) throws IOException {
        try (InputStream in = is) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            return bo.toString("UTF-8");
        }
    }
}
