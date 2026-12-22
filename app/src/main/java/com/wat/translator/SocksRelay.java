package com.wat.translator;

import android.util.Base64;

import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.security.SecureRandom;

/**
 * 带账号密码的 SOCKS5：安卓网页组件不支持 SOCKS5 的账号密码，所以在本机开一个小中转：
 *   网页 → 本机中转（HTTP CONNECT，只认随机口令）→ 你的 SOCKS5（带账号密码）→ WhatsApp
 * 只监听 127.0.0.1；别的应用拿不到随机口令，用不了你的代理。网页内容全程是 HTTPS，中转只搬运加密数据。
 */
final class SocksRelay {
    private SocksRelay() {}

    static final String USER = "wat";
    static final String TOKEN = randomToken();

    private static ServerSocket server;
    private static volatile String host = "", user = "", pass = "";
    private static volatile int port;

    private static String randomToken() {
        byte[] b = new byte[18];
        new SecureRandom().nextBytes(b);
        return Base64.encodeToString(b, Base64.NO_WRAP | Base64.URL_SAFE);
    }

    /** 启动中转（已启动就换成新的上游设置），返回本机端口 */
    static synchronized int start(String h, int p, String u, String pw) throws IOException {
        host = h;
        port = p;
        user = u;
        pass = pw;
        if (server == null || server.isClosed()) {
            server = new ServerSocket(0, 64, InetAddress.getByName("127.0.0.1"));
            final ServerSocket ss = server;
            daemon(() -> {
                while (!ss.isClosed()) {
                    try {
                        final Socket c = ss.accept();
                        daemon(() -> serve(c));
                    } catch (IOException e) { return; }
                }
            });
        }
        return server.getLocalPort();
    }

    static synchronized void stop() {
        try { if (server != null) server.close(); } catch (IOException ignored) {}
        server = null;
    }

    private static void daemon(Runnable r) {
        Thread t = new Thread(r, "socks-relay");
        t.setDaemon(true);
        t.start();
    }

    private static void serve(Socket c) {
        Socket up = null;
        boolean connected = false;
        try {
            c.setSoTimeout(30000);
            String head = readHead(c.getInputStream());
            String[] first = head.split("\r\n", 2)[0].split(" ");
            if (first.length < 2 || !first[0].equalsIgnoreCase("CONNECT")) { reply(c, "405 Method Not Allowed"); return; }
            String want = Base64.encodeToString((USER + ":" + TOKEN).getBytes("UTF-8"), Base64.NO_WRAP);
            if (!head.contains(want)) { reply(c, "407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm=\"wat\""); return; }
            int colon = first[1].lastIndexOf(':');
            String th = first[1].substring(0, colon);
            if (th.startsWith("[")) th = th.substring(1, th.length() - 1);
            up = open(host, port, user, pass, th, Integer.parseInt(first[1].substring(colon + 1)));
            c.getOutputStream().write("HTTP/1.1 200 Connection established\r\n\r\n".getBytes("US-ASCII"));
            connected = true;
            c.setSoTimeout(0);
            final Socket u = up;
            daemon(() -> pipe(u, c));
            pipe(c, u);
        } catch (Exception e) {
            if (!connected) try { reply(c, "502 Bad Gateway"); } catch (Exception ignored) {}
            close(c);
            close(up);
        }
    }

    private static String readHead(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        int n = 0, x;
        while ((x = in.read()) >= 0) {
            b.write(x);
            n = (x == '\n' && (n == 1 || n == 3)) || (x == '\r' && (n == 0 || n == 2)) ? n + 1 : (x == '\r' ? 1 : 0);
            if (n == 4) return b.toString("US-ASCII");
            if (b.size() > 16384) break;
        }
        throw new IOException("请求不完整");
    }

    private static void reply(Socket c, String status) throws IOException {
        c.getOutputStream().write(("HTTP/1.1 " + status + "\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").getBytes("US-ASCII"));
        c.close();
    }

    /** 一个方向搬数据；任何一头断了就两头都关 */
    private static void pipe(Socket from, Socket to) {
        byte[] buf = new byte[16384];
        try {
            InputStream in = from.getInputStream();
            OutputStream out = to.getOutputStream();
            int n;
            while ((n = in.read(buf)) >= 0) {
                out.write(buf, 0, n);
                out.flush();
            }
        } catch (IOException ignored) {
        } finally {
            close(from);
            close(to);
        }
    }

    private static void close(Socket s) {
        try { if (s != null) s.close(); } catch (IOException ignored) {}
    }

    /** 经过 SOCKS5 代理连到目标网站；失败时抛出给用户看的原因 */
    static Socket open(String proxyHost, int proxyPort, String u, String pw, String targetHost, int targetPort) throws IOException {
        Socket s = new Socket();
        try {
            s.connect(new InetSocketAddress(proxyHost, proxyPort), 12000);
            s.setSoTimeout(20000);
            DataInputStream in = new DataInputStream(s.getInputStream());
            OutputStream out = s.getOutputStream();
            boolean auth = !u.isEmpty();
            out.write(auth ? new byte[] { 5, 2, 0, 2 } : new byte[] { 5, 1, 0 });
            if (in.readByte() != 5) throw new IOException("这个地址不是 SOCKS5 代理");
            int method = in.readByte() & 0xff;
            if (method == 2 && auth) {
                byte[] ub = u.getBytes("UTF-8"), pb = pw.getBytes("UTF-8");
                ByteArrayOutputStream a = new ByteArrayOutputStream();
                a.write(1);
                a.write(ub.length);
                a.write(ub);
                a.write(pb.length);
                a.write(pb);
                out.write(a.toByteArray());
                in.readByte();
                if (in.readByte() != 0) throw new IOException("代理账号或密码不对");
            } else if (method != 0) {
                throw new IOException(auth ? "代理不接受这组账号密码登录" : "这个代理需要账号密码");
            }
            byte[] d = targetHost.getBytes("UTF-8");
            ByteArrayOutputStream r = new ByteArrayOutputStream();
            r.write(5);
            r.write(1);
            r.write(0);
            r.write(3); // 用域名：让代理那边解析
            r.write(d.length);
            r.write(d);
            r.write(targetPort >> 8);
            r.write(targetPort & 0xff);
            out.write(r.toByteArray());
            in.readByte();
            int rep = in.readByte() & 0xff;
            if (rep != 0) throw new IOException("代理连不到目标网站（代码 " + rep + "）");
            in.readByte();
            int atyp = in.readByte() & 0xff;
            int len = atyp == 1 ? 4 : atyp == 4 ? 16 : (in.readByte() & 0xff);
            in.readFully(new byte[len + 2]);
            s.setSoTimeout(0);
            return s;
        } catch (IOException e) {
            close(s);
            if (e instanceof java.io.EOFException) throw new IOException("代理直接断开了连接");
            throw e;
        }
    }
}
