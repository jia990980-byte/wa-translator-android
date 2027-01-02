package com.wat.translator;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.text.InputType;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLDecoder;
import java.text.SimpleDateFormat;
import java.util.Collections;
import java.util.Date;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 外贸单证：在 App 里打开用户自己网站的后台。做好的 PI / 报价单下载下来后，可以直接放进当前客户的聊天。
 * 账号密码由用户在网页里自己填，App 不读取。
 */
public class DocsActivity extends Activity {

    /** 等着放进聊天的文件 */
    static final class Doc {
        final File file;
        final String name, mime;
        Doc(File f, String n, String m) { file = f; name = n; mime = m; }
    }

    private static volatile Doc pending;

    static Doc take() {
        Doc d = pending;
        pending = null;
        return d;
    }

    static String url(Context c) { return Prefs.sp(c).getString("docsUrl", "").trim(); }

    private static final int REQ_FILE = 61;
    private static final int MAX = 30 * 1024 * 1024;

    /** 装进后台网页：记住网页生成的文件和文件名；网页里点「打印」改走手机的打印（可另存为 PDF） */
    private static final String HOOK = "(function(){ if (window.__watDocHook) return; window.__watDocHook = 1;"
        + "var blobs = window.__watBlobs = {}, order = [], make = URL.createObjectURL;"
        + "URL.createObjectURL = function (o) { var u = make.apply(URL, arguments);"
        + "  if (o instanceof Blob) { blobs[u] = o; order.push(u); if (order.length > 8) delete blobs[order.shift()]; } return u; };"
        + "function note(a) { try { if (a && a.download) window.__watLastName = a.download; } catch (e) {} }"
        + "var click = HTMLAnchorElement.prototype.click;"
        + "HTMLAnchorElement.prototype.click = function () { note(this); return click.apply(this, arguments); };"
        + "var send = EventTarget.prototype.dispatchEvent;"
        + "HTMLAnchorElement.prototype.dispatchEvent = function (e) { if (e && e.type === 'click') note(this); return send.apply(this, arguments); };"
        + "document.addEventListener('click', function (e) { var a = e.target && e.target.closest && e.target.closest('a[download]'); if (a) note(a); }, true);"
        + "if (window.WatDoc) window.print = function () { window.WatDoc.print(); };"
        + "})();";

    private WebView web;
    private ProgressBar bar;
    private ValueCallback<Uri[]> fileCb;
    private AlertDialog savedDialog;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().setStatusBarColor(Ui.PAPER);
        getWindow().setNavigationBarColor(Ui.PAPER);
        getWindow().getDecorView().setSystemUiVisibility(android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);

        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setBackgroundColor(Color.WHITE);

