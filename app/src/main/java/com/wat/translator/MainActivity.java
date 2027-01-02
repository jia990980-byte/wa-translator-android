package com.wat.translator;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.Menu;
import android.view.MenuItem;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.FileInputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * 主界面：App 里打开 WhatsApp 官方网页版（关联方式和电脑一样：扫码或电话号码 + 8 位码），
 * 再把电脑版扩展的翻译功能装进去。登录状态只在这台手机上；翻译只经过你自己的阿里云。
 */
public class MainActivity extends Activity {
    private static final String WA = "https://web.whatsapp.com/";
    // WhatsApp 网页版只给电脑浏览器用，所以告诉它这是电脑上的 Chrome
    private static final String UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
    private static final int REQ_FILE = 41, REQ_PERM = 42;

    private WebView web;

    private boolean webGone;
    private Bridge bridge;
    private ValueCallback<Uri[]> fileCb;
    private PermissionRequest pendingPerm;
    private String injectScript = "";
    private boolean startScriptSupported, askedNotif, netReady;
    private String proxySig = "";
    private int authTries;
    /** 这台手机的网页组件能不能在 App 里打电话 */
    static volatile boolean callsOk;
    /** 主界面正开在前台（新消息用横幅提醒，不用手机弹窗） */
    static volatile boolean foreground;
    /** 主界面看不看得见（给网页用） */
    static volatile boolean visible;

