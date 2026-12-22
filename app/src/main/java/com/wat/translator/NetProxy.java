package com.wat.translator;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import androidx.webkit.ProxyConfig;
import androidx.webkit.ProxyController;
import androidx.webkit.WebViewFeature;

import java.net.InetSocketAddress;
import java.util.concurrent.Executor;
import java.util.concurrent.TimeUnit;

import okhttp3.Credentials;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

/** 网络代理（静态 IP）：只影响本 App 里的网页（WhatsApp），别的应用、翻译接口都不走它 */
final class NetProxy {
    private NetProxy() {}

    static boolean supported() { return WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE); }

    static String host(Context c) { return Prefs.sp(c).getString("proxyHost", "").trim(); }

    static int port(Context c) {
        try {
            int n = Integer.parseInt(Prefs.sp(c).getString("proxyPort", "").trim());
            return n > 0 && n < 65536 ? n : 0;
        } catch (Exception e) { return 0; }
    }

    static boolean socks(Context c) { return Prefs.sp(c).getBoolean("proxySocks", true); }
    static String user(Context c) { return Prefs.sp(c).getString("proxyUser", "").trim(); }
    static String pass(Context c) { return Prefs.sp(c).getString("proxyPass", ""); }

    static boolean enabled(Context c) {
        return Prefs.sp(c).getBoolean("proxyOn", false) && !host(c).isEmpty() && port(c) > 0;
    }

    /** 当前代理设置的标记：变了就要重新应用、刷新网页 */
    static String signature(Context c) {
        return enabled(c) ? (socks(c) ? "socks " : "http ") + host(c) + ":" + port(c) + " " + user(c) + " " + pass(c).hashCode() : "";
    }

    /** 应用（或取消）代理，完成后在主线程运行 then。开了代理就不回退直连：连不上宁可打不开，也不露出本机 IP */
    static void apply(Context c, Runnable then) {
        if (!supported()) { then.run(); return; }
        Executor main = r -> new Handler(Looper.getMainLooper()).post(r);
        try {
            if (enabled(c)) {
                // SOCKS5 走本机中转（网页组件不支持它的账号密码）
                String rule;
                if (socks(c)) rule = "http://127.0.0.1:" + SocksRelay.start(host(c), port(c), user(c), pass(c));
                else { SocksRelay.stop(); rule = "http://" + host(c) + ":" + port(c); }
                ProxyController.getInstance().setProxyOverride(new ProxyConfig.Builder().addProxyRule(rule).build(), main, then);
            } else {
                SocksRelay.stop();
                ProxyController.getInstance().clearProxyOverride(main, then);
            }
        } catch (IllegalArgumentException | java.io.IOException e) {
            android.widget.Toast.makeText(c, "代理地址写得不对，请到设置里检查", android.widget.Toast.LENGTH_LONG).show();
        }
    }

    /** 代理要账号密码时给什么；不是我们的代理就返回 null */
    static String[] credentials(Context c, String challenger) {
        if (!enabled(c) || challenger == null) return null;
        String h = socks(c) ? "127.0.0.1" : host(c);
        if (!challenger.equalsIgnoreCase(h) && !challenger.startsWith(h + ":")) return null;
        if (socks(c)) return new String[] { SocksRelay.USER, SocksRelay.TOKEN };
        return user(c).isEmpty() ? null : new String[] { user(c), pass(c) };
    }

    /** 在后台线程调用：走代理访问一次 WhatsApp，返回给用户看的结果 */
    static String test(Context c) {
        if (host(c).isEmpty() || port(c) == 0) return "❌ 请先填写代理地址和端口";
        try {
            final String user = user(c), pass = pass(c);
            if (socks(c)) {
                SocksRelay.open(host(c), port(c), user, pass, "web.whatsapp.com", 443).close();
                return "✅ 代理能连上 WhatsApp";
            }
            OkHttpClient.Builder b = new OkHttpClient.Builder()
                .proxy(new java.net.Proxy(java.net.Proxy.Type.HTTP, new InetSocketAddress(host(c), port(c))))
                .connectTimeout(12, TimeUnit.SECONDS)
                .readTimeout(12, TimeUnit.SECONDS);
            if (!user.isEmpty()) {
                b.proxyAuthenticator((route, resp) -> resp.request().header("Proxy-Authorization") != null ? null
                    : resp.request().newBuilder().header("Proxy-Authorization", Credentials.basic(user, pass)).build());
            }
            try (Response r = b.build().newCall(new Request.Builder().url("https://web.whatsapp.com/").head().build()).execute()) {
                if (r.code() == 407) return "❌ 代理账号或密码不对";
                return "✅ 代理能连上 WhatsApp";
            }
        } catch (Exception e) {
            String m = String.valueOf(e.getMessage());
            if (m.contains("407")) return "❌ 代理账号或密码不对";
            return "❌ 代理连不上：" + m;
        }
    }
}