        FrameLayout top = Ui.topBar(this, "单证", v -> finish());
        LinearLayout acts = new LinearLayout(this);
        acts.addView(action("刷新", v -> web.reload()));
        acts.addView(action("网址", v -> askUrl()));
        FrameLayout.LayoutParams right = new FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER_VERTICAL | Gravity.END);
        right.rightMargin = Ui.dp(this, 8);
        top.addView(acts, right);
        page.addView(top, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, Ui.dp(this, 56)));

        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);
        bar.setProgressTintList(android.content.res.ColorStateList.valueOf(Ui.JADE));
        FrameLayout line = new FrameLayout(this);
        line.setBackgroundColor(Ui.LINE);
        line.addView(bar, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, Ui.dp(this, 3), Gravity.CENTER_VERTICAL));
        page.addView(line, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, Ui.dp(this, 2)));

        web = new WebView(this);
        page.addView(web, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(page);
        setupWeb();

        if (url(this).isEmpty()) askUrl();
        else if (saved == null || web.restoreState(saved) == null) web.loadUrl(url(this));
    }

    private TextView action(String label, View.OnClickListener l) {
        TextView t = Ui.bold(this, label, 15, Ui.JADE);
        t.setPadding(Ui.dp(this, 10), Ui.dp(this, 12), Ui.dp(this, 10), Ui.dp(this, 12));
        t.setOnClickListener(l);
        return t;
    }

    private void setupWeb() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);

        web.addJavascriptInterface(new Page(), "WatDoc");
        try {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT))
                WebViewCompat.addDocumentStartJavaScript(web, HOOK, Collections.singleton("*"));
        } catch (Throwable ignore) {}

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                String scheme = String.valueOf(req.getUrl().getScheme()).toLowerCase(Locale.ROOT);
                if (scheme.equals("http") || scheme.equals("https") || scheme.equals("about") || scheme.equals("data") || scheme.equals("blob")) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, req.getUrl()));
                } catch (ActivityNotFoundException | SecurityException ignore) {
                    toast("手机上没有能打开这个链接的应用");
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView v, String u) {
                v.evaluateJavascript(HOOK, null);
                CookieManager.getInstance().flush();
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView v, int p) {
                bar.setProgress(p);
                bar.setVisibility(p >= 100 ? View.INVISIBLE : View.VISIBLE);
            }

            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                try {
                    Intent i = params.createIntent();
                    if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    startActivityForResult(i, REQ_FILE);
                } catch (Exception e) {
                    fileCb = null;
                    return false;
                }
                return true;
            }
        });

        web.setDownloadListener((u, ua, disposition, mime, length) -> download(u, ua, disposition, mime));
    }

    // ---------------- 网址 ----------------

    private void askUrl() {
        final EditText input = Ui.input(this, "例如 www.你的域名.com/admin");
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setText(url(this));
        FrameLayout box = new FrameLayout(this);
        box.setPadding(Ui.dp(this, 22), Ui.dp(this, 8), Ui.dp(this, 22), 0);
        box.addView(input);
        new AlertDialog.Builder(this)
            .setTitle("单证后台网址")
            .setMessage("填你网站上做单证的后台网址。账号密码打开后在网页里自己登录。")
            .setView(box)
            .setPositiveButton("打开", (d, w) -> {
                String u = normalize(input.getText().toString());
                if (u.isEmpty()) {
                    toast("网址不对，再检查一下");
                    askUrl();
                    return;
                }
                Prefs.sp(this).edit().putString("docsUrl", u).apply();
                web.loadUrl(u);
            })
            .setNegativeButton("取消", (d, w) -> { if (url(this).isEmpty()) finish(); })
            .setOnCancelListener(d -> { if (url(this).isEmpty()) finish(); })
            .show();
    }

    /** 补上 https://（手机不允许不加密的网页）；写得不像网址返回空 */
    private static String normalize(String raw) {
        String u = raw.trim();
        if (u.isEmpty() || u.contains(" ")) return "";
        if (u.regionMatches(true, 0, "http://", 0, 7)) u = u.substring(7);
        else if (u.regionMatches(true, 0, "https://", 0, 8)) u = u.substring(8);
        u = "https://" + u;
        String host = Uri.parse(u).getHost();
        return host != null && host.contains(".") ? u : "";
    }

    // ---------------- 下载 ----------------

    private void download(String u, String ua, String disposition, String mime) {
        if (u.startsWith("blob:")) {
            web.evaluateJavascript("(function (u) {"
                + " var b = (window.__watBlobs || {})[u];"
                + " (b ? Promise.resolve(b) : fetch(u).then(function (r) { return r.blob(); })).then(function (x) {"
                + "   var f = new FileReader();"
                + "   f.onload = function () { WatDoc.save(window.__watLastName || '', x.type || '', String(f.result)); };"
                + "   f.readAsDataURL(x);"
                + " }).catch(function () { WatDoc.fail(); });"
                + "})(" + JSONObject.quote(u) + ")", null);
            return;
        }
        if (u.startsWith("data:")) {
            web.evaluateJavascript("window.__watLastName || ''", v -> {
                String name = "";
                try { name = new JSONArray("[" + v + "]").optString(0); } catch (Exception ignore) {}
                saveDataUrl(name, mime, u);
            });
            return;
        }
        if (!u.startsWith("http")) { fail(); return; }
        toast("正在下载…");
        final String page = web.getUrl();
        new Thread(() -> fetch(u, ua, disposition, mime, page)).start();
    }

    /** 带着网页的登录状态去取文件 */
    private void fetch(String u, String ua, String disposition, String mime, String page) {
        try {
            String at = u;
            for (int hop = 0; hop < 6; hop++) {
                HttpURLConnection con = (HttpURLConnection) new URL(at).openConnection();
                con.setInstanceFollowRedirects(false);
                con.setConnectTimeout(15000);
                con.setReadTimeout(60000);
                String cookie = CookieManager.getInstance().getCookie(at);
                if (cookie != null) con.setRequestProperty("Cookie", cookie);
                if (ua != null) con.setRequestProperty("User-Agent", ua);
                if (page != null && page.startsWith("http")) con.setRequestProperty("Referer", page);
                int code = con.getResponseCode();
                if (code >= 300 && code < 400) {
                    String to = con.getHeaderField("Location");
                    con.disconnect();
                    if (to == null) throw new Exception("redirect");
                    at = new URL(new URL(at), to).toString();
                    continue;
                }
                if (code != 200) throw new Exception("HTTP " + code);
                String type = con.getContentType() == null ? "" : con.getContentType().split(";")[0].trim();
                // 要的是文件，回来的却是网页：多半是要重新登录，或者这种下载方式接不住
                if (type.equals("text/html") && !String.valueOf(mime).contains("html")) throw new Exception("html");
                String cd = con.getHeaderField("Content-Disposition");
                if (cd == null) cd = disposition;
                String m = mime == null || mime.isEmpty() || mime.equals("application/octet-stream") ? type : mime;
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                try (InputStream is = con.getInputStream()) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = is.read(buf)) > 0) {
                        bo.write(buf, 0, n);
                        if (bo.size() > MAX) throw new Exception("big");
                    }
                }
                con.disconnect();
                save(bo.toByteArray(), fileName(at, cd, m), m);
                return;
            }
            throw new Exception("redirect");
        } catch (Exception e) {
            fail();
        }
    }

    private void saveDataUrl(String name, String mime, String dataUrl) {
        try {
            int comma = dataUrl.indexOf(',');
            String head = dataUrl.substring(5, comma);
            String body = dataUrl.substring(comma + 1);
            if (body.length() > MAX / 3 * 4 + 8) throw new Exception("big");
            byte[] data = head.endsWith(";base64") ? Base64.decode(body, Base64.DEFAULT) : URLDecoder.decode(body.replace("+", "%2B"), "UTF-8").getBytes("UTF-8");
            String m = mime == null || mime.isEmpty() || mime.equals("application/octet-stream") ? head.split(";")[0] : mime;
            final String n = name;
            new Thread(() -> save(data, fileName(null, n.isEmpty() ? null : "filename=\"" + n + "\"", m), m)).start();
        } catch (Exception e) {
            fail();
        }
    }

    /** 文件名：网页给的优先，没有就按日期起一个；去掉手机不认的字符 */
    private static String fileName(String u, String disposition, String mime) {
        String name = "";
        if (disposition != null) {
            Matcher star = Pattern.compile("filename\\*\\s*=\\s*[Uu][Tt][Ff]-8''([^;]+)").matcher(disposition);
            Matcher plain = Pattern.compile("filename\\s*=\\s*\"?([^\";]+)\"?").matcher(disposition);
            try {
                if (star.find()) name = URLDecoder.decode(star.group(1).trim().replace("+", "%2B"), "UTF-8");
                else if (plain.find()) name = plain.group(1).trim();
            } catch (Exception ignore) {}
        }
        String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime == null ? "" : mime);
        if (ext == null) ext = String.valueOf(mime).contains("pdf") ? "pdf" : "bin";
        if (name.isEmpty() && u != null) {
            String guess = URLUtil.guessFileName(u, disposition, mime);
            if (!guess.startsWith("downloadfile") && !guess.endsWith(".bin")) name = guess;
        }
        if (name.isEmpty()) name = "单证-" + new SimpleDateFormat("MMdd-HHmmss", Locale.ROOT).format(new Date()) + "." + ext;
        name = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
        if (name.startsWith(".")) name = "单证" + name;
        if (name.lastIndexOf('.') < 0) name = name + "." + ext;
        if (name.length() > 80) name = name.substring(0, 70) + name.substring(name.lastIndexOf('.'));
        return name;
    }

    /** 存两份：一份给“发给客户”用，一份放进手机的「下载/WA单证」。在后台线程调用 */
    private void save(byte[] data, String name, String mime) {
        try {
            String type = mime == null || mime.isEmpty() ? "application/octet-stream" : mime;
            File dir = new File(getCacheDir(), "docs");
            if (!dir.isDirectory() && !dir.mkdirs()) throw new Exception("dir");
            File f = new File(dir, name);
            try (FileOutputStream os = new FileOutputStream(f)) { os.write(data); }
            Uri shared = null;
            if (Build.VERSION.SDK_INT >= 29) {
                try {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, type);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/WA单证");
                    shared = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (shared != null) {
                        try (OutputStream os = getContentResolver().openOutputStream(shared)) { os.write(data); }
                    }
                } catch (Exception e) {
                    shared = null;
                }
            }
            final Uri uri = shared;
            final Doc doc = new Doc(f, name, type);
            runOnUiThread(() -> saved(doc, uri));
        } catch (Exception e) {
            fail();
        }
    }

    private void saved(Doc doc, Uri uri) {
        if (isFinishing() || isDestroyed()) return;
        if (savedDialog != null) savedDialog.dismiss();
        AlertDialog.Builder b = new AlertDialog.Builder(this)
            .setTitle("单证做好了")
            .setMessage(doc.name + (uri != null ? "\n\n已存到手机的「下载/WA单证」" : ""))
            .setPositiveButton("发给当前客户", (d, w) -> { pending = doc; finish(); })
            .setNegativeButton("先不发", null);
        if (uri != null) b.setNeutralButton("分享", (d, w) -> startActivity(Intent.createChooser(
            new Intent(Intent.ACTION_SEND).setType(doc.mime).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "分享单证")));
        savedDialog = b.show();
    }

    private void fail() {
        runOnUiThread(() -> Toast.makeText(this, "这个文件 App 里下载不了：重新登录后台再试，或在手机浏览器里下载", Toast.LENGTH_LONG).show());
    }

    private void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_SHORT).show(); }

    /** 后台网页能调用的三件事：交文件、报失败、打印 */
    private final class Page {
        @JavascriptInterface
        public void save(String name, String mime, String dataUrl) {
            runOnUiThread(() -> saveDataUrl(name == null ? "" : name, mime, dataUrl));
        }

        @JavascriptInterface
        public void fail() { DocsActivity.this.fail(); }

        @JavascriptInterface
        public void print() {
            runOnUiThread(() -> {
                PrintManager pm = (PrintManager) getSystemService(PRINT_SERVICE);
                if (pm == null) return;
                String job = "单证-" + new SimpleDateFormat("MMdd-HHmm", Locale.ROOT).format(new Date());
                pm.print(job, web.createPrintDocumentAdapter(job),
                    new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
                toast("在上方选「另存为 PDF」，存好后在聊天里点 ➕ → 文档发给客户");
            });
        }
    }

    // ---------------- 其他 ----------------

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == REQ_FILE && fileCb != null) {
            fileCb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            fileCb = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else finish();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (savedDialog != null) savedDialog.dismiss();
        web.destroy();
        super.onDestroy();
    }
}