    /** 打电话要用到浏览器的「跨域隔离」能力：安卓网页组件 153 起，允许 App 给信任的网站单独打开 */
    static boolean callsSupported() {
        try {
            return WebViewFeature.isFeatureSupported(WebViewFeature.CROSS_ORIGIN_ISOLATED_ALLOWLIST)
                && WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE);
        } catch (Throwable e) { return false; }
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        // 状态栏：白底黑字，和 WhatsApp 一样
        getWindow().setStatusBarColor(android.graphics.Color.WHITE);
        getWindow().setNavigationBarColor(android.graphics.Color.WHITE);
        getWindow().getDecorView().setSystemUiVisibility(android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        // 只有测试脚本用 adb 带 wat_debug 参数启动时，才允许连进来调试网页（平时关闭）
        if (getIntent() != null && getIntent().getBooleanExtra("wat_debug", false)) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this) {
            // 退到后台、锁屏时不告诉网页内核“看不见了”（否则约 5 分钟后网页被冻住，收不到消息）。
            // WhatsApp 那边另外告诉它没人在看（spoof.js 的 __watHidden），不会标成已读
            @Override
            protected void onWindowVisibilityChanged(int v) {
                super.onWindowVisibilityChanged(Prefs.sp(getContext()).getBoolean("bgNotify", true) ? VISIBLE : v);
            }
        };
        android.widget.FrameLayout frame = new android.widget.FrameLayout(this);
        frame.addView(web, new android.widget.FrameLayout.LayoutParams(-1, -1));
        // 网页还没出来时不要一片白：写清楚正在做什么
        cover = new android.widget.LinearLayout(this);
        cover.setOrientation(android.widget.LinearLayout.VERTICAL);
        cover.setGravity(android.view.Gravity.CENTER);
        cover.setBackgroundColor(android.graphics.Color.WHITE);
        cover.addView(new android.widget.ProgressBar(this), new android.widget.LinearLayout.LayoutParams(-2, -2));
        coverText = new android.widget.TextView(this);
        coverText.setTextSize(16);
        coverText.setTextColor(0xFF3B4A54);
        coverText.setGravity(android.view.Gravity.CENTER);
        int pad = Math.round(24 * getResources().getDisplayMetrics().density);
        coverText.setPadding(pad, pad / 2, pad, 0);
        cover.addView(coverText, new android.widget.LinearLayout.LayoutParams(-1, -2));
        frame.addView(cover, new android.widget.FrameLayout.LayoutParams(-1, -1));
        setContentView(frame);
        showCover("正在打开 WhatsApp，等一下就好");

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(UA);
        // 网络请求头里的浏览器标识（Sec-CH-UA）也改成电脑版 Chrome，否则 WhatsApp 会按手机处理、关掉通话
        try {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.USER_AGENT_METADATA)) {
                java.util.List<androidx.webkit.UserAgentMetadata.BrandVersion> brands = new java.util.ArrayList<>();
                brands.add(new androidx.webkit.UserAgentMetadata.BrandVersion.Builder().setBrand("Google Chrome").setMajorVersion("142").setFullVersion("142.0.0.0").build());
                brands.add(new androidx.webkit.UserAgentMetadata.BrandVersion.Builder().setBrand("Chromium").setMajorVersion("142").setFullVersion("142.0.0.0").build());
                brands.add(new androidx.webkit.UserAgentMetadata.BrandVersion.Builder().setBrand("Not_A Brand").setMajorVersion("24").setFullVersion("24.0.0.0").build());
                androidx.webkit.UserAgentMetadata md = new androidx.webkit.UserAgentMetadata.Builder()
                    .setBrandVersionList(brands)
                    .setFullVersion("142.0.0.0")
                    .setPlatform("Windows")
                    .setPlatformVersion("15.0.0")
                    .setArchitecture("x86")
                    .setModel("")
                    .setMobile(false)
                    .setBitness(64)
                    .setWow64(false)
                    .build();
                androidx.webkit.WebSettingsCompat.setUserAgentMetadata(s, md);
            }
        } catch (Throwable ignore) {}
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);

        // 只给 WhatsApp 官方网页打开打电话需要的能力
        if (callsSupported()) {
            try {
                WebViewCompat.getProfile(web).setCrossOriginIsolatedAllowlist(Collections.singleton("https://web.whatsapp.com"));
                callsOk = true;
            } catch (Throwable ignore) {}
        }

        bridge = new Bridge(this, web);
        web.addJavascriptInterface(bridge, "WatNative");

        injectScript = buildInjectScript();
        startScriptSupported = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT);
        if (startScriptSupported) {
            // 在 WhatsApp 自己的代码之前装进去（通话同传要先接管麦克风）
            WebViewCompat.addDocumentStartJavaScript(web, injectScript, Collections.singleton("https://web.whatsapp.com"));
        }

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                String host = u.getHost() == null ? "" : u.getHost();
                if (host.equals("web.whatsapp.com") || host.endsWith(".whatsapp.com") || host.endsWith(".whatsapp.net")) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) {}
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                loadFailed = false;
                if (!startScriptSupported && url != null && url.startsWith("https://web.whatsapp.com")) view.evaluateJavascript(injectScript, null);
            }

            @Override
            public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                // 网页内核崩溃或被系统回收（内存紧张时会发生）：不处理整个 App 会闪退。重建界面，自动回到 WhatsApp
                webGone = true;
                if (view.getParent() instanceof android.view.ViewGroup) ((android.view.ViewGroup) view.getParent()).removeView(view);
                view.destroy();
                Toast.makeText(MainActivity.this, "手机内存不够，网页被系统关掉了，正在重新打开", Toast.LENGTH_LONG).show();
                recreate();
                return true;
            }

            @Override
            public void onReceivedHttpAuthRequest(WebView view, android.webkit.HttpAuthHandler handler, String host, String realm) {
                // 代理要账号密码：只回给你在设置里填的代理（或本机中转）
                String[] cred = NetProxy.credentials(MainActivity.this, host);
                if (cred != null) {
                    if (++authTries <= 6) {
                        handler.proceed(cred[0], cred[1]);
                        return;
                    }
                    Toast.makeText(MainActivity.this, "代理账号或密码不对，请到设置里检查", Toast.LENGTH_LONG).show();
                }
                handler.cancel();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, android.webkit.WebResourceError err) {
                // 网页整个打不开时页面上什么按钮都没有，这里弹框给出进设置和重试的入口
                if (!req.isForMainFrame()) return;
                loadFailed = true;
                showLoadError();
            }

            @Override
            public void onPageCommitVisible(WebView view, String url) {
                if (loadFailed || url == null || !url.startsWith("https://web.whatsapp.com")) return;
                // 网通了：收掉等待画面和报错框
                cover.setVisibility(android.view.View.GONE);
                ui.removeCallbacks(slowCover);
                if (loadErrorDialog != null && loadErrorDialog.isShowing()) loadErrorDialog.dismiss();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                authTries = 0;
                if (!startScriptSupported && url != null && url.startsWith("https://web.whatsapp.com")) view.evaluateJavascript(injectScript, null);
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest req) {
                runOnUiThread(() -> handlePermission(req));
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

        // 先把代理设好再打开网页；恢复上次的网页，恢复不出来（空白）就重新打开 WhatsApp
        proxySig = NetProxy.signature(this);
        NetProxy.apply(this, () -> {
            netReady = true;
            if (saved == null || web.restoreState(saved) == null || web.getUrl() == null) web.loadUrl(WA);
        });

        if (!Prefs.configured(this) && saved == null) { // 界面被系统重建时不再开一次，不然「设置」会叠两层
            // 第一次打开：先去设置页填阿里云
            startActivity(new Intent(this, SettingsActivity.class));
            Toast.makeText(this, "先填写阿里云 Key 和业务空间 ID，测试成功后返回", Toast.LENGTH_LONG).show();
        }
        openFromNotif(getIntent());
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        openFromNotif(i);
    }

    /** 点了新消息通知：让 WhatsApp 网页打开那个聊天（网页自己的通知点击处理） */
    private void openFromNotif(Intent i) {
        if (i == null || !i.hasExtra("watNotif")) return;
        int id = i.getIntExtra("watNotif", 0);
        String chat = String.valueOf(i.getStringExtra("watChat"));
        String title = String.valueOf(i.getStringExtra("watTitle"));
        i.removeExtra("watNotif");
        web.postDelayed(() -> web.evaluateJavascript("window.__watNotifOpen && window.__watNotifOpen(" + id + ","
            + JSONObject.quote(chat) + "," + JSONObject.quote(title) + ")", null), 300);
    }

    /** 装进网页的代码：通话接管（马上运行）+ 翻译界面（网页结构出来后运行） */
    private String buildInjectScript() {
        String pageHook = asset("ext/page-hook.js");
        String langs = asset("ext/languages.js");
        String shim = asset("ext/shim.js");
        String content = asset("ext/content.js");
        String css = asset("ext/content.css") + "\n" + asset("ext/mobile.css") + "\n" + asset("ext/shell.css") + "\n" + asset("ext/phone.css");
        return (webTooOld() ? "window.__watOldWeb = " + webVersion() + ";\n" : "") + asset("ext/spoof.js") + "\n" + "(function(){ if (window.__watAppHook) return; window.__watAppHook = true;\n" + pageHook + "\n})();\n"
            + "(function(){\n"
            + "  function go(){ if (window.__watContent) return; window.__watContent = true;\n"
            + "    var st = document.createElement('style'); st.id = 'wat-style'; st.textContent = " + JSONObject.quote(css) + ";\n"
            + "    (document.head || document.documentElement).appendChild(st);\n"
            + "    document.documentElement.classList.add('wat-app');\n"
            + shim + "\n"
            + langs + "\n"
            + "    (function(chrome){\n" + content + "\n    })(window.__watShim);\n"
            + asset("ext/mobile.js") + "\n"
            + asset("ext/shell.js") + "\n"
            + "  }\n"
            + "  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();\n"
            + "})();\n";
    }

    private String asset(String name) {
        try (InputStream is = getAssets().open(name)) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = is.read(buf)) > 0) bo.write(buf, 0, n);
            return bo.toString("UTF-8");
        } catch (Exception e) {
            return "";
        }
    }

    // ---------------- 麦克风（通话、录语音） ----------------

    private void handlePermission(PermissionRequest req) {
        List<String> need = new ArrayList<>();
        for (String r : req.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) need.add(Manifest.permission.RECORD_AUDIO);
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) need.add(Manifest.permission.CAMERA);
        }
        if (need.isEmpty()) { grantWhatWeHave(req); return; }
        if (pendingPerm != null) pendingPerm.deny();
        pendingPerm = req;
        requestPermissions(need.toArray(new String[0]), REQ_PERM);
    }

    private void grantWhatWeHave(PermissionRequest req) {
        List<String> ok = new ArrayList<>();
        for (String r : req.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) ok.add(r);
            else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) ok.add(r);
            else if (PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID.equals(r)) ok.add(r);
        }
        if (ok.isEmpty()) req.deny(); else req.grant(ok.toArray(new String[0]));
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        if (code == REQ_PERM && pendingPerm != null) {
            grantWhatWeHave(pendingPerm);
            pendingPerm = null;
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == REQ_FILE && fileCb != null) {
            fileCb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            fileCb = null;
        }
    }

    private static boolean oldTold;
    /** 手机自带的网页组件的真实版本（各家手机的版本号写法不一样，所以看它默认的浏览器标识）。认不出来是 0 */
    private int webVersion() {
        try {
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("Chrome/(\\d+)").matcher(WebSettings.getDefaultUserAgent(this));
            return m.find() ? Integer.parseInt(m.group(1)) : 0;
        } catch (Throwable e) { return 0; }
    }
    private boolean webTooOld() { int v = webVersion(); return v > 0 && v < 100; }

    /** 老手机：网页组件太旧，WhatsApp 直接打不开，看着像没网。说清楚是哪里的问题 */
    private void tellOldWeb() {
        if (oldTold || !webTooOld()) return;
        oldTold = true;
        String p = "com.google.android.webview";
        try {
            String now = WebViewCompat.getCurrentWebViewPackage(this).packageName;
            if (!"com.android.webview".equals(now)) p = now;
        } catch (Throwable ignore) {}
        final String pkg = p;
        new AlertDialog.Builder(this)
            .setTitle("手机的网页组件太旧了")
            .setMessage("现在是 " + webVersion() + " 版，WhatsApp 会打不开，要更新到 100 以上。这不是网络的问题。\n\n点「去更新」，更新「Android System WebView」。应用商店里搜不到，就更新手机系统。")
            .setPositiveButton("去更新", (d, w) -> SettingsActivity.openStore(this, pkg))
            .setNegativeButton("先不管", null)
            .show();
    }

    private AlertDialog loadErrorDialog;
    private android.widget.LinearLayout cover;
    private android.widget.TextView coverText;
    private boolean loadFailed;
    private final android.os.Handler ui = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable slowCover = () -> coverText.setText("网有点慢，正在等 WhatsApp。\n可以看一下手机 VPN，换个节点会更快");
    /** 常见的是 App 比 VPN 先打开：每 6 秒自己再试，网一通就进去 */
    private final Runnable retryLoad = new Runnable() {
        @Override public void run() {
            if (isFinishing() || webGone || !loadFailed) return;
            web.loadUrl(WA);
        }
    };

    private void showCover(String text) {
        coverText.setText(text);
        cover.setVisibility(android.view.View.VISIBLE);
        ui.removeCallbacks(slowCover);
        ui.postDelayed(slowCover, 20_000);
    }

    /** 网页上点了「清空重登」 */
    void resetLogin() {
        if (isFinishing() || webGone) return;
        new AlertDialog.Builder(this)
            .setTitle("清空后重新关联？")
            .setMessage("会删掉这个 App 里的 WhatsApp 登录和聊天记录，原来 WhatsApp 里的聊天不会少。\n客户资料、备注、设置都留着。\n\n清空后，先在 WhatsApp「已关联的设备」里退出这台旧的登录，再重新关联。")
            .setPositiveButton("清空，重新关联", (d, w) -> {
                showCover("正在清空，等一下就好");
                BgHealth.relogin();
                web.loadUrl("about:blank"); // 先离开页面，资料库才删得掉
                ui.postDelayed(() -> {
                    if (isFinishing() || webGone) return;
                    android.webkit.WebStorage.getInstance().deleteAllData();
                    CookieManager.getInstance().removeAllCookies(v -> {
                        CookieManager.getInstance().flush();
                        ui.postDelayed(() -> { if (!isFinishing() && !webGone) { web.loadUrl(WA); web.clearHistory(); } }, 1500);
                    });
                }, 800);
            })
            .setNegativeButton("取消", null)
            .show();
    }

    private void showLoadError() {
        if (isFinishing()) return;
        ui.removeCallbacks(retryLoad);
        ui.postDelayed(retryLoad, 6_000);
        if (!foreground || (loadErrorDialog != null && loadErrorDialog.isShowing())) return;
        loadErrorDialog = new AlertDialog.Builder(this)
            .setTitle("现在连不上 WhatsApp")
            .setMessage(NetProxy.enabled(this)
                ? "现在走的是静态 IP。先看手机 VPN 开了没有，网通了会自动进去。还不行就到设置里点「测试代理」，或先关掉静态 IP。"
                : "先看手机 VPN 开了没有。网通了会自动进去，不用一直点。")
            .setPositiveButton("打开设置", (d, w) -> startActivity(new Intent(this, SettingsActivity.class)))
            .setNegativeButton("马上重试", (d, w) -> web.loadUrl(WA))
            .show();
    }

    // ---------------- 菜单、返回键 ----------------

    @Override
    public boolean onCreateOptionsMenu(Menu m) {
        m.add(0, 1, 0, "设置").setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS);
        m.add(0, 2, 1, "刷新");
        m.add(0, 3, 2, "通话记录");
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem item) {
        if (item.getItemId() == 1) { startActivity(new Intent(this, SettingsActivity.class)); return true; }
        if (item.getItemId() == 2) { web.reload(); return true; }
        if (item.getItemId() == 3) { startActivity(new Intent(this, CallsActivity.class)); return true; }
        return super.onOptionsItemSelected(item);
    }

    @Override
    public void onBackPressed() {
        // 在聊天里按返回：回到聊天列表；在列表里按返回：App 退到后台（不关掉，免得要重新加载）
        web.evaluateJavascript("(window.__watBack && window.__watBack()) || ''", v -> {
            if (v == null || !v.contains("ok")) moveTaskToBack(true);
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        foreground = true;
        web.onResume();
        tellOldWeb();
        String sig = NetProxy.signature(this);
        if (!sig.equals(proxySig)) {
            // 代理设置改过：换好网络再重新打开
            proxySig = sig;
            authTries = 0;
            netReady = false;
            web.stopLoading();
            NetProxy.apply(this, () -> { netReady = true; web.loadUrl(WA); });
        } else if (netReady) {
            // 网页是空白的（被系统回收过等）：重新打开 WhatsApp
            String u = web.getUrl();
            if (u == null || u.isEmpty() || u.startsWith("about:")) web.loadUrl(WA);
        }
        if (Prefs.configured(this)) {
            KeepAlive.start(this);
            // 新消息提醒要用通知权限（第一次填完设置返回时也会问到）
            if (!askedNotif && Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                askedNotif = true;
                requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 77);
            } else {
                askBackground();
            }
        }
        bridge.notifySettingsChanged();
        attachDoc();
    }

    /** 单证页点了「发给当前客户」：把文件放进打开着的聊天（发不发还是在 WhatsApp 的预览里自己点） */
    private void attachDoc() {
        final DocsActivity.Doc d = DocsActivity.take();
        if (d == null) return;
        if (d.file.length() > 20L * 1024 * 1024) {
            Toast.makeText(this, "文件超过 20MB，请用聊天里的 ➕ → 文档发送", Toast.LENGTH_LONG).show();
            return;
        }
        new Thread(() -> {
            try {
                byte[] data = new byte[(int) d.file.length()];
                try (DataInputStream in = new DataInputStream(new FileInputStream(d.file))) { in.readFully(data); }
                final String code = "window.__watAttach && window.__watAttach(" + JSONObject.quote(d.name) + ","
                    + JSONObject.quote(d.mime) + ",'" + Base64.encodeToString(data, Base64.NO_WRAP) + "')";
                runOnUiThread(() -> web.postDelayed(() -> web.evaluateJavascript(code, null), 400));
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(this, "读不了这个文件，请用聊天里的 ➕ → 文档发送", Toast.LENGTH_LONG).show());
            }
        }).start();
    }

    /** 手机默认会暂停后台的 App，锁屏就收不到消息：提醒用户去放开（只问一次） */
    private void askBackground() {
        if (!Prefs.sp(this).getBoolean("bgNotify", true) || Prefs.sp(this).getBoolean("askedBg", false)) return;
        Prefs.sp(this).edit().putBoolean("askedBg", true).apply();
        new android.app.AlertDialog.Builder(this)
            .setTitle("让锁屏时也能收到消息")
            .setMessage("手机默认会把后台的 App 停掉，锁屏、用别的 App 时就收不到客户消息。\n\n点「去设置」，照着做 3 步，只用做一次。")
            .setPositiveButton("去设置", (d, w) -> startActivity(new Intent(this, SettingsActivity.class).putExtra("only", "notify")))
            .setNegativeButton("以后再说", null)
            .show();
    }

    @Override
    protected void onPause() {
        // 通话中切到后台也不暂停网页（不然通话会断）
        foreground = false;
        super.onPause();
    }

    @Override
    protected void onStart() {
        super.onStart();
        setSeen(true);
        MsgNotify.read(this, "登录好了"); // 人已经回来了，这两条提醒就不用留着
        MsgNotify.read(this, "没连上");
    }

    @Override
    protected void onStop() {
        setSeen(false);
        super.onStop();
    }

    private static java.lang.ref.WeakReference<MainActivity> now = new java.lang.ref.WeakReference<>(null);

    /** 在后台被闹钟叫醒：让网页看一眼还连着没有，没连着马上重连，再把新消息报上来 */
    static void poke() {
        final MainActivity a = now.get();
        if (a == null || a.webGone) return;
        a.web.evaluateJavascript("window.__watPoke && window.__watPoke()", null);
    }

    private void setSeen(boolean seen) {
        now = new java.lang.ref.WeakReference<>(this);
        visible = seen;
        KeepAlive.seen(this, seen);
        if (!webGone) web.evaluateJavascript("window.__watHidden && window.__watHidden(" + !seen + ")", null);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (!webGone) web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        if (!isChangingConfigurations()) KeepAlive.lost(getApplicationContext());
        ui.removeCallbacksAndMessages(null);
        bridge.closeAll();
        if (!webGone) web.destroy();
        super.onDestroy();
    }
}
