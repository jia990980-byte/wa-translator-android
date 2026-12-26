package com.wat.translator;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;

import androidx.webkit.ProxyConfig;
import androidx.webkit.ProxyController;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ConnectException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.util.concurrent.Executor;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.net.ssl.SSLException;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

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

    /**
     * 整串粘贴也认：地址:端口:账号:密码、账号:密码@地址:端口、socks5://…、地址:端口。
     * 返回 {地址, 端口, 账号, 密码, 类型("socks"/"http"/"")}；账号密码为 null 表示串里没带；不是整串返回 null。
     */
    static String[] parse(String raw) {
        String s = raw.replace('\uFF1A', ':').replace('\u3002', '.').replace('\uFF0E', '.').trim();
        Matcher m = URL.matcher(s);
        if (m.matches()) return new String[] { m.group(4), m.group(5), m.group(2), m.group(3), m.group(1).toLowerCase().startsWith("socks") ? "socks" : "http" };
        m = AT.matcher(s);
        if (m.matches()) return new String[] { m.group(3), m.group(4), m.group(1), m.group(2), "" };
        m = FOUR.matcher(s);
        if (m.matches()) return new String[] { m.group(1), m.group(2), m.group(3), m.group(4), "" };
        m = TWO.matcher(s);
        if (m.matches()) return new String[] { m.group(1), m.group(2), null, null, "" };
        return null;
    }

    private static final Pattern URL = Pattern.compile("(?i)(socks5h?|socks|https?)://(?:([^:@\\s]*):([^\\s]*)@)?([^:/\\s@]+):(\\d+)/?");
    private static final Pattern AT = Pattern.compile("([^:@\\s]+):(\\S*)@([^:\\s@]+):(\\d+)");
    private static final Pattern FOUR = Pattern.compile("([^:\\s@/]+):(\\d+):([^:\\s]+):(\\S+)");
    private static final Pattern TWO = Pattern.compile("([^:\\s@/]+):(\\d+)");

    /** 在后台线程调用：走代理连一次 WhatsApp 并查出口 IP。返回给用户看的结果（✅ / ⚠️ / ❌ 开头） */
    static String test(Context c) {
        if (host(c).isEmpty() || port(c) == 0) return "❌ 请先填写代理地址和端口";
        boolean socks = socks(c);
        String h = host(c), u = user(c), pw = pass(c);
        int p = port(c);
        try {
            return check(socks, h, p, u, pw);
        } catch (Exception e) {
            // 像是类型选错了：换另一种试一下
            String m = String.valueOf(e.getMessage());
            if (m.contains("不是") || m.contains("直接断开") || m.contains("Read timed out") || cut(e)) {
                try {
                    check(!socks, h, p, u, pw);
                    return "⚠️ 类型选错了：上面改选 " + (socks ? "HTTP" : "SOCKS5") + "，再点一次测试";
                } catch (Exception ignored) {}
            }
            return "❌ " + reason(e);
        }
    }

    private static String check(boolean socks, String h, int p, String u, String pw) throws IOException {
        long t0 = System.nanoTime();
        tls(tunnel(socks, h, p, u, pw, "web.whatsapp.com"), "web.whatsapp.com").close();
        String out = "✅ 连接成功，能打开 WhatsApp（" + String.format(java.util.Locale.CHINA, "%.1f", (System.nanoTime() - t0) / 1e9) + " 秒）";
        String ip = exitIp(socks, h, p, u, pw);
        return out + (ip == null ? "\n出口 IP 这次没查到，不影响使用" : "\n出口 IP：" + ip);
    }

    /** 别人看到的是哪个 IP（顺带查国家）。查不到返回 null */
    private static String exitIp(boolean socks, String h, int p, String u, String pw) {
        try {
            JSONObject o = new JSONObject(get(socks, h, p, u, pw, "api.country.is"));
            String cc = o.optString("country", "");
            String name = cc.isEmpty() ? "" : new java.util.Locale("", cc).getDisplayCountry(java.util.Locale.SIMPLIFIED_CHINESE);
            return o.getString("ip") + (name.isEmpty() ? "" : "（" + name + "）");
        } catch (Exception ignored) {}
        try {
            String ip = get(socks, h, p, u, pw, "api.ipify.org");
            if (ip.matches("[0-9a-fA-F.:]{3,45}")) return ip;
        } catch (Exception ignored) {}
        return null;
    }

    /** 经代理发一个 HTTPS GET /，返回正文 */
    private static String get(boolean socks, String h, int p, String u, String pw, String site) throws IOException {
        try (Socket s = tls(tunnel(socks, h, p, u, pw, site), site)) {
            OutputStream out = s.getOutputStream();
            out.write(("GET / HTTP/1.0\r\nHost: " + site + "\r\nUser-Agent: Mozilla/5.0\r\nAccept: */*\r\nConnection: close\r\n\r\n").getBytes("US-ASCII"));
            out.flush();
            InputStream in = s.getInputStream();
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[2048];
            int n;
            while (b.size() < 16384 && (n = in.read(buf)) >= 0) b.write(buf, 0, n);
            String r = b.toString("UTF-8");
            int i = r.indexOf("\r\n\r\n");
            if (i < 0 || !r.startsWith("HTTP/1.") || !r.substring(8, 13).equals(" 200 ")) throw new IOException("查询失败");
            return r.substring(i + 4).trim();
        }
    }

    /** 打通一条到目标网站 443 端口的通道 */
    private static Socket tunnel(boolean socks, String h, int p, String u, String pw, String site) throws IOException {
        if (socks) return SocksRelay.open(h, p, u, pw, site, 443);
        Socket s = new Socket();
        try {
            s.connect(new InetSocketAddress(h, p), 12000);
            s.setSoTimeout(20000);
            String auth = u.isEmpty() ? "" : "Proxy-Authorization: Basic " + Base64.encodeToString((u + ":" + pw).getBytes("UTF-8"), Base64.NO_WRAP) + "\r\n";
            s.getOutputStream().write(("CONNECT " + site + ":443 HTTP/1.1\r\nHost: " + site + ":443\r\n" + auth + "\r\n").getBytes("UTF-8"));
            InputStream in = s.getInputStream();
            StringBuilder head = new StringBuilder();
            int x;
            while (head.length() < 16384 && head.indexOf("\r\n\r\n") < 0 && (x = in.read()) >= 0) head.append((char) x);
            String line = head.toString().split("\r\n", 2)[0];
            if (!line.startsWith("HTTP/")) throw new IOException("这个地址不是 HTTP 代理");
            if (line.contains(" 407")) throw new IOException(u.isEmpty() ? "这个代理需要账号密码" : "代理账号或密码不对");
            if (!line.contains(" 200")) throw new IOException("代理拒绝访问这个网站（" + line + "）");
            return s;
        } catch (IOException e) {
            try { s.close(); } catch (IOException ignored) {}
            throw e;
        }
    }

    private static SSLSocket tls(Socket raw, String site) throws IOException {
        try {
            raw.setSoTimeout(15000);
            SSLSocket s = (SSLSocket) ((SSLSocketFactory) SSLSocketFactory.getDefault()).createSocket(raw, site, 443, true);
            SSLParameters sp = s.getSSLParameters();
            sp.setEndpointIdentificationAlgorithm("HTTPS"); // 核对证书上的域名
            s.setSSLParameters(sp);
            s.startHandshake();
            return s;
        } catch (IOException e) {
            try { raw.close(); } catch (IOException ignored) {}
            throw e;
        }
    }

    /** 连上以后被对方掐断（不是“连不上”） */
    private static boolean cut(Exception e) {
        String m = String.valueOf(e.getMessage()).toLowerCase(java.util.Locale.US);
        return m.contains("reset") || m.contains("broken pipe") || m.contains("connection abort");
    }

    private static String reason(Exception e) {
        String m = String.valueOf(e.getMessage());
        if (cut(e) || m.contains("直接断开")) return "代理服务器把连接掐断了\n手机 VPN 要开着；VPN 里如果开了“分应用代理”，把本 App 勾上。换个节点（香港、新加坡等）再测；还不行就问静态 IP 服务商：是否过期、要不要把你的 IP 加白名单。";
        if (m.contains("账号或密码")) return m + "（照服务商给的复制，别带空格）";
        if (e instanceof SSLException) return "代理连上了，但打开 WhatsApp 失败（加密握手不通），换一个节点或问服务商";
        if (e instanceof UnknownHostException) return "代理地址写错了，或手机现在没网";
        if (e instanceof SocketTimeoutException) return "连接超时：检查地址和端口；手机 VPN 要开着（很多静态 IP 在国内直连不了）";
        if (e instanceof ConnectException) return "连不上代理服务器：检查地址和端口；手机 VPN 要开着";
        if (m.matches("(?s).*[\\u4e00-\\u9fa5].*")) return m;
        return "代理连不上：" + m;
    }
}
